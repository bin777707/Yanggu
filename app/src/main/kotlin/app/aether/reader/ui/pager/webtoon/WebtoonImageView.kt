package app.aether.reader.ui.pager.webtoon

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PointF
import android.util.AttributeSet
import androidx.core.view.ancestors
import androidx.recyclerview.widget.RecyclerView
import com.davemorrissey.labs.subscaleview.ImageSource
import com.davemorrissey.labs.subscaleview.ImageViewState
import com.davemorrissey.labs.subscaleview.SubsamplingScaleImageView
import app.aether.core.util.ext.resolveDp

class WebtoonImageView @JvmOverloads constructor(
	context: Context,
	attr: AttributeSet? = null,
) : SubsamplingScaleImageView(context, attr) {

	private val ct = PointF()

	private var scrollPos = 0
	private var debugPaint: Paint? = null

	/**
	 * When false while [isReady] is false, the RecyclerView holds its swipe instead of
	 * scrolling: an image source has been handed to this view and is still decoding, so
	 * [getScrollRange] is 0 — passing the swipe through would cross into the next page
	 * before a tall page was read (the full-image setImage resets readiness mid-read).
	 * The holder releases the flag when nothing has been handed yet (loading) or the page
	 * failed, so those pages can still be swiped past.
	 */
	var isScrollHoldReleased = false

	/** Incremented on every new image so holders can re-align scroll after setImage. */
	var imageGeneration = 0
		private set

	override fun setImage(
		imageSource: ImageSource,
		previewSource: ImageSource?,
		state: ImageViewState?,
	) {
		imageGeneration++
		super.setImage(imageSource, previewSource, state)
	}

	override fun onDraw(canvas: Canvas) {
		super.onDraw(canvas)
		if (isDebugDrawingEnabled) {
			drawDebug(canvas)
		}
	}

	fun scrollBy(delta: Int) {
		val maxScroll = getScrollRange()
		if (maxScroll == 0) {
			return
		}
		val newScroll = scrollPos + delta
		scrollToInternal(newScroll.coerceIn(0, maxScroll))
	}

	fun scrollTo(y: Int) {
		val maxScroll = getScrollRange()
		if (maxScroll == 0) {
			scrollToInternal(0)
			return
		}
		scrollToInternal(y.coerceIn(0, maxScroll))
	}

	fun getScroll() = scrollPos

	/** Source dimensions after orientation correction (EXIF). */
	private val srcW: Int
		get() = getSourceWidth()
	private val srcH: Int
		get() = getSourceHeight()

	fun getScrollRange(): Int {
		if (!isReady) {
			return 0
		}
		val sw = srcW
		if (sw <= 0) {
			return 0
		}
		// Use rotation-corrected dimensions; otherwise EXIF-rotated pages get a wrong
		// scroll range and jump between oversized/undersized rendering.
		val totalHeight = (srcH.toLong() * width / sw).toInt()
		return (totalHeight - height).coerceAtLeast(0)
	}

	override fun recycle() {
		scrollPos = 0
		super.recycle()
	}

	override fun getSuggestedMinimumHeight(): Int {
		var desiredHeight = super.getSuggestedMinimumHeight()
		if (sHeight == 0) {
			val parentHeight = parentHeight()
			if (desiredHeight < parentHeight) {
				desiredHeight = parentHeight
			}
		}
		return desiredHeight
	}

	override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
		val widthSpecMode = MeasureSpec.getMode(widthMeasureSpec)
		val heightSpecMode = MeasureSpec.getMode(heightMeasureSpec)
		val parentWidth = MeasureSpec.getSize(widthMeasureSpec)
		val parentHeight = MeasureSpec.getSize(heightMeasureSpec)
		val resizeWidth = widthSpecMode != MeasureSpec.EXACTLY
		val resizeHeight = heightSpecMode != MeasureSpec.EXACTLY
		var desiredWidth = parentWidth
		var desiredHeight = parentHeight
		val sw = srcW
		val sh = srcH
		if (sw > 0 && sh > 0) {
			if (resizeWidth && resizeHeight) {
				desiredWidth = sw
				desiredHeight = sh
			} else if (resizeHeight) {
				// Page width is fixed by the parent; height follows the (rotated) aspect ratio.
				desiredHeight = (sh.toLong() * desiredWidth / sw).toInt()
			} else if (resizeWidth) {
				desiredWidth = (sw.toLong() * desiredHeight / sh).toInt()
			}
		}
		desiredWidth = desiredWidth.coerceAtLeast(suggestedMinimumWidth)
		desiredHeight = desiredHeight.coerceAtLeast(suggestedMinimumHeight)
		// Long pages are exactly one viewport tall and scroll internally (range =
		// aspect − viewport). A page shorter than the viewport is sized to its
		// content instead: box-sizing it to the viewport centred the image and
		// showed the page's blank bands inside its own box — up to a screen of
		// black between two short pages. Content-sized short pages stack
		// continuously like a single strip, matching how webtoon sources are read.
		// Before the image decodes (no source dims yet) the item keeps the viewport
		// box as its placeholder.
		val viewportHeight = if (parentHeight > 0) parentHeight else parentHeight()
		val aspectHeight = if (sw > 0 && sh > 0 && desiredWidth > 0) {
			(sh.toLong() * desiredWidth / sw).toInt()
		} else {
			0
		}
		desiredHeight = if (aspectHeight in 1 until viewportHeight) {
			aspectHeight
		} else if (viewportHeight > 0) {
			viewportHeight
		} else {
			desiredHeight
		}
		setMeasuredDimension(desiredWidth, desiredHeight)
	}

	override fun onDownSamplingChanged() {
		super.onDownSamplingChanged()
		// Down-sampling only rebuilds tiles. Do NOT touch scale/minimumScaleType/requestLayout
		// here: minimumScaleType's setter calls fitToBounds(true), which re-centers the image
		// and resets the reader's scroll position; requestLayout() from a draw callback makes
		// every visible holder re-measure and competes with the RecyclerView layout pass.
	}

	override fun onReady() {
		super.onReady()
		alignFitWidthScale()
		// The item was measured as a full-screen placeholder while the image was
		// decoding; a page shorter than the viewport must now shrink to its
		// content height. Deferred through post: onReady can fire synchronously
		// out of setImage during the adapter's bind, i.e. inside a layout pass.
		val content = contentHeight()
		if (content in 1 until parentHeight() && content != height) {
			post { requestLayout() }
		}
	}

	/** Fit-width height of the decoded source (0 while nothing is loaded). */
	private fun contentHeight(): Int {
		val sw = srcW
		val sh = srcH
		if (sw <= 0 || sh <= 0 || width <= 0) {
			return 0
		}
		return (sh.toLong() * width / sw).toInt()
	}

	private fun scrollToInternal(pos: Int) {
		val sw = srcW
		if (sw <= 0) {
			return
		}
		val target = width / sw.toFloat()
		minScale = target
		maxScale = target
		scrollPos = pos
		ct.set(sw / 2f, (height / 2f + pos.toFloat()) / target)
		setScaleAndCenter(target, ct)
	}

	/** Fit the page to view width without re-triggering fitToBounds on every ready event. */
	private fun alignFitWidthScale() {
		val sw = srcW
		if (sw <= 0 || width <= 0) {
			return
		}
		val target = width / sw.toFloat()
		// minimumScaleType's setter centers once when transitioning to CUSTOM; only assign
		// when it actually changes so repeated onReady events don't reset the scroll position.
		if (minimumScaleType != SCALE_TYPE_CUSTOM) {
			minimumScaleType = SCALE_TYPE_CUSTOM
		}
		if (minScale != target) {
			minScale = target
		}
		if (maxScale != target) {
			maxScale = target
		}
	}

	private fun parentHeight(): Int {
		return ancestors.firstNotNullOfOrNull { it as? RecyclerView }?.height ?: 0
	}

	private fun drawDebug(canvas: Canvas) {
		val paint = debugPaint ?: Paint(Paint.ANTI_ALIAS_FLAG).apply {
			color = android.graphics.Color.RED
			strokeWidth = context.resources.resolveDp(2f)
			textAlign = Paint.Align.LEFT
			textSize = context.resources.resolveDp(14f)
			debugPaint = this
		}
		paint.style = Paint.Style.STROKE
		canvas.drawRect(1f, 1f, width.toFloat() - 1f, height.toFloat() - 1f, paint)
		paint.style = Paint.Style.FILL
		canvas.drawText("${getScroll()} / ${getScrollRange()}", 100f, 100f, paint)
	}
}
