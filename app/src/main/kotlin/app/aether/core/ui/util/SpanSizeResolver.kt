package app.aether.core.ui.util

import android.view.View
import androidx.annotation.Px
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import app.aether.parsers.util.toIntUp
import kotlin.math.abs

class SpanSizeResolver(
	private val recyclerView: RecyclerView,
	@Px private val minItemWidth: Int,
) : View.OnLayoutChangeListener {

	private var requestedColumns = 0
	private var scaleFactor = 1f

	/** 0 selects a responsive count based on [minItemWidth]; positive values pin columns. */
	fun setColumnCount(count: Int) {
		val normalized = count.coerceIn(0, 8)
		if (requestedColumns != normalized) {
			requestedColumns = normalized
			invalidate()
		}
	}

	/** Scales the effective minimum item width (0.5–2.0) so the responsive count follows the grid-size slider. */
	fun setScaleFactor(factor: Float) {
		val normalized = factor.coerceAtLeast(0.5f).coerceAtMost(2f)
		if (scaleFactor != normalized) {
			scaleFactor = normalized
			invalidate()
		}
	}

	fun attach() {
		recyclerView.addOnLayoutChangeListener(this)
	}

	fun detach() {
		recyclerView.removeOnLayoutChangeListener(this)
	}

	override fun onLayoutChange(
		v: View?,
		left: Int,
		top: Int,
		right: Int,
		bottom: Int,
		oldLeft: Int,
		oldTop: Int,
		oldRight: Int,
		oldBottom: Int,
	) {
		invalidateInternal(abs(right - left))
	}

	fun invalidate() {
		invalidateInternal(recyclerView.width)
	}

	private fun invalidateInternal(width: Int) {
		if (width <= 0) {
			return
		}
		val lm = recyclerView.layoutManager as? GridLayoutManager ?: return
		// An explicitly pinned per-row count wins over the responsive/scaled calculation.
		val estimatedCount = requestedColumns.takeIf { it > 0 }
			?: (width / (minItemWidth * scaleFactor).toFloat()).toIntUp()
		val bounded = estimatedCount.coerceAtLeast(1)
		if (lm.spanCount != bounded) {
			lm.spanCount = bounded
			lm.spanSizeLookup?.run {
				invalidateSpanGroupIndexCache()
				invalidateSpanIndexCache()
			}
		}
	}
}
