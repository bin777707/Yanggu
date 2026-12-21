package app.aether.core.image

import okhttp3.internal.closeQuietly
import okio.FileSystem
import okio.Path
import okio.openZip
import java.io.File
import java.util.zip.ZipFile

/**
 * Keeps a few opened CBZ archives around.
 *
 * Opening an archive is not free: both [ZipFile] and okio's `ZipFileSystem` have to
 * read and index the whole ZIP central directory. The reader used to do that for
 * every single page (and several times per page), which made reading a local CBZ —
 * especially one with many pages — needlessly slow.
 *
 * The handles are cheap to keep open (a file descriptor plus the in-memory entry
 * index) and are validated against the file's last modification time and length, so
 * a re-downloaded or replaced archive is never served from a stale handle.
 */
object CbzArchiveCache {

	private const val MAX_ENTRIES = 8

	private val lock = Any()

	private val fileSystems = object : LinkedHashMap<String, FileSystemEntry>(MAX_ENTRIES, 0.75f, true) {
		override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, FileSystemEntry>?): Boolean {
			return size > MAX_ENTRIES
		}
	}

	private val zipFiles = object : LinkedHashMap<String, ZipFileEntry>(MAX_ENTRIES, 0.75f, true) {
		override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, ZipFileEntry>?): Boolean {
			if (size <= MAX_ENTRIES) {
				return false
			}
			eldest?.value?.zipFile?.closeQuietly()
			return true
		}
	}

	private class FileSystemEntry(val fileSystem: FileSystem, val stamp: Long)

	private class ZipFileEntry(val zipFile: ZipFile, val stamp: Long)

	fun getFileSystem(path: Path): FileSystem {
		val file = path.toFile()
		val key = file.absolutePath
		val stamp = stampOf(file)
		return synchronized(lock) {
			fileSystems[key]?.takeIf { it.stamp == stamp }?.fileSystem
				?: FileSystem.SYSTEM.openZip(path).also { fileSystem ->
					fileSystems[key] = FileSystemEntry(fileSystem, stamp)
				}
		}
	}

	fun getZipFile(file: File): ZipFile {
		val key = file.absolutePath
		val stamp = stampOf(file)
		return synchronized(lock) {
			zipFiles[key]?.takeIf { it.stamp == stamp }?.zipFile
				?: ZipFile(file).also { zipFile ->
					zipFiles[key] = ZipFileEntry(zipFile, stamp)
				}
		}
	}

	private fun stampOf(file: File): Long = file.lastModified() * 31L + file.length()
}
