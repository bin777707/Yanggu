package app.aether.reader.domain

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Point
import android.graphics.Rect
import androidx.annotation.ColorInt
import androidx.core.graphics.alpha
import androidx.core.graphics.blue
import androidx.core.graphics.green
import androidx.core.graphics.red
import com.davemorrissey.labs.subscaleview.ImageSource
import com.davemorrissey.labs.subscaleview.decoder.SkiaPooledImageRegionDecoder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import app.aether.core.util.SynchronizedSieveCache
import kotlin.math.abs
import kotlin.math.max

/** Detects large white margins on a sampled bitmap. Ambiguous images are never cropped. */
class EdgeDetector(private val context: Context) {

	private val mutex = Mutex()
	private val cache = SynchronizedSieveCache<ImageSource, Rect>(CACHE_SIZE)

	suspend fun getBounds(imageSource: ImageSource): Rect? {
		cache[imageSource]?.let { return if (it.isEmpty) null else Rect(it) }
		return mutex.withLock {
			withContext(Dispatchers.IO) {
				val decoder = SkiaPooledImageRegionDecoder(Bitmap.Config.RGB_565)
				try {
					val size = runInterruptible { decoder.init(context, imageSource) }
					val sampleSize = calculateSampleSize(size)
					val bitmap = runInterruptible {
						decoder.decodeRegion(Rect(0, 0, size.x, size.y), sampleSize)
					}
					try {
						findContentBounds(bitmap, size, sampleSize)
					} finally {
						bitmap.recycle()
					}
				} finally {
					decoder.recycle()
				}
			}.also { bounds -> cache.put(imageSource, bounds ?: EMPTY_RECT) }
		}
	}

	/**
	 * Scan at most a 1536px longest edge (instead of materializing a near-full-resolution
	 * bitmap). The returned Rect is in original image coordinates. A margin is only trimmed
	 * when at least 60% of both dimensions remain, which protects long panels/content strips.
	 */
	private fun findContentBounds(bitmap: Bitmap, sourceSize: Point, sampleSize: Int): Rect? {
		val width = bitmap.width
		val height = bitmap.height
		if (width < 3 || height < 3) return null

		val row = IntArray(width)
		val nonWhiteByColumn = IntArray(width)
		val hasContentByRow = BooleanArray(height)
		val rowThreshold = max(1, width / CONTENT_PIXEL_DIVISOR)
		val columnThreshold = max(1, height / CONTENT_PIXEL_DIVISOR)
		for (y in 0 until height) {
			bitmap.getPixels(row, 0, width, 0, y, width, 1)
			var nonWhite = 0
			for (x in 0 until width) {
				if (row[x].isNotWhite()) {
					nonWhite++
					nonWhiteByColumn[x]++
				}
			}
			hasContentByRow[y] = nonWhite > rowThreshold
		}

		var top = 0
		while (top < height && !hasContentByRow[top]) top++
		var bottom = height - 1
		while (bottom >= top && !hasContentByRow[bottom]) bottom--
		var left = 0
		while (left < width && nonWhiteByColumn[left] <= columnThreshold) left++
		var right = width - 1
		while (right >= left && nonWhiteByColumn[right] <= columnThreshold) right--
		if (left >= right || top >= bottom) return null

		// No change means the detector found no crop. Return null rather than a zero/invalid rect.
		if (left == 0 && top == 0 && right == width - 1 && bottom == height - 1) return null

		// Leave a small edge cushion so antialiased line art is never clipped.
		val padding = max(1, CROP_PADDING / sampleSize)
		left = (left - padding).coerceAtLeast(0)
		top = (top - padding).coerceAtLeast(0)
		right = (right + padding + 1).coerceAtMost(width)
		bottom = (bottom + padding + 1).coerceAtMost(height)

		val bounds = Rect(
			(left * sampleSize).coerceAtMost(sourceSize.x),
			(top * sampleSize).coerceAtMost(sourceSize.y),
			(right * sampleSize).coerceAtMost(sourceSize.x),
			(bottom * sampleSize).coerceAtMost(sourceSize.y),
		)
		if (bounds.width() < sourceSize.x * MIN_RETAINED_RATIO ||
			bounds.height() < sourceSize.y * MIN_RETAINED_RATIO
		) return null
		return bounds.takeUnless { it.isEmpty }
	}

	private fun calculateSampleSize(size: Point): Int {
		val longest = max(size.x, size.y)
		var sample = 1
		while (longest / sample > MAX_DETECTION_DIMENSION) sample *= 2
		return sample
	}

	companion object {
		private const val CACHE_SIZE = 24
		private const val MAX_DETECTION_DIMENSION = 1536
		private const val CONTENT_PIXEL_DIVISOR = 1000
		private const val CROP_PADDING = 8
		private const val MIN_RETAINED_RATIO = 0.60f
		private const val COLOR_TOLERANCE = 16
		private val EMPTY_RECT = Rect(0, 0, 0, 0)

		fun isColorTheSame(@ColorInt a: Int, @ColorInt b: Int, tolerance: Int): Boolean =
			abs(a.red - b.red) <= tolerance &&
				abs(a.green - b.green) <= tolerance &&
				abs(a.blue - b.blue) <= tolerance &&
				abs(a.alpha - b.alpha) <= tolerance

		private fun Int.isNotWhite() = !isColorTheSame(this, Color.WHITE, COLOR_TOLERANCE)
	}
}
