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
import app.aether.local.data.hasMangaIndex
import app.aether.local.data.mangaIdMarker
import app.aether.parsers.util.longHashCode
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
		manga.isLocal -> LocalMangaParser(manga.url.toUri().let { uri ->
			// Account folders are renamed and legacy trees are migrated in place; a row can
			// point at a stale path while the file itself lives under the current root.
			val path = uri.path
			val resolved = path?.let { resolveLocalPath(it) }
			if (resolved != null && resolved != path) File(resolved).toUri() else uri
		}).getManga(withDetails = true).manga
		else -> requireNotNull(findSavedManga(manga, withDetails = true)?.manga) {
			"Manga is not local or saved"
		}
	}

	/**
	 * Re-anchor a recorded local path onto the active account's storage roots when the file
	 * no longer exists at its recorded location (renamed folder, migrated legacy tree).
	 * Returns the original path when the file is present or cannot be located anywhere.
	 */
	private suspend fun resolveLocalPath(path: String): String? {
		if (File(path).exists()) return path
		val segments = path.split('/')
		val marker = segments.indexOfLast { it == "account" || it == "accounts" }
		if (marker < 0 || marker + 2 >= segments.size) return null
		val relative = segments.subList(marker + 2, segments.size).joinToString("/")
		return accountRoots().firstNotNullOfOrNull { root ->
			File(root, relative).takeIf { it.exists() }?.absolutePath
		}
	}

	override suspend fun getPages(chapter: MangaChapter): List<MangaPage> {
		val uri = chapter.url.toUri()
		val path = uri.path
		val resolved = path?.let { resolveLocalPath(it) }
		if (resolved == null || resolved == path) {
			return LocalMangaParser(uri).getPages(chapter)
		}
		val resolvedUri = uri.buildUpon().path(resolved).build()
		return LocalMangaParser(resolvedUri).getPages(chapter.copy(url = resolvedUri.toString()))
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

	suspend fun findSavedManga(
		remoteManga: Manga,
		withDetails: Boolean = true,
		accountId: Long = accountSession.activeId,
	): LocalManga? = runCatchingCancellable {
		// The database index is a single-account cache. Only consult it for the active profile.
		if (accountId == accountSession.activeId) {
			localMangaIndex.get(remoteManga.id, withDetails)?.let { cached ->
				if (isInActiveAccountRoot(cached.file, accountId)) return@runCatchingCancellable cached
			}
		}
		// fast path
		val roots = accountRoots(accountId = accountId)
		LocalMangaParser.find(roots, remoteManga)?.let {
			return it.getManga(withDetails)
		}
		// slow path
		val files = getAllFiles(accountId)
		return channelFlow {
			for (file in files) {
				launch {
					val mangaInput = LocalMangaParser.getOrNull(file)
					runCatchingCancellable {
						val mangaInfo = mangaInput?.getMangaInfo()
						if (mangaInfo != null && mangaInfo.id == remoteManga.id) {
							send(mangaInput)
						}
					}.onFailure {
						it.printStackTraceDebug()
					}
				}
			}
		}.firstOrNull()?.getManga(withDetails)
	}.onSuccess { x: LocalManga? ->
		if (x != null && accountId == accountSession.activeId) {
			localMangaIndex.put(x)
		}
	}.onFailure {
		it.printStackTraceDebug()
	}.getOrNull()

	override suspend fun getPageUrl(page: MangaPage) = page.url

	override suspend fun getRelated(seed: Manga): List<Manga> = emptyList()

	suspend fun getOutputDir(
		manga: Manga,
		fallback: File?,
		accountId: Long = accountSession.activeId,
	): File? {
		val defaultDir = (fallback?.takeIfWriteable() ?: storageManager.getDefaultWriteableDir())
			?.let { accountSession.accountRoot(it, accountId) }
		if (defaultDir != null && LocalMangaOutput.get(defaultDir, manga) != null) {
			return defaultDir.also { ensureMangaRoot(it) }
		}
		return storageManager.getWriteableDirs()
			.map { accountSession.accountRoot(it, accountId) }
			.firstOrNull {
				LocalMangaOutput.get(it, manga) != null
			}?.also { ensureMangaRoot(it) } ?: defaultDir?.also { ensureMangaRoot(it) }
	}

	private fun ensureMangaRoot(dir: File) {
		dir.mkdirs()
		if (dir.canWrite()) runCatching { File(dir, ".nomedia").createNewFile() }
		dir.parentFile?.parentFile?.takeIf(File::canWrite)?.let { storageRoot ->
			runCatching { File(storageRoot, ".nomedia").createNewFile() }
		}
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

	/** Storage directories of the active account. Legacy root and renamed-folder entries are
	 * moved into the current username directory before they are indexed. */
	private suspend fun accountRoots(
		writeable: Boolean = false,
		accountId: Long = accountSession.activeId,
	): List<File> {
		val storageRoots = if (writeable) storageManager.getWriteableDirs() else storageManager.getReadableDirs()
		val targets = storageRoots.map { root -> root to accountSession.accountRoot(root, accountId) }
		for ((storageRoot, target) in targets) {
			val legacyRoots = accountSession.accountRoots(listOf(storageRoot), accountId)
			runInterruptible(Dispatchers.IO) {
				if (!target.exists()) target.mkdirs()
				if (storageRoot.canWrite()) runCatching { File(storageRoot, ".nomedia").createNewFile() }
				if (target.canWrite()) runCatching { File(target, ".nomedia").createNewFile() }
				if (accountSession.isDefaultAccount(accountId) && storageRoot.canWrite()) {
					// Downloads made by older versions were stored directly in the manga root.
					migrateDirectoryContents(storageRoot, target)
				}
				for (legacy in legacyRoots) {
					if (legacy.absolutePath == target.absolutePath) continue
					if (legacy.parentFile?.absolutePath == storageRoot.absolutePath) continue
					if (legacy.exists() && legacy.isDirectory) migrateDirectoryContents(legacy, target)
				}
				if (storageRoot.canWrite()) {
					removeEmptyAccountDirectories(storageRoot, target, legacyRoots)
				}
			}
			if (target.canWrite()) runCatching { storageManager.setDirIsNoMedia(target) }
		}
		val result = accountSession.accountRoots(storageRoots, accountId).filter { it.exists() && it.isDirectory }.toMutableList()
		if (accountSession.isDefaultAccount(accountId)) {
			// Keep any unreadable legacy leftovers visible to the original owner if a move was
			// blocked by storage permissions; never expose them to other accounts.
			result += storageRoots.filter { root -> root.listFiles().orEmpty().any { isLegacyMangaEntry(it) } }
		}
		return result.distinctBy { it.absolutePath }
	}

	/** Remove only empty per-account directories; never touch folders that still contain manga. */
	private fun removeEmptyAccountDirectories(storageRoot: File, target: File, legacyRoots: List<File>) {
		val containers = listOf(
			File(storageRoot, AccountSession.ACCOUNT_DIR_NAME),
			File(storageRoot, AccountSession.LEGACY_ACCOUNT_DIR_NAME),
		)
		val candidates = (containers.flatMap { it.listFiles().orEmpty().filter(File::isDirectory) } + legacyRoots)
			.distinctBy { it.absolutePath }
		for (dir in candidates) {
			if (dir.absolutePath == target.absolutePath) continue
			if (dir.parentFile?.name !in setOf(AccountSession.ACCOUNT_DIR_NAME, AccountSession.LEGACY_ACCOUNT_DIR_NAME)) continue
			val children = dir.listFiles() ?: continue
			if (children.all { it.name == ".nomedia" }) {
				runCatching { dir.deleteRecursively() }
			}
		}
	}

	private fun migrateDirectoryContents(source: File, target: File) {
		if (!source.isDirectory || source.absolutePath == target.absolutePath) return
		target.mkdirs()
		for (entry in source.listFiles().orEmpty()) {
			if (!isLegacyMangaEntry(entry)) continue
			val oldMarker = entry.mangaIdMarker()
			val createdMarker = !entry.hasMangaIndex() && !oldMarker.exists() && runCatching {
				oldMarker.writeText(entry.absolutePath.longHashCode().toString())
				true
			}.getOrDefault(false)
			var destination = File(target, entry.name)
			var suffix = 1
			while (destination.exists()) {
				val base = if (entry.isDirectory) entry.name else entry.name.substringBeforeLast('.')
				val extension = if (entry.isDirectory) "" else entry.name.substringAfterLast('.', "").let { if (it.isEmpty()) "" else ".$it" }
				destination = File(target, "${base}_$suffix$extension")
				suffix++
			}
			var moved = entry.renameTo(destination)
			if (!moved) {
				val copied = runCatching {
					entry.copyRecursively(destination, overwrite = false)
					destination.exists()
				}.getOrDefault(false)
				moved = copied && runCatching { entry.deleteRecursively() && !entry.exists() }.getOrDefault(false)
				if (!moved) destination.deleteRecursively()
			}
			if (moved && !entry.isDirectory && oldMarker.exists()) {
				val newMarker = destination.mangaIdMarker()
				if (!oldMarker.renameTo(newMarker)) {
					runCatching { oldMarker.copyTo(newMarker, overwrite = true); oldMarker.delete() }
				}
			}
			if (!moved && createdMarker) oldMarker.delete()
		}
	}

	private fun isLegacyMangaEntry(file: File): Boolean = !file.isHidden &&
		file.name != ".nomedia" && !accountSession.isAccountsContainer(file) &&
		!(file.isDirectory && File(file, FILENAME_SKIP).exists()) &&
		(file.isDirectory || file.isZipArchive)

	private suspend fun isInActiveAccountRoot(file: File, accountId: Long): Boolean {
		val parent = file.parentFile?.absolutePath ?: return false
		return accountRoots(accountId = accountId).any { it.absolutePath == parent }
	}

	private suspend fun getAllFiles(accountId: Long = accountSession.activeId) = accountRoots(accountId = accountId)
		.asSequence()
		.flatMap { dir ->
			dir.withChildren { children ->
				children.filterNot {
					it.isHidden || it.shouldSkip() || isAccountsContainer(it)
				}.toList()
			}
		}

	/** The default account keeps legacy files at the root; the `accounts` folder is not a manga. */
	private fun isAccountsContainer(file: File): Boolean = accountSession.isAccountsContainer(file)

	private fun Collection<LocalManga>.unwrap(): List<Manga> = map { it.manga }

	private fun File.shouldSkip(): Boolean = isDirectory && File(this, FILENAME_SKIP).exists()
}
