package app.aether.download.domain

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.core.graphics.scale
import app.aether.core.image.BitmapDecoderCompat
import app.aether.core.prefs.DownloadQuality
import kotlinx.coroutines.CancellationException
import java.io.File
import java.io.IOException
import kotlin.math.roundToInt

/**
 * Local compression of freshly downloaded pages for the "download quality" setting.
 *
 * - Pages are limited by WIDTH, not by the longest side, so a long webtoon strip keeps
 *   readable text instead of being shrunk until the lettering is too small.
 * - Decoding is sampled (power of two) so a full-resolution bitmap is not kept in memory
 *   when a smaller one is enough.
 * - Every bitmap is recycled as soon as it is no longer needed.
 * - The original file is replaced only when the compressed copy exists and is smaller.
 *   Any other failure keeps the original page untouched.
 */
object PageCompressor {

    private val SUPPORTED_SUBTYPES = setOf("jpeg", "jpg", "png", "webp", "avif")

    /**
     * Returns the file to store: the compressed copy, or [file] itself when compression is off,
     * the format is not handled (e.g. animated GIF), or the result is not smaller.
     * [createTemp] receives the extension ("jpg" or "png") and returns a new file in the
     * destination folder.
     */
    fun compress(file: File, quality: DownloadQuality, createTemp: (String) -> File): File {
        if (!quality.isEnabled) {
            return file
        }
        val subtype = BitmapDecoderCompat.probeMimeType(file)?.subtype?.lowercase()
        if (subtype == null || subtype !in SUPPORTED_SUBTYPES) {
            return file
        }
        val isPng = subtype == "png"
        var output: File? = null
        try {
            val source = decode(file, subtype, quality.maxWidth) ?: return file
            val scaled = scaleToWidth(source, quality.maxWidth)
            try {
                val format = if (isPng) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG
                val tmp = createTemp(if (isPng) "png" else "jpg")
                output = tmp
                tmp.outputStream().use { stream ->
                    if (!scaled.compress(format, if (isPng) 100 else quality.jpegQuality, stream)) {
                        throw IOException("Cannot compress ${file.name}")
                    }
                }
                if (tmp.length() >= file.length() || !file.delete()) {
                    tmp.delete()
                    return file
                }
                return tmp
            } finally {
                if (scaled !== source) {
                    scaled.recycle()
                }
                source.recycle()
            }
        } catch (e: CancellationException) {
            output?.delete()
            throw e
        } catch (e: Exception) {
            output?.delete()
            return file
        }
    }

    /** Decodes [file], sampled so the width stays at or above [maxWidth] when possible. */
    private fun decode(file: File, subtype: String, maxWidth: Int): Bitmap? {
        if (subtype == "avif") {
            // AVIF cannot be sampled by BitmapFactory; decode once and re-encode.
            return BitmapDecoderCompat.decode(file)
        }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, bounds)
        val srcWidth = bounds.outWidth
        if (srcWidth <= 0 || bounds.outHeight <= 0) {
            return null
        }
        var sample = 1
        while (srcWidth / (sample * 2) >= maxWidth) {
            sample *= 2
        }
        return BitmapFactory.decodeFile(file.absolutePath, BitmapFactory.Options().apply { inSampleSize = sample })
    }

    /** Scales [source] down to [maxWidth] keeping the aspect ratio. Returns [source] when already small enough. */
    private fun scaleToWidth(source: Bitmap, maxWidth: Int): Bitmap {
        if (source.width <= maxWidth) {
            return source
        }
        val ratio = maxWidth.toFloat() / source.width
        val height = (source.height * ratio).roundToInt().coerceAtLeast(1)
        return source.scale(maxWidth, height, filter = true)
    }
}
