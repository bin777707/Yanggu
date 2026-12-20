package app.aether.explore.ui

import androidx.collection.LongSet
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.plus
import app.aether.R
import app.aether.compat.tachiyomi.TachiyomiMangaSource
import app.aether.core.model.MangaSourceInfo
import app.aether.core.os.AppShortcutManager
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.TachiyomiSourceFamily
import app.aether.core.prefs.observeAsFlow
import app.aether.core.prefs.observeAsStateFlow
import app.aether.core.ui.BaseViewModel
import app.aether.core.ui.util.ReversibleAction
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import app.aether.core.util.ext.combine
import app.aether.explore.data.MangaSourcesRepository
import app.aether.explore.domain.ExploreRepository
import app.aether.explore.ui.model.ExploreButtons
import app.aether.explore.ui.model.MangaSourceItem
import app.aether.explore.ui.model.RecommendationsItem
import app.aether.explore.ui.model.SourceFamilyToggleItem
import app.aether.list.ui.model.EmptyHint
import app.aether.list.ui.model.ListHeader
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.model.LoadingState
import app.aether.list.ui.model.MangaCompactListModel
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaSource
import app.aether.parsers.util.runCatchingCancellable
import app.aether.suggestions.domain.SuggestionRepository
import javax.inject.Inject

@HiltViewModel
class ExploreViewModel @Inject constructor(
	private val settings: AppSettings,
	private val suggestionRepository: SuggestionRepository,
	private val exploreRepository: ExploreRepository,
	private val sourcesRepository: MangaSourcesRepository,
	private val shortcutManager: AppShortcutManager,
) : BaseViewModel() {

	val isGrid = settings.observeAsStateFlow(
		key = AppSettings.KEY_SOURCES_GRID,
		scope = viewModelScope + Dispatchers.IO,
		valueProducer = { isSourcesGridMode },
	)

	val isAllSourcesEnabled = settings.observeAsStateFlow(
		scope = viewModelScope + Dispatchers.IO,
		key = AppSettings.KEY_SOURCES_ENABLED_ALL,
		valueProducer = { isAllSourcesEnabled },
	)

	private val isSuggestionsEnabled = settings.observeAsFlow(
		key = AppSettings.KEY_SUGGESTIONS,
		valueProducer = { isSuggestionsEnabled },
	)

	private val tachiyomiState = combine(
		settings.observeAsFlow(
			key = AppSettings.KEY_TACHIIOMI_ENABLED,
			valueProducer = { isTachiyomiEnabled },
		),
		settings.observeAsFlow(
			key = AppSettings.KEY_TACHIIOMI_FAMILY,
			valueProducer = { tachiyomiFamily },
		),
	) { enabled, family -> enabled to family }

	val onOpenManga = MutableEventFlow<Manga>()
	val onActionDone = MutableEventFlow<ReversibleAction>()
	val onShowSuggestionsTip = MutableEventFlow<Unit>()
	private val isRandomLoading = MutableStateFlow(false)

	val content: StateFlow<List<ListModel>> = isLoading.flatMapLatest { loading ->
		if (loading) {
			flowOf(getLoadingStateList())
		} else {
			createContentFlow()
		}
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Eagerly, getLoadingStateList())

	init {
		launchJob(Dispatchers.Default) {
			if (!settings.isSuggestionsEnabled && settings.isTipEnabled(TIP_SUGGESTIONS)) {
				onShowSuggestionsTip.call(Unit)
			}
		}
	}

	fun openRandom() {
		if (isRandomLoading.value) {
			return
		}
		launchJob(Dispatchers.Default) {
			isRandomLoading.value = true
			try {
				val manga = exploreRepository.findRandomManga(tagsLimit = 8)
				onOpenManga.call(manga)
			} finally {
				isRandomLoading.value = false
			}
		}
	}

	fun setSourceFamily(family: TachiyomiSourceFamily) {
		settings.tachiyomiFamily = family
	}

	fun disableSources(sources: Collection<MangaSource>) {
		launchJob(Dispatchers.Default) {
			val rollback = sourcesRepository.setSourcesEnabled(sources, isEnabled = false)
			val message = if (sources.size == 1) R.string.source_disabled else R.string.sources_disabled
			onActionDone.call(ReversibleAction(message, rollback))
		}
	}

	fun requestPinShortcut(source: MangaSource) {
		launchLoadingJob(Dispatchers.Default) {
			shortcutManager.requestPinShortcut(source)
		}
	}

	fun setSourcesPinned(sources: Collection<MangaSource>, isPinned: Boolean) {
		launchJob(Dispatchers.Default) {
			sourcesRepository.setIsPinned(sources, isPinned)
			val message = if (sources.size == 1) {
				if (isPinned) R.string.source_pinned else R.string.source_unpinned
			} else {
				if (isPinned) R.string.sources_pinned else R.string.sources_unpinned
			}
			onActionDone.call(ReversibleAction(message, null))
		}
	}

	fun respondSuggestionTip(isAccepted: Boolean) {
		settings.isSuggestionsEnabled = isAccepted
		settings.closeTip(TIP_SUGGESTIONS)
	}

	fun sourcesSnapshot(ids: LongSet): List<MangaSourceInfo> {
		// Include merged language alternates so group actions (pin/unpin/disable/delete)
		// apply to every variant represented by a selected card.
		return content.value.flatMap { model ->
			val item = model as? MangaSourceItem ?: return@flatMap emptyList()
			if (item.id !in ids) return@flatMap emptyList()
			listOf(item.source) + item.alternates
		}
	}

	private fun createContentFlow() = combine(
		sourcesRepository.observeEnabledSources(),
		getSuggestionFlow(),
		isGrid,
		isRandomLoading,
		isAllSourcesEnabled,
		sourcesRepository.observeHasNewSourcesForBadge(),
		tachiyomiState,
	) { content: List<MangaSourceInfo>, suggestions: List<Manga>, grid: Boolean, randomLoading: Boolean,
		allSourcesEnabled: Boolean, newSources: Boolean, tachi: Pair<Boolean, TachiyomiSourceFamily> ->
		buildList(content, suggestions, grid, randomLoading, allSourcesEnabled, newSources, tachi)
	}.withErrorHandling()

	private fun buildList(
		sources: List<MangaSourceInfo>,
		recommendation: List<Manga>,
		isGrid: Boolean,
		randomLoading: Boolean,
		allSourcesEnabled: Boolean,
		hasNewSources: Boolean,
		tachiyomiState: Pair<Boolean, TachiyomiSourceFamily>,
	): List<ListModel> {
		val result = ArrayList<ListModel>(sources.size + 4)
		result += ExploreButtons(randomLoading)
		val (isTachiyomiEnabled, family) = tachiyomiState
		if (isTachiyomiEnabled) {
			result += SourceFamilyToggleItem(isTachiyomiFamily = family == TachiyomiSourceFamily.TACHIIOMI)
		}
		if (recommendation.isNotEmpty()) {
			result += ListHeader(R.string.suggestions, R.string.more, R.id.nav_suggestions)
			result += RecommendationsItem(recommendation.toRecommendationList())
		}
		if (sources.isNotEmpty()) {
			result += ListHeader(
				textRes = R.string.remote_sources,
				buttonTextRes = if (allSourcesEnabled) R.string.manage else R.string.catalog,
				badge = if (!allSourcesEnabled && hasNewSources) "" else null,
			)
			// Merge same-display-name language variants into one card; tap opens a
			// language chooser. NOTE: group by DISPLAY name — TachiyomiMangaSource.name
			// is the unique identity "ext:pkg/id" and would never group (r11 fix).
			sources.groupBy { it.mergeKey() }.mapTo(result) { (_, group) ->
				MangaSourceItem(source = group.first(), isGrid = isGrid, alternates = group.drop(1))
			}
		} else {
			result += EmptyHint(
				textPrimary = R.string.no_manga_sources,
				textSecondary = R.string.no_manga_sources_text,
				actionStringRes = R.string.catalog,
			)
		}
		return result
	}

	private fun getLoadingStateList() = listOf(
		ExploreButtons(isRandomLoading.value),
		LoadingState,
	)

	private fun getSuggestionFlow() = isSuggestionsEnabled.mapLatest { isEnabled ->
		if (isEnabled) {
			runCatchingCancellable {
				suggestionRepository.getRandomList(SUGGESTIONS_COUNT)
			}.getOrDefault(emptyList())
		} else {
			emptyList()
		}
	}

	private fun List<Manga>.toRecommendationList() = map { manga ->
		MangaCompactListModel(
			manga = manga,
			override = null,
			subtitle = manga.tags.joinToString { it.title },
			counter = 0,
		)
	}

	companion object {

		private const val TIP_SUGGESTIONS = "suggestions"
		private const val SUGGESTIONS_COUNT = 8
	}
}

/**
 * Display-name grouping key for the explore source grid: one card per visible
 * name across language variants. Falls back to [MangaSourceInfo.name] for
 * non-Tachiyomi sources (where name is already the display name).
 */
private fun MangaSourceInfo.mergeKey(): String {
	val tachi = mangaSource as? TachiyomiMangaSource
	return tachi?.sourceName?.takeIf { it.isNotEmpty() } ?: name
}
