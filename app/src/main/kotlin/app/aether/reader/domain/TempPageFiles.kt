package app.aether.reader.domain

import java.io.File
import java.util.UUID

/**
 * Temp files for extracted CBZ pages, reference counted.
 *
 * A file lives while at least one holder uses it; once the last reference is released it is
 * deleted. Has no Android dependencies so it can be unit tested on the JVM.
 */
class TempPageFiles(private val dir: File) {

	private val counts = HashMap<String, Int>()

	/**
	 * Creates a new tracked file with zero references. [write] fills it; on failure the file is
	 * deleted and the exception is rethrown.
	 */
	fun create(extension: String, write: (File) -> Unit): File {
		dir.mkdirs()
		val file = File(dir, UUID.randomUUID().toString() + "." + extension)
		try {
			write(file)
		} catch (e: Throwable) {
			file.delete()
			throw e
		}
		synchronized(counts) {
			counts[file.absolutePath] = 0
		}
		return file
	}

	/** Adds a reference. Returns false if the file is not tracked (never created or already deleted). */
	fun retain(file: File): Boolean = synchronized(counts) {
		val count = counts[file.absolutePath] ?: return false
		counts[file.absolutePath] = count + 1
		true
	}

	/** Drops a reference; deletes the file when the count reaches zero. Unknown files are ignored. */
	fun release(file: File) {
		val path = file.absolutePath
		val delete = synchronized(counts) {
			val count = counts[path] ?: return
			if (count > 1) {
				counts[path] = count - 1
				false
			} else {
				counts.remove(path)
				true
			}
		}
		if (delete) {
			File(path).delete()
		}
	}

	/** Whether [file] is directly inside the managed directory. */
	fun contains(file: File): Boolean = file.parentFile?.absolutePath == dir.absolutePath

	/** Number of tracked files. */
	fun size(): Int = synchronized(counts) { counts.size }

	/** Forgets and deletes every tracked file. Later retain/release calls on them are no-ops. */
	fun clear() {
		val paths = synchronized(counts) {
			val list = counts.keys.toList()
			counts.clear()
			list
		}
		paths.forEach { File(it).delete() }
	}
}

/**
 * Holds at most one value at a time, retaining it while held. Used by a view model to keep the
 * page it is showing alive, and to switch over without ever dropping the reference to the page it
 * still shows.
 */
class PageHold<T : Any>(
	private val retain: (T) -> Boolean,
	private val release: (T) -> Unit,
) {

	private val lock = Any()
	private var held: T? = null

	/**
	 * Retains [value] and releases the previously held value. The new reference is taken before the
	 * old one is dropped, so holding the same value again never frees it. Returns false (and keeps
	 * the previous value) if [value] can not be retained.
	 */
	fun hold(value: T): Boolean = synchronized(lock) {
		if (!retain(value)) {
			return false
		}
		val previous = held
		held = value
		if (previous != null) {
			release(previous)
		}
		true
	}

	/** Releases the held value, if any. */
	fun releaseHeld() {
		synchronized(lock) {
			val value = held ?: return
			held = null
			release(value)
		}
	}
}
