import app.aether.reader.domain.PageHold
import app.aether.reader.domain.TempPageFiles
import java.io.File
import java.nio.file.Files
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

private var passed = 0

private fun check(cond: Boolean, msg: String) {
	if (!cond) throw AssertionError("FAILED: $msg")
	passed++
}

private fun newDir(): File = Files.createTempDirectory("tmpages").toFile()

private fun newFiles(dir: File = newDir()) = TempPageFiles(dir)

fun testCreateWritesAndTracks() {
	val files = newFiles()
	val f = files.create("png") { it.writeBytes(byteArrayOf(1, 2, 3)) }
	check(f.exists() && f.length() == 3L, "create writes contents")
	check(f.name.endsWith(".png"), "extension kept")
	check(files.contains(f), "created file is inside the managed dir")
	check(files.size() == 1, "created file is tracked")
	check(files.retain(f), "retain works on a fresh file")
}

fun testReleaseDeletesAtZero() {
	val files = newFiles()
	val f = files.create("jpg") { it.writeText("x") }
	check(files.retain(f), "retain 1")
	check(files.retain(f), "retain 2")
	files.release(f)
	check(f.exists(), "still alive with one reference left")
	files.release(f)
	check(!f.exists(), "deleted when last reference released")
	check(files.size() == 0, "untracked after deletion")
}

fun testRetainAfterDeleteFails() {
	val files = newFiles()
	val f = files.create("jpg") { it.writeText("x") }
	files.release(f) // count 0 -> deleted
	check(!f.exists(), "file deleted at zero")
	check(!files.retain(f), "retain of deleted file returns false")
}

fun testReleaseUnknownIsNoop() {
	val files = newFiles()
	val stranger = File(newDir(), "stranger.jpg").apply { writeText("keep me") }
	files.release(stranger)
	check(stranger.exists(), "release of untracked file does not delete it")
	check(!files.retain(stranger), "retain of untracked file returns false")
}

fun testFailedWriteCleansUp() {
	val files = newFiles()
	var created: File? = null
	val error = runCatching {
		files.create("jpg") { file ->
			created = file
			file.writeText("partial")
			throw IllegalStateException("boom")
		}
	}.exceptionOrNull()
	check(error is IllegalStateException, "write error is rethrown")
	check(created != null && !created!!.exists(), "partial file deleted")
	check(files.size() == 0, "failed file is not tracked")
}

fun testClearDeletesAllAndDisablesFurtherUse() {
	val files = newFiles()
	val a = files.create("jpg") { it.writeText("a") }
	val b = files.create("jpg") { it.writeText("b") }
	files.clear()
	check(!a.exists() && !b.exists(), "clear deletes all tracked files")
	check(!files.retain(a), "retain after clear fails")
	files.release(a) // must not throw
	check(files.size() == 0, "clear empties tracking")
}

fun testPageHoldKeepsFileWhileHeldAndSwitches() {
	val files = newFiles()
	val pageA = files.create("jpg") { it.writeText("A") }
	val pageB = files.create("jpg") { it.writeText("B") }
	val hold = PageHold<File>(files::retain, files::release)

	check(hold.hold(pageA), "hold A")
	check(hold.hold(pageB), "switch to B")
	check(!pageA.exists(), "A released and deleted when the view switched to B")
	check(pageB.exists(), "B kept while held")

	hold.releaseHeld()
	check(!pageB.exists(), "B deleted after releaseHeld")
	hold.releaseHeld() // idempotent
}

fun testPageHoldSameValueTwiceDoesNotFreeIt() {
	// Regression: the old implementation released the old reference before retaining the new one,
	// so re-holding the same page deleted it and the retain then failed.
	val files = newFiles()
	val page = files.create("jpg") { it.writeText("P") }
	val hold = PageHold<File>(files::retain, files::release)
	check(hold.hold(page), "first hold")
	check(hold.hold(page), "re-hold of the same page must succeed")
	check(page.exists(), "page still exists after re-hold")
	hold.releaseHeld()
	check(!page.exists(), "page deleted after the single release")
}

fun testPageHoldFailedRetainKeepsPrevious() {
	val files = newFiles()
	val good = files.create("jpg") { it.writeText("G") }
	val gone = files.create("jpg") { it.writeText("X") }
	files.release(gone) // now untracked
	val hold = PageHold<File>(files::retain, files::release)
	check(hold.hold(good), "hold good")
	check(!hold.hold(gone), "hold of deleted page reports failure")
	check(good.exists(), "previous page is still retained after a failed hold")
	hold.releaseHeld()
	check(!good.exists(), "previous page released afterwards")
}

fun testConcurrentRetainReleaseIsBalanced() {
	val files = newFiles()
	val page = files.create("jpg") { it.writeText("C") }
	check(files.retain(page), "owner reference")
	val pool = Executors.newFixedThreadPool(8)
	val failures = AtomicInteger(0)
	repeat(8) {
		pool.execute {
			repeat(2000) {
				if (!files.retain(page)) failures.incrementAndGet()
				files.release(page)
			}
		}
	}
	pool.shutdown()
	check(pool.awaitTermination(60, TimeUnit.SECONDS), "workers finished")
	check(failures.get() == 0, "no retain failed while the owner reference existed")
	check(page.exists(), "file alive while the owner reference exists")
	files.release(page)
	check(!page.exists(), "file deleted when the owner releases")
}

fun main() {
	val tests = listOf<() -> Unit>(
		::testCreateWritesAndTracks,
		::testReleaseDeletesAtZero,
		::testRetainAfterDeleteFails,
		::testReleaseUnknownIsNoop,
		::testFailedWriteCleansUp,
		::testClearDeletesAllAndDisablesFurtherUse,
		::testPageHoldKeepsFileWhileHeldAndSwitches,
		::testPageHoldSameValueTwiceDoesNotFreeIt,
		::testPageHoldFailedRetainKeepsPrevious,
		::testConcurrentRetainReleaseIsBalanced,
	)
	for (t in tests) {
		t()
	}
	println("ALL PASSED: $passed checks in ${tests.size} tests")
}
