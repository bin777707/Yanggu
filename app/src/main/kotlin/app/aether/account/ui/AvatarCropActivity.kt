package app.aether.account.ui

import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.os.Bundle
import android.view.View
import androidx.core.content.FileProvider
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import androidx.core.view.updateLayoutParams
import androidx.appcompat.R as appcompatR
import androidx.exifinterface.media.ExifInterface
import androidx.lifecycle.lifecycleScope
import com.google.android.material.snackbar.Snackbar
import dagger.hilt.android.AndroidEntryPoint
import app.aether.BuildConfig
import app.aether.R
import app.aether.core.ui.BaseActivity
import app.aether.core.util.ext.consumeAllSystemBarsInsets
import app.aether.core.util.ext.getThemeDimensionPixelSize
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.systemBarsInsets
import app.aether.databinding.ActivityAvatarCropBinding
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import kotlin.math.abs
import kotlin.math.roundToInt

@AndroidEntryPoint
class AvatarCropActivity : BaseActivity<ActivityAvatarCropBinding>() {

	private var saving = false

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		setContentView(ActivityAvatarCropBinding.inflate(layoutInflater))
		setDisplayHomeAsUp(isEnabled = true, showUpAsClose = false)
		supportActionBar?.title = getString(R.string.crop_avatar)

		viewBinding.cropView.visibility = View.INVISIBLE
		setEditingEnabled(false)
		viewBinding.buttonReset.setOnClickListener { viewBinding.cropView.resetCrop() }
		viewBinding.buttonApply.setOnClickListener(::applyCrop)
		viewBinding.buttonZoomOut.setOnClickListener { adjustZoom(-ZOOM_BUTTON_STEP) }
		viewBinding.buttonZoomIn.setOnClickListener { adjustZoom(ZOOM_BUTTON_STEP) }
		viewBinding.sliderZoom.addOnChangeListener { _, value, fromUser ->
			if (fromUser) viewBinding.cropView.setZoomFactor(value)
		}
		viewBinding.cropView.onZoomChanged = ::updateZoomControls
		updateZoomControls(viewBinding.cropView.zoomFactor)

		val source = intent.data ?: intent.clipData?.getItemAt(0)?.uri
		if (source == null) {
			finish()
			return
		}
		lifecycleScope.launch {
			try {
				val decoded = withContext(Dispatchers.IO) { decodeImage(source) }
				viewBinding.cropView.bitmap = decoded
				viewBinding.cropView.visibility = View.VISIBLE
				viewBinding.progressBar.visibility = View.GONE
				setEditingEnabled(true)
			} catch (e: CancellationException) {
				throw e
			} catch (e: Throwable) {
				viewBinding.progressBar.visibility = View.GONE
				if (viewBinding.cropView.bitmap != null) {
					// The image already made it on screen: the load succeeded, so the crop
					// UI must stay usable instead of being covered by an error toast.
					viewBinding.cropView.visibility = View.VISIBLE
					setEditingEnabled(true)
				} else {
					Snackbar.make(
						viewBinding.root,
						getString(R.string.avatar_crop_failed) + describeCause(e),
						Snackbar.LENGTH_LONG,
					).show()
				}
			}
		}
	}

	override fun onApplyWindowInsets(v: View, insets: WindowInsetsCompat): WindowInsetsCompat {
		val bars = insets.systemBarsInsets
		val actionBarHeight = getThemeDimensionPixelSize(appcompatR.attr.actionBarSize)
		viewBinding.toolbar.updateLayoutParams<android.widget.LinearLayout.LayoutParams> {
			height = actionBarHeight + bars.top
		}
		viewBinding.toolbar.updatePadding(left = bars.left, right = bars.right, top = bars.top)
		val horizontal = (16f * resources.displayMetrics.density).toInt()
		viewBinding.zoomControls.updatePadding(left = horizontal + bars.left, right = horizontal + bars.right)
		viewBinding.bottomControls.updatePadding(
			left = horizontal + bars.left,
			right = horizontal + bars.right,
			bottom = (12f * resources.displayMetrics.density).toInt() + bars.bottom,
		)
		return insets.consumeAllSystemBarsInsets()
	}

	private fun updateZoomControls(factor: Float) {
		val value = factor.coerceIn(viewBinding.sliderZoom.valueFrom, viewBinding.sliderZoom.valueTo)
		viewBinding.textViewZoomPercent.text = getString(R.string.avatar_crop_zoom_percent, (value * 100f).roundToInt())
		if (abs(viewBinding.sliderZoom.value - value) > 0.001f) {
			viewBinding.sliderZoom.value = value
		}
	}

	private fun adjustZoom(delta: Float) {
		val next = (viewBinding.cropView.zoomFactor + delta)
			.coerceIn(viewBinding.sliderZoom.valueFrom, viewBinding.sliderZoom.valueTo)
		viewBinding.cropView.setZoomFactor(next)
	}

	private fun setEditingEnabled(enabled: Boolean) {
		viewBinding.cropView.isEnabled = enabled
		viewBinding.zoomControls.isEnabled = enabled
		viewBinding.sliderZoom.isEnabled = enabled
		viewBinding.buttonZoomOut.isEnabled = enabled
		viewBinding.buttonZoomIn.isEnabled = enabled
		viewBinding.buttonReset.isEnabled = enabled
		viewBinding.buttonApply.isEnabled = enabled && !saving
	}

	private fun applyCrop(@Suppress("UNUSED_PARAMETER") view: View) {
		if (saving) return
		val selection = viewBinding.cropView.createCropSelection() ?: return
		saving = true
		setEditingEnabled(false)
		viewBinding.progressBar.visibility = View.VISIBLE
		lifecycleScope.launch {
			try {
				val output = withContext(Dispatchers.IO) {
					val cropped = selection.createBitmap()
					try {
						File(cacheDir, "avatar_crop_${System.currentTimeMillis()}.jpg").apply {
							parentFile?.mkdirs()
						}.also { file ->
							try {
								FileOutputStream(file).use { stream ->
										if (!cropped.compress(Bitmap.CompressFormat.JPEG, 92, stream)) {
										throw IOException("Could not save cropped avatar")
										}
									}
								} catch (e: Exception) {
								file.delete()
								throw e
							}
						}
					} finally {
						if (!cropped.isRecycled) cropped.recycle()
					}
				}
				val outputUri = FileProvider.getUriForFile(
					this@AvatarCropActivity,
					"${BuildConfig.APPLICATION_ID}.files",
					output,
				)
				val result = Intent()
					.setDataAndType(outputUri, "image/jpeg")
					.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
					.putExtra(EXTRA_TEMPORARY_FILE, output.absolutePath)
					.also { it.clipData = ClipData.newRawUri("avatar-crop", outputUri) }
				setResult(RESULT_OK, result)
				finish()
			} catch (e: CancellationException) {
				throw e
			} catch (primaryError: Throwable) {
				// The temp-file + FileProvider handoff failed on this device. Rescue the
				// flow by passing the cropped JPEG bytes in-process instead: the avatar
				// can then be saved without any file, provider or URI-grant step.
				primaryError.printStackTraceDebug()
				try {
					val jpeg = withContext(Dispatchers.IO) {
						val retried = selection.createBitmap()
						try {
							ByteArrayOutputStream().use { buffer ->
								if (!retried.compress(Bitmap.CompressFormat.JPEG, 92, buffer)) {
									throw IOException("Could not compress cropped avatar")
								}
								buffer.toByteArray()
							}
						} finally {
							if (!retried.isRecycled) retried.recycle()
						}
					}
					setResult(RESULT_OK, Intent().putExtra(EXTRA_CROP_JPEG, jpeg))
					finish()
				} catch (fallbackError: Throwable) {
					saving = false
					viewBinding.progressBar.visibility = View.GONE
					setEditingEnabled(true)
					Snackbar.make(
						viewBinding.root,
						getString(R.string.avatar_crop_failed) + describeCause(fallbackError),
						Snackbar.LENGTH_LONG,
					).show()
				}
			}
		}
	}

	/** Appends the underlying failure so a stuck flow can be diagnosed from a screenshot. */
	private fun describeCause(error: Throwable): String =
		" (${error.message ?: error.javaClass.simpleName})"

	private fun decodeImage(uri: Uri): Bitmap {
		val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
		val boundsStream = contentResolver.openInputStream(uri) ?: throw IOException("Cannot open selected image")
		boundsStream.use { BitmapFactory.decodeStream(it, null, bounds) }
		if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Unsupported image")

		var sampleSize = 1
		while (maxOf(bounds.outWidth, bounds.outHeight) / sampleSize > MAX_DECODED_EDGE) {
			sampleSize *= 2
		}
		val decoded = contentResolver.openInputStream(uri)?.use { stream ->
			BitmapFactory.decodeStream(
				stream,
				null,
				BitmapFactory.Options().apply {
					inSampleSize = sampleSize
					inPreferredConfig = Bitmap.Config.ARGB_8888
				},
			)
		} ?: throw IOException("Cannot decode selected image")

		val orientation = runCatching {
			contentResolver.openInputStream(uri)?.use { stream ->
				ExifInterface(stream).let { exif -> exif.getRotationDegrees() to exif.isFlipped }
			}
		}.getOrNull() ?: (0 to false)
		val (rotation, flip) = orientation
		if (rotation == 0 && !flip) return decoded

		val matrix = Matrix().apply {
			setRotate(rotation.toFloat())
			if (flip) postScale(-1f, 1f)
		}
		return try {
			Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true).also {
				if (it !== decoded) decoded.recycle()
			}
		} catch (e: Exception) {
			if (!decoded.isRecycled) decoded.recycle()
			throw e
		}
	}

	companion object {
		const val EXTRA_TEMPORARY_FILE = "app.aether.account.extra.TEMPORARY_CROP_FILE"

		/** Fallback handoff: the cropped JPEG itself, used when the file/URI path fails. */
		const val EXTRA_CROP_JPEG = "app.aether.account.extra.CROP_JPEG"
		private const val MAX_DECODED_EDGE = 2048
		private const val ZOOM_BUTTON_STEP = 0.25f
	}
}
