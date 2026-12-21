package app.aether.remotelist.ui

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.plus
import app.aether.R
import app.aether.compat.tachiyomi.TachiyomiMangaRepository
import app.aether.core.exceptions.CloudFlareProtectedException
import app.aether.core.model.MangaSource
import app.aether.core.model.distinctById
import app.aether.core.parser.MangaDataRepository
import app.aether.core.parser.MangaRepository
import app.aether.core.parser.ParserMangaRepository
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.ListMode
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import app.aether.core.util.ext.getCauseUrl
import app.aether.core.util.ext.isForeignCloudflareProtection
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.explore.data.MangaSourcesRepository
import app.aether.explore.domain.ExploreRepository
import app.aether.filter.ui.FilterCoordinator
import app.aether.list.domain.MangaListMapper
import app.aether.list.ui.MangaListViewModel
import app.aether.list.ui.model.ButtonFooter
import app.aether.list.ui.model.EmptyState
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.model.LoadingFooter
import app.aether.list.ui.model.LoadingState
import app.aether.list.ui.model.toErrorFooter
import app.aether.list.ui.model.toErrorState
import app.aether.local.data.LocalStorageChanges
import app.aether.local.domain.model.LocalManga
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.util.sizeOrZero
import okhttp3.Headers
import javax.inject.Inject

	private const val FILTER_MIN_INTERVAL = 250L
	private const val MAX_CACHED_FILTERS = 8

@HiltViewModel
open class RemoteListViewModel @Inject constructor(
	savedStateHandle: SavedStateHandle,
	mangaRepositoryFactory: MangaRepository.Factory,
	final override val filterCoordinator: FilterCoordinator,
	settings: AppSettings,
	protected val mangaListMapper: MangaListMapper,
	private val exploreRepository: ExploreRepository,
	sourcesRepository: MangaSourcesRepository,
	mangaDataRepository: MangaDataRepository,
	@LocalStorageChanges localStorageChanges: SharedFlow<LocalManga?>
) : MangaListViewModel(settings, mangaDataRepository, localStorageChanges), FilterCoordinator.Owner {

	val source = MangaSource(savedStateHandle[RemoteListFragment.ARG_SOURCE])
	val isRandomLoading = MutableStateFlow(false)
	val onOpenManga = MutableEventFlow<Manga>()
    val onSourceBroken = MutableEventFlow<Unit>()

	protected val repository = mangaRepositoryFactory.create(source)
	private val mangaList = MutableStateFlow<List<Manga>?>(null)
	private val hasNextPage = MutableStateFlow(false)
	private val listError = MutableStateFlow<Throwable?>(null)
	private var loadingJob: Job? = null
	private var randomJob: Job? = null

	// Keep the loaded list for each filter snapshot. Without this, switching the
	// filter (e.g. running an in-source search and then returning to the catalog)
	// clears the whole list and refetches only page 0, discarding loaded pages and
	// the scroll position. Restoring a cached list avoids that forced refresh.
	private val listCache = object : LinkedHashMap<FilterCoordinator.Snapshot, CachedList>(
		MAX_CACHED_FILTERS, 0.75f, true,
	) {
		override fun removeEldestEntry(eldest: MutableMap.MutableEntry<FilterCoordinator.Snapshot, CachedList>?) =
			size > MAX_CACHED_FILTERS
	}

	private data class CachedList(
		val list: List<Manga>,
		val hasNextPage: Boolean,
	)

	override val content = combine(
		mangaList.map { it?.skipNsfwIfNeeded() },
		observeListModeWithTriggers(),
		listError,
		hasNextPage,
	) { list, mode, error, hasNext ->
		buildList(list?.size?.plus(2) ?: 2) {
			when {
				list.isNullOrEmpty() && error != null -> add(
					error.toErrorState(
						canRetry = true,
						secondaryAction = if (error.getCauseUrl().isNullOrEmpty()) 0 else R.string.open_in_browser,
					),
				)

				list == null -> add(LoadingState)
				list.isEmpty() -> add(createEmptyState(canResetFilter = filterCoordinator.isFilterApplied))
				else -> {
					mapMangaList(this, list, mode)
					when {
						error != null -> add(error.toErrorFooter())
						hasNext -> add(LoadingFooter())
						else -> getFooter()?.let(::add)
					}
				}
			}
			onBuildList(this)
		}
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Lazily, listOf(LoadingState))

	init {
		filterCoordinator.observe()
			.distinctUntilChanged()
			.debounce(FILTER_MIN_INTERVAL)
			.onEach { filterState ->
				val cached = synchronized(listCache) { listCache[filterState] }
				loadingJob?.cancelAndJoin()
				if (cached != null) {
					// Returning to an already loaded filter: restore it instantly
					// instead of forcing a network reload that resets pagination
					// and the scroll position.
					listError.value = null
					hasNextPage.value = cached.hasNextPage
					mangaList.value = cached.list
				} else {
					mangaList.value = null
					loadList(filterState, false)
				}
			}.catch { error ->
				listError.value = error
			}.launchIn(viewModelScope)

		launchJob(Dispatchers.Default) {
			sourcesRepository.trackUsage(source)
		}

        if (source is MangaParserSource && source.isBroken) {
            // Just notify one. Will show reason in future
            onSourceBroken.call(Unit)
        }
	}

	override fun onRefresh() {
		loadList(filterCoordinator.snapshot(), append = false)
	}

	override fun onRetry() {
		loadList(filterCoordinator.snapshot(), append = !mangaList.value.isNullOrEmpty())
	}

	fun loadNextPage() {
		if (hasNextPage.value && listError.value == null) {
			loadList(filterCoordinator.snapshot(), append = true)
		}
	}

	protected fun loadList(filterState: FilterCoordinator.Snapshot, append: Boolean): Job {
		loadingJob?.let {
			if (it.isActive) return it
		}
		return launchLoadingJob(Dispatchers.Default) {
			try {
				listError.value = null
				val list = repository.getList(
					offset = if (append) mangaList.value.sizeOrZero() else 0,
					order = filterState.sortOrder,
					filter = filterState.listFilter,
				)
				val prevList = mangaList.value.orEmpty()
				if (!append) {
					mangaList.value = list.distinctById()
				} else if (list.isNotEmpty()) {
					mangaList.value = (prevList + list).distinctById()
				}
				hasNextPage.value = if (append) {
					prevList != mangaList.value
				} else {
					list.size > prevList.size || hasNextPage.value
				}
				mangaList.value?.let { current ->
					synchronized(listCache) {
						listCache[filterState] = CachedList(current, hasNextPage.value)
					}
				}
			} catch (e: CancellationException) {
				throw e
			} catch (e: Throwable) {
				e.printStackTraceDebug()
				val mapped = e.asListCloudFlare()
				listError.value = mapped
				if (!mangaList.value.isNullOrEmpty()) {
					errorEvent.call(mapped)
				}
				hasNextPage.value = false
			}
		}.also { loadingJob = it }
	}

	/**
	 * The extension runtime throws its own IOException ("Protected by CloudFlare")
	 * instead of [CloudFlareProtectedException]; re-wrap it with the source home
	 * page so the error UI and the verifier both recognise it.
	 */
	private fun Throwable.asListCloudFlare(): Throwable {
		if (!isForeignCloudflareProtection()) return this
		val home = (repository as? TachiyomiMangaRepository)?.homeUrl()
			?: (repository as? ParserMangaRepository)?.domains?.firstOrNull()?.let { "https://$it" }
			?: return this
		return CloudFlareProtectedException(
			url = home,
			source = source,
			headers = Headers.headersOf(),
		)
	}

	protected open fun createEmptyState(canResetFilter: Boolean) = EmptyState(
		textPrimary = R.string.nothing_found,
		textSecondary = 0,
		actionStringRes = if (canResetFilter) R.string.reset_filter else 0,
	)

	protected open suspend fun onBuildList(list: MutableList<ListModel>) = Unit

	protected open suspend fun mapMangaList(
		destination: MutableCollection<in ListModel>,
		manga: Collection<Manga>,
		mode: ListMode
	) = mangaListMapper.toListModelList(destination, manga, mode)

	protected open fun getFooter(): ButtonFooter? {
		val filter = filterCoordinator.snapshot().listFilter
		val hasQuery = !filter.query.isNullOrEmpty()
		val hasAuthor = !filter.author.isNullOrEmpty()
		val isOneTag = filter.tags.size == 1
		return if ((hasQuery xor isOneTag xor hasAuthor) && !(hasQuery && isOneTag && hasAuthor)) {
			ButtonFooter(R.string.global_search)
		} else {
			null
		}
	}

	fun openRandom() {
		if (randomJob?.isActive == true) {
			return
		}
		randomJob = launchLoadingJob(Dispatchers.Default) {
			isRandomLoading.value = true
			val manga = exploreRepository.findRandomManga(source, 16)
			onOpenManga.call(manga)
			isRandomLoading.value = false
		}
	}
}
