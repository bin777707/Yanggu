package app.aether.local.domain

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.withContext
import okio.buffer
import okio.sink
import okio.source
import app.aether.account.data.AccountSession
import app.aether.core.db.MangaDatabase
import app.aether.core.db.TABLE_CHAPTERS
import app.aether.core.db.TABLE_FAVOURITES
import app.aether.core.db.TABLE_HISTORY
import app.aether.core.db.TABLE_MANGA_TAGS
import app.aether.core.db.TABLE_PREFERENCES
import app.aether.core.exceptions.LocalStorageBusyException
import app.aether.core.parser.MangaDataRepository
import app.aether.core.prefs.AppSettings
import app.aether.core.util.ext.isWriteable
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.writeAllCancellable
import app.aether.local.data.LocalStorageChanges
import app.aether.local.data.LocalStorageManager
import app.aether.local.data.index.LocalMangaIndex
import app.aether.local.data.input.LocalMangaParser
import app.aether.local.data.isZipArchive
import app.aether.local.domain.model.LocalManga
import app.aether.parsers.util.longHashCode
import app.aether.parsers.util.runCatchingCancellable
import java.io.File
import javax.inject.Inject

private const val FILENAME_SKIP = ".notamanga"

private val MANGA_ID_TABLES = arrayOf(
	TABLE_HISTORY,
	TABLE_FAVOURITES,
	TABLE_MANGA_TAGS,
	TABLE_CHAPTERS,
	TABLE_PREFERENCES,
	"tracks",
	"track_logs",
	"suggestions",
	"stats",
	"bookmarks",
)

/**
 * Moves every top-level manga entry (folder or cbz/zip archive) of the app-private
 * manga directories into the given destination directory, then makes that directory
 * the manga storage directory and rebuilds the local index.
 *
 * The recognition rules stay the same: one entry is one manga; nothing is unpacked
 * or renamed, unless the target name is already taken (then a numeric suffix is added).
 *
 * Manga without an index.json get their id from the file path, so moving them changes
 * the id. Their reading data (history, favorites, bookmarks, stats...) is remapped to
 * the new id, so progress is not lost.
 */
class MigrateLocalMangaUseCase @Inject constructor(
	private val storageManager: LocalStorageManager,
	private val accountSession: AccountSession,
	private val settings: AppSettings,
	private val localMangaIndex: LocalMangaIndex,
	private val mangaDataRepository: MangaDataRepository,
	private val db: MangaDatabase,
	private val lock: MangaLock,
	@LocalStorageChanges private val localStorageChanges: MutableSharedFlow<LocalManga?>,
) {

	data class Result(
		val moved: Int,
		val failed: Int,
		val destination: File,
	)

	suspend operator fun invoke(destination: File): Result {
		if (lock.isNotEmpty()) {
			throw LocalStorageBusyException()
		}
		val targetRoot = accountSession.accountRoot(destination)
		val appRoots = storageManager.getApplicationStorageDirs()
			.map { accountSession.accountRoot(it) }
			.mapTo(HashSet()) { it.absolutePath }
		if (targetRoot.absolutePath in appRoots) {
			// Picked folder is one of the app-private manga directories: nothing to move.
			return Result(moved = 0, failed = 0, destination = destination)
		}
		ensureTargetDirectory(targetRoot)
		val sources = collectSourceEntries(destination, targetRoot)
		val remaps = ArrayList<Pair<Long, Long>>()
		var moved = 0
		var failed = 0
		try {
			for (file in sources) {
				val indexId = readIndexId(file)
				val oldId = indexId ?: file.absolutePath.longHashCode()
				val target = runCatchingCancellable {
					moveEntry(file, targetRoot)
				}.onFailure {
					it.printStackTraceDebug()
				}.getOrNull()
				if (target != null) {
					val newId = indexId ?: target.absolutePath.longHashCode()
					if (oldId != newId) {
						remaps += oldId to newId
					}
					moved++
				} else {
					failed++
				}
			}
		} catch (e: CancellationException) {
			if (moved > 0) {
				withContext(NonCancellable) { applyNewStorageDir(destination, remaps) }
			}
			throw e
		}
		applyNewStorageDir(destination, remaps)
		return Result(moved = moved, failed = failed, destination = destination)
	}

	private suspend fun applyNewStorageDir(destination: File, remaps: List<Pair<Long, Long>>) {
		settings.mangaStorageDir = destination
		storageManager.setDirIsNoMedia(destination)
		storageManager.setDirIsNoMedia(accountSession.accountRoot(destination))
		localMangaIndex.update()
		remapMangaIds(remaps)
		mangaDataRepository.cleanupLocalManga()
		localStorageChanges.emit(null)
	}

	/**
	 * Moves rows of [MANGA_ID_TABLES] from old ids to new ids and drops the old manga
	 * rows afterwards (foreign keys cascade to anything left behind). Foreign key checks
	 * are deferred to commit time because history and its dependents are updated separately.
	 * Rows that conflict with already existing rows of the new id are kept as is, the
	 * leftovers of the old id are removed by the cascade on the manga row.
	 */
	private suspend fun remapMangaIds(remaps: List<Pair<Long, Long>>) {
		if (remaps.isEmpty()) {
			return
		}
		runCatchingCancellable {
			runInterruptible(Dispatchers.IO) {
				db.beginTransaction()
				try {
					val sql = db.openHelper.writableDatabase
					// Foreign key checks are deferred to commit time because history and its
					// dependents (stats) are updated one table after another.
					sql.execSQL("PRAGMA defer_foreign_keys = TRUE")
					for ((oldId, newId) in remaps) {
						if (oldId == newId) {
							continue
						}
						for (table in MANGA_ID_TABLES) {
							sql.execSQL(
								"UPDATE OR IGNORE `$table` SET `manga_id` = ? WHERE `manga_id` = ?",
								arrayOf<Any?>(newId, oldId),
							)
						}
						sql.execSQL("DELETE FROM `manga` WHERE `manga_id` = ?", arrayOf<Any?>(oldId))
					}
					db.setTransactionSuccessful()
				} finally {
					// endTransaction on the Room database also refreshes the invalidation tracker,
					// so open screens observe the remapped rows.
					db.endTransaction()
				}
			}
		}.onFailure {
			it.printStackTraceDebug()
		}
	}

	private suspend fun readIndexId(file: File): Long? = runCatchingCancellable {
		LocalMangaParser(file).getMangaInfo()?.id
	}.onFailure {
		it.printStackTraceDebug()
	}.getOrNull()

	private suspend fun ensureTargetDirectory(dir: File) {
		val writeable = runCatchingCancellable {
			runInterruptible(Dispatchers.IO) {
				(dir.isDirectory || dir.mkdirs() || dir.isDirectory) && dir.isWriteable()
			}
		}.onFailure {
			it.printStackTraceDebug()
		}.getOrDefault(false)
		if (!writeable) {
			throw AccessDeniedException(dir)
		}
	}

	private suspend fun collectSourceEntries(destination: File, targetRoot: File): List<File> {
		val roots = storageManager.getApplicationStorageDirs()
			.map { accountSession.accountRoot(it) }
			.distinctBy { it.absolutePath }
			.filter { root ->
				val path = root.absolutePath
				val destPath = destination.absolutePath
				val targetPath = targetRoot.absolutePath
				path != destPath && path != targetPath && !destPath.startsWith("$path${File.separator}")
			}
		return runInterruptible(Dispatchers.IO) {
			roots.filter { it.isDirectory }
				.flatMap { root ->
					root.listFiles().orEmpty().filter { child ->
						!child.isHidden &&
							child.absolutePath != destination.absolutePath &&
							child.absolutePath != targetRoot.absolutePath &&
							!containsFile(child, destination) &&
							!(child.isDirectory && File(child, FILENAME_SKIP).exists()) &&
							!isAccountsContainer(child) &&
							(child.isDirectory || child.isZipArchive)
					}
				}
		}
	}

	/** True when [file] is a directory that contains [other] somewhere below it. */
	private fun containsFile(file: File, other: File): Boolean =
		file.isDirectory && other.absolutePath.startsWith(file.absolutePath + File.separator)

	/** The default account keeps legacy files at the root; the `accounts` folder is not a manga. */
	private fun isAccountsContainer(file: File): Boolean = accountSession.isAccountsContainer(file)

	/** Moves one entry; returns the new location, or null when the entry was not moved. */
	private suspend fun moveEntry(source: File, destinationDir: File): File? {
		val target = resolveTargetFile(destinationDir, source)
		val renamed = runInterruptible(Dispatchers.IO) { source.renameTo(target) && target.exists() }
		if (renamed) {
			return target
		}
		// rename failed (e.g. destination is on another volume): copy, verify, then delete the source
		val copied = try {
			copyEntry(source, target)
		} catch (e: CancellationException) {
			deleteQuietly(target)
			throw e
		} catch (e: Throwable) {
			e.printStackTraceDebug()
			deleteQuietly(target)
			return null
		}
		if (!copied) {
			deleteQuietly(target)
			return null
		}
		val deleted = runInterruptible(Dispatchers.IO) { source.deleteRecursively() }
		if (!deleted) {
			// The source is still intact; drop the copy to avoid a duplicate entry.
			deleteQuietly(target)
			return null
		}
		return target
	}

	private suspend fun resolveTargetFile(destinationDir: File, source: File): File =
		runInterruptible(Dispatchers.IO) {
			val name = source.name
			val isDir = source.isDirectory
			val base = if (isDir) name else name.substringBeforeLast('.')
			val ext = if (isDir) {
				""
			} else {
				val e = name.substringAfterLast('.', "")
				if (e.isEmpty()) "" else ".$e"
			}
			var i = 0
			var candidate: File
			while (true) {
				candidate = File(destinationDir, if (i == 0) name else base + "_" + i + ext)
				if (!candidate.exists()) {
					break
				}
				i++
			}
			candidate
		}

	private suspend fun copyEntry(source: File, target: File): Boolean {
		if (source.isDirectory) {
			if (!runInterruptible(Dispatchers.IO) { target.mkdirs() || target.isDirectory }) {
				return false
			}
			val children = runInterruptible(Dispatchers.IO) { source.listFiles().orEmpty().toList() }
			for (child in children) {
				if (!copyEntry(child, File(target, child.name))) {
					return false
				}
			}
			return true
		}
		val copied = runCatchingCancellable {
			withContext(Dispatchers.IO) {
				target.parentFile?.mkdirs()
				source.source().use { input ->
					target.sink().buffer().use { output ->
						output.writeAllCancellable(input)
					}
				}
			}
		}.onFailure {
			it.printStackTraceDebug()
		}.isSuccess
		if (!copied) {
			return false
		}
		val sourceLength = runInterruptible(Dispatchers.IO) { source.length() }
		val targetLength = runInterruptible(Dispatchers.IO) { target.length() }
		return sourceLength == targetLength
	}

	private suspend fun deleteQuietly(file: File) = withContext(NonCancellable) {
		runCatchingCancellable {
			runInterruptible(Dispatchers.IO) {
				if (file.exists()) {
					file.deleteRecursively()
				}
			}
		}
		Unit
	}
}
