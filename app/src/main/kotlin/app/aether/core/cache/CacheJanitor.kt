package app.aether.core.cache

import android.content.Context
import app.aether.local.data.CacheDir
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

/**
 * One-shot background reclaim of cache files that the size-bounded caches only
 * trim lazily while writing:
 *
 *  - the Coil thumbnail cache budgets itself as a percentage of *free disk*, so
 *    on modern devices that budget is multiple gigabytes: an already-oversized
 *    directory never evicts and survives restarts untouched (the reported
 *    13k files / 313 MB).
 *  - avatar crop temporaries are deleted by their owners only in the happy
 *    path, and extracted reader pages only while the owning reader is alive.
 *
 * Runs once per process right after start-up so "restart the app" actually
 * shrinks the cache directory again. Oldest files go first, mirroring the LRU
 * behaviour of the caches themselves.
 */
@Singleton
class CacheJanitor @Inject constructor(
	@ApplicationContext private val context: Context,
) {

	fun sweep() {
		val roots = context.externalCacheDirs.filterNotNull() + context.cacheDir
		for (root in roots) {
			trimCacheDirectory(File(root, CacheDir.THUMBS.dir))
			deleteStale(root, prefix = "avatar_crop_")
			deleteStale(File(root, READER_PAGES_DIR), prefix = null)
		}
	}

	/** Deletes oldest files until the directory is back within both budgets. */
	private fun trimCacheDirectory(dir: File) {
		val files = dir.listFiles()?.filter { it.isFile }?.sortedBy { it.lastModified() }
			?: return
		var totalBytes = files.sumOf { it.length() }
		var count = files.size
		if (totalBytes <= MAX_THUMBS_BYTES && count <= MAX_THUMBS_FILES) return
		for (file in files) {
			if (totalBytes <= TRIM_TARGET_BYTES && count <= TRIM_TARGET_FILES) return
			val length = file.length()
			if (file.delete()) {
				totalBytes -= length
				count--
			}
		}
	}

	private fun deleteStale(dir: File, prefix: String?) {
		val cutoff = System.currentTimeMillis() - STALE_AFTER_MS
		dir.listFiles()?.forEach { file ->
			if (!file.isFile || file.lastModified() >= cutoff) return@forEach
			if (prefix != null && !file.name.startsWith(prefix)) return@forEach
			file.delete()
		}
	}

	companion object {
		/** Mirrors LocalStorageManager.CACHE_SIZE_MAX so all disk caches agree. */
		private const val MAX_THUMBS_BYTES = 250L * 1024 * 1024
		private const val MAX_THUMBS_FILES = 10_000
		private const val TRIM_TARGET_BYTES = (MAX_THUMBS_BYTES * 9) / 10
		private const val TRIM_TARGET_FILES = (MAX_THUMBS_FILES * 9) / 10
		private const val STALE_AFTER_MS = 24L * 60 * 60 * 1000

		/** Kept in sync with reader.domain.PageLoader.PAGE_TEMP_DIR. */
		private const val READER_PAGES_DIR = "reader_pages"
	}
}
