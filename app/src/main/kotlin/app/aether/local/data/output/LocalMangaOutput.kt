package app.aether.local.data.output

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okio.Closeable
import app.aether.core.prefs.DownloadFormat
import app.aether.core.util.ext.MimeType
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.toFileNameSafe
import app.aether.local.data.input.LocalMangaParser
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaChapter
import app.aether.parsers.util.runCatchingCancellable
import java.io.File
import java.util.concurrent.ConcurrentHashMap

sealed class LocalMangaOutput(
	val rootFile: File,
) : Closeable {

	abstract suspend fun mergeWithExisting()

	abstract suspend fun addCover(file: File, type: MimeType?)

	abstract suspend fun addPage(chapter: IndexedValue<MangaChapter>, file: File, pageNumber: Int, type: MimeType?)

	abstract suspend fun flushChapter(chapter: MangaChapter): Boolean

	abstract suspend fun finish()

	abstract suspend fun cleanup()

	final override fun close() {
		try {
			closeImpl()
		} finally {
			claimedPaths.remove(rootFile.absolutePath)
		}
	}

	protected abstract fun closeImpl()

	companion object {

		const val ENTRY_NAME_INDEX = "index.json"
		const val SUFFIX_TMP = ".tmp"
		private val mutex = Mutex()

		/**
		 * Targets that an unfinished download has already reserved. Two different books
		 * with the same title would otherwise both pick the same file name and the
		 * second one to finish would silently overwrite the first.
		 */
		private val claimedPaths = ConcurrentHashMap.newKeySet<String>()

		suspend fun getOrCreate(
			root: File,
			manga: Manga,
			format: DownloadFormat,
		): LocalMangaOutput = withContext(Dispatchers.IO) {
			val targetFormat = if (format == DownloadFormat.AUTOMATIC) {
				if (manga.chapters.let { it != null && it.size <= 3 }) {
					DownloadFormat.SINGLE_CBZ
				} else {
					DownloadFormat.MULTIPLE_CBZ
				}
			} else {
				format
			}
			checkNotNull(getImpl(root, manga, onlyIfExists = false, format = targetFormat))
		}

		suspend fun get(root: File, manga: Manga): LocalMangaOutput? = withContext(Dispatchers.IO) {
			getImpl(root, manga, onlyIfExists = true, format = DownloadFormat.AUTOMATIC)
		}

		private suspend fun getImpl(
			root: File,
			manga: Manga,
			onlyIfExists: Boolean,
			format: DownloadFormat,
		): LocalMangaOutput? {
			mutex.withLock {
				var i = 0
				val baseName = manga.title.toFileNameSafe()
				while (true) {
					val fileName = if (i == 0) baseName else baseName + "_$i"
					val dir = File(root, fileName)
					val zip = File(root, "$fileName.cbz")
					i++
					return when {
						dir.isDirectory -> {
							if (canWriteTo(dir, manga)) {
								LocalMangaDirOutput(dir, manga)
							} else {
								continue
							}
						}

						zip.isFile -> if (canWriteTo(zip, manga)) {
							LocalMangaZipOutput(zip, manga)
						} else {
							continue
						}

						!onlyIfExists -> {
							val target = when (format) {
								DownloadFormat.AUTOMATIC -> return null
								DownloadFormat.SINGLE_CBZ -> zip
								DownloadFormat.MULTIPLE_CBZ -> dir
							}
							// Skip a name that another download is currently writing to.
							if (!claimedPaths.add(target.absolutePath)) {
								continue
							}
							if (format == DownloadFormat.SINGLE_CBZ) {
								LocalMangaZipOutput(target, manga)
							} else {
								LocalMangaDirOutput(target, manga)
							}
						}

						else -> null
					}
				}
			}
		}

		private suspend fun canWriteTo(file: File, manga: Manga): Boolean {
			val info = runCatchingCancellable {
				LocalMangaParser(file).getMangaInfo()
			}.onFailure {
				it.printStackTraceDebug()
			}.getOrNull() ?: return false
			return info.id == manga.id
		}
	}
}
