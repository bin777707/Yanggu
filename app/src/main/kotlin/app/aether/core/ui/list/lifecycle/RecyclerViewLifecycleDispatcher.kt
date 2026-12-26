package app.aether.core.ui.list.lifecycle

import androidx.core.view.children
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.recyclerview.widget.RecyclerView.NO_POSITION

class RecyclerViewLifecycleDispatcher : RecyclerView.OnScrollListener() {

	override fun onScrolled(recyclerView: RecyclerView, dx: Int, dy: Int) {
		super.onScrolled(recyclerView, dx, dy)
		invalidate(recyclerView)
	}

	fun invalidate(recyclerView: RecyclerView) {
		val lm = recyclerView.layoutManager as? LinearLayoutManager ?: return
		val first = lm.findFirstVisibleItemPosition()
		val last = lm.findLastVisibleItemPosition()
		if (first == NO_POSITION || last == NO_POSITION) {
			return
		}
		// Always (re)dispatch to every attached child — never gate on the visible range
		// having changed. A recycled holder can re-enter the window on a same-range rebind,
		// and a missed setIsCurrent(true) left its lifecycle paused: the page load finished
		// but SubsamplingScaleImageView never decoded, so the item stayed on the loading
		// overlay forever. setIsCurrent is idempotent, so the per-frame cost is negligible.
		for (child in recyclerView.children) {
			val wh = recyclerView.getChildViewHolder(child) ?: continue
			(wh as? LifecycleAwareViewHolder)?.setIsCurrent(wh.absoluteAdapterPosition in first..last)
		}
	}
}
