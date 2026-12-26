package app.aether.reader.ui.pager.webtoon

import android.content.Context
import android.util.AttributeSet
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlin.math.sign

@Suppress("unused")
class WebtoonLayoutManager : LinearLayoutManager {

	private var scrollDirection: Int = 0
	private var extraPagesAhead: Int = EXTRA_LAYOUT_PAGES_AHEAD
	private var extraPagesBehind: Int = EXTRA_LAYOUT_PAGES_BEHIND

	constructor(context: Context) : super(context)
	constructor(
		context: Context,
		orientation: Int,
		reverseLayout: Boolean,
	) : super(context, orientation, reverseLayout)

	constructor(
		context: Context,
		attrs: AttributeSet?,
		defStyleAttr: Int,
		defStyleRes: Int,
	) : super(context, attrs, defStyleAttr, defStyleRes)

	override fun scrollVerticallyBy(dy: Int, recycler: RecyclerView.Recycler?, state: RecyclerView.State): Int {
		scrollDirection = dy.sign
		return super.scrollVerticallyBy(dy, recycler, state)
	}

	/** Sets how many screens of pages stay bound on each side of the viewport. */
	fun setExtraLayoutPages(ahead: Int, behind: Int) {
		extraPagesAhead = ahead.coerceAtLeast(0)
		extraPagesBehind = behind.coerceAtLeast(0)
	}

	override fun calculateExtraLayoutSpace(state: RecyclerView.State, extraLayoutSpace: IntArray) {
		if (state.hasTargetScrollPosition()) {
			super.calculateExtraLayoutSpace(state, extraLayoutSpace)
			return
		}
		val pageSize = height.coerceAtLeast(0)
		val ahead = pageSize * extraPagesAhead
		val behind = pageSize * extraPagesBehind
		// Keep two screens of pages ready in the direction of travel, plus one screen
		// behind. The extra bound holders can finish loading before entering the viewport,
		// which avoids rapid loading/processing swaps while scrolling through long chapters.
		if (scrollDirection < 0) {
			extraLayoutSpace[0] = ahead
			extraLayoutSpace[1] = behind
		} else {
			extraLayoutSpace[0] = behind
			extraLayoutSpace[1] = ahead
		}
	}

	private companion object {
		const val EXTRA_LAYOUT_PAGES_AHEAD = 2
		const val EXTRA_LAYOUT_PAGES_BEHIND = 1
	}
}