package app.aether.account.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.View
import app.aether.R
import app.aether.core.util.ext.getThemeColor
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * A centered square avatar cropper. The image can be dragged and pinched; the activity's zoom
 * controls use [setZoomFactor]. Keep the XML constructors: this view is inflated from a layout.
 */
class AvatarCropView @JvmOverloads constructor(
	context: Context,
	attrs: AttributeSet? = null,
	defStyleAttr: Int = 0,
) : View(context, attrs, defStyleAttr) {

	private val density = resources.displayMetrics.density
	private val frame = RectF()
	private val imageBounds = RectF()
	private val imagePaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
		isDither = true
	}
	private val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x99000000.toInt() }
	private val framePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		style = Paint.Style.STROKE
		strokeWidth = 1.5f * density
		color = 0xBFFFFFFF.toInt()
	}
	private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		style = Paint.Style.STROKE
		strokeWidth = 1f * density
		color = 0xA6FFFFFF.toInt()
	}
	private val cornerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		style = Paint.Style.STROKE
		strokeWidth = 4f * density
		strokeCap = Paint.Cap.SQUARE
		color = Color.WHITE
	}
	private val backgroundPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		color = context.getThemeColor(com.google.android.material.R.attr.colorSurfaceContainerHigh, Color.BLACK)
	}

	var bitmap: Bitmap? = null
		set(value) {
			field = value
			zoomFactor = DEFAULT_ZOOM
			offsetX = 0f
			offsetY = 0f
			clampOffsets()
			invalidate()
			notifyZoomChanged()
		}

	var onZoomChanged: ((Float) -> Unit)? = null

	var zoomFactor: Float = DEFAULT_ZOOM
		private set

	private var offsetX = 0f
	private var offsetY = 0f
	private var activePointerId = MotionEvent.INVALID_POINTER_ID
	private var lastX = 0f
	private var lastY = 0f
	private var previousSpan = 0f

	init {
		isFocusable = true
		contentDescription = context.getString(R.string.avatar_crop_image_description)
	}

	override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
		super.onSizeChanged(w, h, oldw, oldh)
		updateFrame()
		clampOffsets()
	}

	override fun onDraw(canvas: Canvas) {
		super.onDraw(canvas)
		canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), backgroundPaint)
		val source = bitmap?.takeUnless { it.isRecycled } ?: return
		updateImageBounds(source)
		canvas.drawBitmap(source, null, imageBounds, imagePaint)
		drawOutsideScrim(canvas)
		drawCropGuides(canvas)
	}

	private fun drawOutsideScrim(canvas: Canvas) {
		// Draw four bands rather than an even-odd path with a hole. Some hardware canvas
		// implementations incorrectly fill the inner contour too, darkening the selected image.
		if (frame.top > 0f) canvas.drawRect(0f, 0f, width.toFloat(), frame.top, scrimPaint)
		if (frame.bottom < height) canvas.drawRect(0f, frame.bottom, width.toFloat(), height.toFloat(), scrimPaint)
		if (frame.left > 0f) canvas.drawRect(0f, frame.top, frame.left, frame.bottom, scrimPaint)
		if (frame.right < width) canvas.drawRect(frame.right, frame.top, width.toFloat(), frame.bottom, scrimPaint)
	}

	private fun drawCropGuides(canvas: Canvas) {
		val thirdX = frame.width() / 3f
		val thirdY = frame.height() / 3f
		for (part in 1..2) {
			canvas.drawLine(frame.left + thirdX * part, frame.top, frame.left + thirdX * part, frame.bottom, gridPaint)
			canvas.drawLine(frame.left, frame.top + thirdY * part, frame.right, frame.top + thirdY * part, gridPaint)
		}
		canvas.drawRect(frame, framePaint)

		val cornerLength = 24f * density
		val halfStroke = cornerPaint.strokeWidth / 2f
		val left = frame.left - halfStroke
		val top = frame.top - halfStroke
		val right = frame.right + halfStroke
		val bottom = frame.bottom + halfStroke
		canvas.drawLine(left, top + cornerLength, left, top, cornerPaint)
		canvas.drawLine(left, top, left + cornerLength, top, cornerPaint)
		canvas.drawLine(right - cornerLength, top, right, top, cornerPaint)
		canvas.drawLine(right, top, right, top + cornerLength, cornerPaint)
		canvas.drawLine(left, bottom - cornerLength, left, bottom, cornerPaint)
		canvas.drawLine(left, bottom, left + cornerLength, bottom, cornerPaint)
		canvas.drawLine(right - cornerLength, bottom, right, bottom, cornerPaint)
		canvas.drawLine(right, bottom - cornerLength, right, bottom, cornerPaint)
	}

	override fun onTouchEvent(event: MotionEvent): Boolean {
		if (!isEnabled || bitmap == null) return false
		when (event.actionMasked) {
			MotionEvent.ACTION_DOWN -> {
				parent?.requestDisallowInterceptTouchEvent(true)
				activePointerId = event.getPointerId(0)
				lastX = event.x
				lastY = event.y
				previousSpan = 0f
				return true
			}

			MotionEvent.ACTION_POINTER_DOWN -> {
				previousSpan = span(event)
				return true
			}

			MotionEvent.ACTION_MOVE -> {
				if (event.pointerCount >= 2) {
					val currentSpan = span(event)
					if (previousSpan > 0f && currentSpan > 0f) {
						val focusX = focusX(event)
						val focusY = focusY(event)
						setZoomAt(zoomFactor * currentSpan / previousSpan, focusX, focusY)
					}
					previousSpan = currentSpan
				} else {
					val pointerIndex = event.findPointerIndex(activePointerId)
					if (pointerIndex >= 0) {
						val x = event.getX(pointerIndex)
					val y = event.getY(pointerIndex)
					offsetX += x - lastX
					offsetY += y - lastY
						lastX = x
						lastY = y
						clampOffsets()
						invalidate()
					}
				}
				return true
			}

			MotionEvent.ACTION_POINTER_UP -> {
				val remainingIndex = if (event.actionIndex == 0) 1 else 0
				if (remainingIndex < event.pointerCount) {
					activePointerId = event.getPointerId(remainingIndex)
					lastX = event.getX(remainingIndex)
					lastY = event.getY(remainingIndex)
				}
				previousSpan = 0f
				return true
			}

			MotionEvent.ACTION_UP -> {
				parent?.requestDisallowInterceptTouchEvent(false)
				activePointerId = MotionEvent.INVALID_POINTER_ID
				previousSpan = 0f
				performClick()
				return true
			}

			MotionEvent.ACTION_CANCEL -> {
				parent?.requestDisallowInterceptTouchEvent(false)
				activePointerId = MotionEvent.INVALID_POINTER_ID
				previousSpan = 0f
				return true
			}
		}
		return true
	}

	override fun performClick(): Boolean {
		super.performClick()
		return true
	}

	/** Set the relative zoom (1 is the smallest crop that fills the square frame). */
	fun setZoomFactor(value: Float) {
		setZoomAt(value, width / 2f, height / 2f)
	}

	fun resetCrop() {
		zoomFactor = DEFAULT_ZOOM
		offsetX = 0f
		offsetY = 0f
		clampOffsets()
		invalidate()
		notifyZoomChanged()
	}

	/** Captures immutable crop coordinates so bitmap work can safely run off the UI thread. */
	internal fun createCropSelection(outputSize: Int = OUTPUT_SIZE): AvatarCropSelection? {
		val source = bitmap?.takeUnless { it.isRecycled } ?: return null
		updateFrame()
		val scale = imageScale(source)
		if (scale <= 0f || frame.isEmpty) return null
		updateImageBounds(source)

		val sourceSide = floor(frame.width() / scale).toInt()
			.coerceAtMost(min(source.width, source.height))
			.coerceAtLeast(1)
		val sourceCenterX = (frame.centerX() - imageBounds.left) / scale
		val sourceCenterY = (frame.centerY() - imageBounds.top) / scale
		val left = (sourceCenterX - sourceSide / 2f).roundToInt().coerceIn(0, source.width - sourceSide)
		val top = (sourceCenterY - sourceSide / 2f).roundToInt().coerceIn(0, source.height - sourceSide)
		return AvatarCropSelection(source, left, top, sourceSide, outputSize)
	}

	private fun setZoomAt(value: Float, focusX: Float, focusY: Float) {
		val next = value.takeIf { it.isFinite() }?.coerceIn(MIN_ZOOM, MAX_ZOOM) ?: zoomFactor
		if (next == zoomFactor) return
		val ratio = next / zoomFactor
		offsetX = (focusX - width / 2f) * (1f - ratio) + offsetX * ratio
		offsetY = (focusY - height / 2f) * (1f - ratio) + offsetY * ratio
		zoomFactor = next
		clampOffsets()
		invalidate()
		notifyZoomChanged()
	}

	private fun notifyZoomChanged() {
		onZoomChanged?.invoke(zoomFactor)
	}

	private fun updateFrame() {
		if (width <= 0 || height <= 0) {
			frame.setEmpty()
			return
		}
		// Keep a clear border around the image instead of stretching the crop frame edge-to-edge.
		val side = min(width * FRAME_WIDTH_FRACTION, height * FRAME_HEIGHT_FRACTION).coerceAtLeast(0f)
		val left = (width - side) / 2f
		val top = (height - side) / 2f
		frame.set(left, top, left + side, top + side)
	}

	private fun imageScale(source: Bitmap): Float {
		if (frame.isEmpty || source.width <= 0 || source.height <= 0) return 0f
		val fillScale = max(frame.width() / source.width, frame.height() / source.height)
		return fillScale * zoomFactor
	}

	private fun updateImageBounds(source: Bitmap) {
		val scale = imageScale(source)
		val centerX = width / 2f + offsetX
		val centerY = height / 2f + offsetY
		val halfWidth = source.width * scale / 2f
		val halfHeight = source.height * scale / 2f
		imageBounds.set(centerX - halfWidth, centerY - halfHeight, centerX + halfWidth, centerY + halfHeight)
	}

	private fun clampOffsets() {
		val source = bitmap?.takeUnless { it.isRecycled } ?: return
		if (width <= 0 || height <= 0) return
		updateFrame()
		val scale = imageScale(source)
		if (scale <= 0f) return
		val imageWidth = source.width * scale
		val imageHeight = source.height * scale
		val centerX = width / 2f
		val centerY = height / 2f
		val minX = frame.right - imageWidth / 2f - centerX
		val maxX = frame.left + imageWidth / 2f - centerX
		val minY = frame.bottom - imageHeight / 2f - centerY
		val maxY = frame.top + imageHeight / 2f - centerY
		offsetX = if (minX <= maxX) offsetX.coerceIn(minX, maxX) else 0f
		offsetY = if (minY <= maxY) offsetY.coerceIn(minY, maxY) else 0f
	}

	private fun span(event: MotionEvent): Float = if (event.pointerCount < 2) 0f else {
		hypot(event.getX(0) - event.getX(1), event.getY(0) - event.getY(1))
	}

	private fun focusX(event: MotionEvent): Float = (event.getX(0) + event.getX(1)) / 2f

	private fun focusY(event: MotionEvent): Float = (event.getY(0) + event.getY(1)) / 2f

	companion object {
		private const val MIN_ZOOM = 1f
		private const val DEFAULT_ZOOM = 1.05f
		private const val MAX_ZOOM = 5f
		private const val OUTPUT_SIZE = 512
		private const val FRAME_WIDTH_FRACTION = 0.74f
		private const val FRAME_HEIGHT_FRACTION = 0.72f
	}
}

internal data class AvatarCropSelection(
	val source: Bitmap,
	val left: Int,
	val top: Int,
	val side: Int,
	val outputSize: Int,
) {
	fun createBitmap(): Bitmap {
		val square = Bitmap.createBitmap(source, left, top, side, side)
		val output = if (square.width == outputSize && square.height == outputSize) {
			if (square === source) {
				source.copy(Bitmap.Config.ARGB_8888, false)
					?: throw IllegalStateException("Could not copy cropped avatar")
			} else {
				square
			}
		} else {
			Bitmap.createScaledBitmap(square, outputSize, outputSize, true).also {
				if (it !== square && square !== source) square.recycle()
			}
		}
		return output
	}
}
