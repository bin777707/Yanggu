package app.aether.local.data

import androidx.core.net.toFile
import androidx.core.net.toUri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.toCollection
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import app.aether.account.data.AccountSession
import app.aether.core.model.LocalMangaSource
import app.aether.core.model.isLocal
import app.aether.core.model.isNsfw
import app.aether.core.parser.MangaRepository
import app.aether.core.prefs.AppSettings
import app.aether.core.util.AlphanumComparator
import app.aether.core.util.ext.deleteAwait
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.takeIfWriteable
import app.aether.core.util.ext.withChildren
import app.aether.local.data.index.LocalMangaIndex
import app.aether.local.data.input.LocalMangaParser
import app.aether.local.data.output.LocalMangaOutput
import app.aether.local.data.output.LocalMangaUtil
import app.aether.local.domain.MangaLock
import app.aether.local.domain.model.LocalManga
import app.aether.parsers.model.ContentRating
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaChapter
import app.aether.parsers.model.MangaListFilter
import app.aether.parsers.model.MangaListFilterCapabilities
import app.aether.parsers.model.MangaListFilterOptions
import app.aether.parsers.model.MangaPage
import app.aether.parsers.model.MangaTag
import app.aether.parsers.model.SortOrder
import app.aether.parsers.util.levenshteinDistance
import app.aether.parsers.util.mapToSet
import app.aether.parsers.util.runCatchingCancellable
import java.io.File
import java.util.EnumSet
import javax.inject.Inject
import javax.inject.Singleton

private const val MAX_PARALLELISM = 4
private const val FILENAME_SKIP = ".notamanga"

/** How deep below a storage root to look for manga folders (tolerates nested copies). */
private const val MAX_SCAN_DEPTH = 3

@Singleton
class LocalMangaRepository @Inject constructor(
	private val storageManager: LocalStorageManager,
	private val localMangaIndex: LocalMangaIndex,
	@LocalStorageChanges private val localStorageChanges: MutableSharedFlow<LocalManga?>,
	private val settings: AppSettings,
	private val lock: MangaLock,
	private val accountSession: AccountSession,
) : MangaRepository {

	override val source = LocalMangaSource

	override val filterCapabilities: MangaListFilterCapabilities
		get() = MangaListFilterCapabilities(
			isMultipleTagsSupported = true,
			isTagsExclusionSupported = true,
			isSearchSupported = true,
			isSearchWithFiltersSupported = true,
		)

	override val sortOrders: Set<SortOrder> = EnumSet.of(
		SortOrder.ALPHABETICAL,
		SortOrder.RATING,
		SortOrder.NEWEST,
		SortOrder.RELEVANCE,
	)

	override var defaultSortOrder: SortOrder
		get() = settings.localListOrder
		set(value) {
			settings.localListOrder = value
		}

	override suspend fun getFilterOptions() = MangaListFilterOptions(
		availableTags = localMangaIndex.getAvailableTags(
			skipNsfw = settings.isNsfwContentDisabled,
		).mapToSet { MangaTag(title = it, key = it, source = source) },
		availableContentRating = if (!settings.isNsfwContentDisabled) {
			EnumSet.of(ContentRating.SAFE, ContentRating.ADULT)
		} else {
			emptySet()
		},
	)

	override suspend fun getList(offset: Int, order: SortOrder?, filter: MangaListFilter?): List<Manga> {
		if (offset > 0) {
			return emptyList()
		}
		val list = getRawList()
		if (settings.isNsfwContentDisabled) {
			list.removeAll { it.manga.isNsfw() }
		}
		if (filter != null) {
			val query = filter.query
			if (!query.isNullOrEmpty()) {
				list.retainAll { x -> x.isMatchesQuery(query) }
			}
			if (filter.tags.isNotEmpty()) {
				list.retainAll { x -> x.containsTags(filter.tags.mapToSet { it.title }) }
			}
			if (filter.tagsExclude.isNotEmpty()) {
				list.removeAll { x -> x.containsAnyTag(filter.tagsExclude.mapToSet { it.title }) }
			}
			filter.contentRating.singleOrNull()?.let { contentRating ->
				val isNsfw = contentRating == ContentRating.ADULT
				list.retainAll { it.manga.isNsfw() == isNsfw }
			}
			if (!query.isNullOrEmpty() && order == SortOrder.RELEVANCE) {
				list.sortBy { it.manga.title.levenshteinDistance(query) }
			}
		}
		when (order) {
			SortOrder.ALPHABETICAL -> list.sortWith(compareBy(AlphanumComparator()) { x -> x.manga.title })
			SortOrder.RATING -> list.sortByDescending { it.manga.rating }
			SortOrder.NEWEST,
			SortOrder.UPDATED -> list.sortWith(compareBy({ -it.createdAt }, { it.manga.id }))

			else -> Unit
		}
		return list.unwrap()
	}

	override suspend fun getDetails(manga: Manga): Manga = when {
		!manga.isLocal -> requireNotNull(findSavedManga(manga, withDetails = true)?.manga) {
			"Manga is not local or saved"
		}

		else -> LocalMangaParser(manga.url.toUri()).getManga(withDetails = true).manga
	}

	override suspend fun getPages(chapter: MangaChapter): List<MangaPage> {
		return LocalMangaParser(chapter.url.toUri()).getPages(chapter)
	}

	suspend fun delete(manga: Manga): Boolean {
		val file = manga.url.toUri().toFile()
		val result = file.deleteAwait()
		if (result) {
			localMangaIndex.delete(manga.id)
			localStorageChanges.emit(null)
		}
		return result
	}

	suspend fun deleteChapters(manga: Manga, ids: Set<Long>) = lock.withLock(manga) {
		val subject = if (manga.isLocal) manga else checkNotNull(findSavedManga(manga, withDetails = false)) {
			"Manga is not stored on local storage"
		}.manga
		LocalMangaUtil(subject).deleteChapters(ids)
		val updated = getDetails(subject)
		localStorageChanges.emit(LocalManga(updated))
	}

	suspend fun getRemoteManga(localManga: Manga): Manga? {
		return runCatchingCancellable {
			LocalMangaParser(localManga.url.toUri()).getMangaInfo()?.takeUnless { it.isLocal }
		}.onFailure {
			it.printStackTraceDebug()
		}.getOrNull()
	}

	suspend fun findSavedManga(remoteManga: Manga, withDetails: Boolean = true): LocalManga? = runCatchingCancellable {
		// very fast path (the index is shared by all accounts, so only accept this account's files)
		localMangaIndex.get(remoteManga.id, withDetails)?.let { cached ->
			if (isInActiveAccountRoot(cached.file)) {
				return@runCatchingCancellable cached
			}
		}
		// fast path
		val roots = accountRoots()
		LocalMangaParser.find(roots, remoteManga)?.let {
			return it.getManga(withDetails)
		}
		// slow path
		val files = getAllFiles()
		return channelFlow {
			for (file in files) {
				launch {
					val mangaInput = LocalMangaParser.getOrNull(file)
					runCatchingCancellable {
						val mangaInfo = mangaInput?.getMangaInfo()
						when {
							mangaInput == null -> Unit
							mangaInfo != null && mangaInfo.id == remoteManga.id -> send(mangaInput)
							// No index.json (e.g. a book copied from another device):
							// its id is path-derived and can never match, so fall back
							// to an exact file-name/title match.
							mangaInfo == null && mangaInput.hasTitle(remoteManga.title) -> send(mangaInput)
						}
					}.onFailure {
						it.printStackTraceDebug()
					}
				}
			}
		}.firstOrNull()?.getManga(withDetails)
	}.onSuccess { x: LocalManga? ->
		if (x != null) {
			localMangaIndex.put(x)
		}
	}.onFailure {
		it.printStackTraceDebug()
	}.getOrNull()

	override suspend fun getPageUrl(page: MangaPage) = page.url

	override suspend fun getRelated(seed: Manga): List<Manga> = emptyList()

	suspend fun getOutputDir(manga: Manga, fallback: File?): File? {
		val defaultDir = (fallback?.takeIfWriteable() ?: storageManager.getDefaultWriteableDir())
			?.let { accountSession.accountRoot(it) }
		if (defaultDir != null && LocalMangaOutput.get(defaultDir, manga) != null) {
			return defaultDir.also { it.mkdirs() }
		}
		return storageManager.getWriteableDirs()
			.map { accountSession.accountRoot(it) }
			.firstOrNull {
				LocalMangaOutput.get(it, manga) != null
			}?.also { it.mkdirs() } ?: defaultDir?.also { it.mkdirs() }
	}

	suspend fun cleanup(): Boolean {
		if (lock.isNotEmpty()) {
			return false
		}
		val dirs = accountRoots(writeable = true)
		return runInterruptible(Dispatchers.IO) {
			val filter = TempFileFilter()
			for (dir in dirs) {
				val interrupted = dir.withChildren { children ->
					for (child in children) {
						// A download may have started while we were sweeping. Abort
						// instead of deleting its in-progress temporary files.
						if (lock.isNotEmpty()) {
							return@withChildren true
						}
						if (filter.accept(child)) {
							child.deleteRecursively()
						}
					}
					false
				}
				if (interrupted) {
					return@runInterruptible false
				}
			}
			true
		}
	}

	fun getRawListAsFlow(): Flow<LocalManga> = channelFlow {
		val files = getAllFiles()
		val dispatcher = Dispatchers.IO.limitedParallelism(MAX_PARALLELISM)
		for (file in files) {
			launch(dispatcher) {
				runCatchingCancellable {
					LocalMangaParser.getOrNull(file)?.getManga(withDetails = false)
				}.onFailure { e ->
					e.printStackTraceDebug()
				}.onSuccess { m ->
					if (m != null) send(m)
				}
			}
		}
	}

	private suspend fun getRawList(): ArrayList<LocalManga> = getRawListAsFlow().toCollection(ArrayList())

	/** Storage directories of the active account (existing ones only). */
	private suspend fun accountRoots(writeable: Boolean = false): List<File> {
		val roots = if (writeable) storageManager.getWriteableDirs() else storageManager.getReadableDirs()
		return accountSession.accountRoots(roots).filter { it.exists() }
	}

	private suspend fun isInActiveAccountRoot(file: File): Boolean {
		val parent = file.parentFile?.absolutePath ?: return false
		return accountRoots().any { it.absolutePath == parent }
	}

	private suspend fun getAllFiles(): Sequence<File> = accountRoots()
		.asSequence()
		.flatMap { dir -> collectMangaCandidates(dir, depth = 0).asSequence() }

	/**
	 * Manga candidates directly inside [dir]. Plain container folders (a copy that
	 * ended up one or two levels too deep, e.g. `manga/backup/Book/`) are descended
	 * into up to [MAX_SCAN_DEPTH]; folders that already look like a manga root are
	 * never descended into — their children are chapters, not books.
	 */
	private fun collectMangaCandidates(dir: File, depth: Int): List<File> {
		val children = dir.withChildren { children ->
			children.filterNot {
				it.isHidden || it.shouldSkip() || isAccountsContainer(it)
			}.toList()
		}
		if (depth >= MAX_SCAN_DEPTH) return children
		val result = ArrayList<File>(children.size)
		for (child in children) {
			if (child.isFile) {
				result.add(child)
			} else if (child.isDirectory && looksLikeMangaDir(child)) {
				result.add(child)
			} else if (child.isDirectory) {
				result.addAll(collectMangaCandidates(child, depth + 1))
			}
		}
		return result
	}

	/** A directory with an index or with images/archives on top is a real manga root. */
	private fun looksLikeMangaDir(dir: File): Boolean {
		if (File(dir, LocalMangaOutput.ENTRY_NAME_INDEX).exists()) return true
		val children = dir.listFiles() ?: return false
		return children.any { f ->
			f.isFile && (
				f.name.endsWith(".zip", ignoreCase = true) ||
					f.name.endsWith(".cbz", ignoreCase = true) ||
					f.name.endsWith(".jpg", ignoreCase = true) ||
					f.name.endsWith(".jpeg", ignoreCase = true) ||
					f.name.endsWith(".png", ignoreCase = true) ||
					f.name.endsWith(".webp", ignoreCase = true) ||
					f.name.endsWith(".gif", ignoreCase = true) ||
					f.name.endsWith(".avif", ignoreCase = true)
				)
		}
	}

	/** The default account keeps legacy files at the root; the `accounts` folder is not a manga. */
	private fun isAccountsContainer(file: File): Boolean = accountSession.isDefaultAccount &&
		file.isDirectory && file.name == AccountSession.ACCOUNTS_DIR_NAME

	private fun Collection<LocalManga>.unwrap(): List<Manga> = map { it.manga }

	private fun File.shouldSkip(): Boolean = isDirectory && File(this, FILENAME_SKIP).exists()
}
