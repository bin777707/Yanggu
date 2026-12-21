package app.aether.reader.ui.pager.webtoon

import android.content.Context
import android.util.AttributeSet
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import kotlin.math.sign

@Suppress("unused")
class WebtoonLayoutManager : LinearLayoutManager {

	private var scrollDirection: Int = 0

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

	override fun calculateExtraLayoutSpace(state: RecyclerView.State, extraLayoutSpace: IntArray) {
		if (state.hasTargetScrollPosition()) {
			super.calculateExtraLayoutSpace(state, extraLayoutSpace)
			return
		}
		val pageSize = height.coerceAtLeast(0)
		val ahead = pageSize * EXTRA_LAYOUT_PAGES_AHEAD
		val behind = pageSize * EXTRA_LAYOUT_PAGES_BEHIND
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