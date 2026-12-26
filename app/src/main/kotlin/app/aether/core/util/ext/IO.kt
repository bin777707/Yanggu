package app.aether.core.util.ext

import android.content.ContentResolver
import android.net.Uri
import androidx.annotation.CheckResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.withContext
import okhttp3.ResponseBody
import okio.BufferedSink
import okio.BufferedSource
import okio.FileSystem
import okio.IOException
import okio.Path
import okio.Source
import okio.source
import app.aether.core.util.CancellableSource
import app.aether.core.util.progress.ProgressResponseBody
import java.io.InputStream
import java.nio.ByteBuffer

fun ResponseBody.withProgress(progressState: MutableStateFlow<Float>): ResponseBody {
	return ProgressResponseBody(this, progressState)
}

suspend fun Source.cancellable(): Source {
	val job = currentCoroutineContext()[Job]
	return CancellableSource(job, this)
}

suspend fun BufferedSink.writeAllCancellable(source: Source) = withContext(Dispatchers.IO) {
	writeAll(source.cancellable())
}

fun BufferedSource.readByteBuffer(): ByteBuffer {
	val bytes = readByteArray()
	return ByteBuffer.allocateDirect(bytes.size)
		.put(bytes)
		.rewind() as ByteBuffer
}

@Deprecated("")
fun InputStream.toByteBuffer(): ByteBuffer {
	// readBytes() already returns a correctly sized array, so the extra
	// ByteArrayOutputStream + toByteArray() round trip only copied the whole
	// image once more for no reason.
	val bytes = readBytes()
	return ByteBuffer.allocateDirect(bytes.size).put(bytes).rewind() as ByteBuffer
}

fun FileSystem.isDirectory(path: Path) = try {
	metadataOrNull(path)?.isDirectory == true
} catch (_: IOException) {
	false
}

fun FileSystem.isRegularFile(path: Path) = try {
	metadataOrNull(path)?.isRegularFile == true
} catch (_: IOException) {
	false
}

@CheckResult
fun ContentResolver.openSource(uri: Uri): Source = checkNotNull(openInputStream(uri)) {
	"Cannot open input stream from $uri"
}.source()
