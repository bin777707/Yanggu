package app.aether.local.data

import java.io.File
import java.util.zip.ZipFile

/**
 * A path-derived local manga ID normally changes when an unindexed manga is moved.
 * Keep its old ID in a hidden sidecar so account-folder migration does not orphan reading data.
 */
internal const val MIGRATED_MANGA_ID_MARKER = ".aether_manga_id"

internal fun File.mangaIdMarker(): File = if (isDirectory) {
	File(this, MIGRATED_MANGA_ID_MARKER)
} else {
	File(parentFile, ".$name$MIGRATED_MANGA_ID_MARKER")
}

internal fun File.hasMangaIndex(): Boolean {
	if (isDirectory) return File(this, "index.json").isFile
	return runCatching { ZipFile(this).use { it.getEntry("index.json") != null } }.getOrDefault(false)
}
