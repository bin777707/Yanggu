package app.aether.stats.ui.views

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import app.aether.R
import app.aether.core.util.ext.getThemeColor
import androidx.appcompat.R as appcompatR
import kotlin.math.max
import kotlin.math.min

/** Compact GitHub-style activity grid of daily reading time. Keys are UTC epoch-day values. */
class ReadingHeatmapView @JvmOverloads constructor(
	context: Context,
	attrs: AttributeSet? = null,
	defStyleAttr: Int = 0,
) : View(context, attrs, defStyleAttr) {

	private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
	private val bounds = RectF()
	private val emptyColor = context.getThemeColor(com.google.android.material.R.attr.colorSurfaceVariant)
	private val activeColor = context.getThemeColor(appcompatR.attr.colorPrimary)
	private var durations: Map<Long, Long> = emptyMap()
	private val density = resources.displayMetrics.density

	init {
		isFocusable = true
		importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
	}

	fun setData(value: Map<Long, Long>) {
		durations = value
		contentDescription = context.getString(R.string.reading_heatmap) + ", " +
			context.getString(R.string.days_with_reading, value.values.count { it > 0 })
			invalidate()
	}

	override fun onDraw(canvas: Canvas) {
		super.onDraw(canvas)
		val left = paddingLeft.toFloat()
		val top = paddingTop.toFloat()
		val availableWidth = (width - paddingLeft - paddingRight).toFloat()
		val availableHeight = (height - paddingTop - paddingBottom).toFloat()
		if (availableWidth <= 0f || availableHeight <= 0f) return

		val today = System.currentTimeMillis() / DAY_MS
		val firstDay = today - (WEEKS - 1) * 7L - weekday(today)
		val gap = 2f * density
		val cell = min((availableWidth - gap * (WEEKS - 1)) / WEEKS,
			(availableHeight - gap * 6) / 7f).coerceAtLeast(1f)
		val maxDuration = max(1L, durations.values.maxOrNull() ?: 1L)

		for (week in 0 until WEEKS) {
			for (dayOfWeek in 0 until 7) {
				val day = firstDay + week * 7L + dayOfWeek
				if (day > today) continue
				val duration = durations[day] ?: 0L
				paint.color = when {
					duration <= 0L -> emptyColor
					duration * 4 < maxDuration -> blend(emptyColor, activeColor, 0.35f)
					duration * 2 < maxDuration -> blend(emptyColor, activeColor, 0.58f)
					duration < maxDuration -> blend(emptyColor, activeColor, 0.78f)
					else -> activeColor
				}
				val x = left + week * (cell + gap)
				val y = top + dayOfWeek * (cell + gap)
				bounds.set(x, y, x + cell, y + cell)
				canvas.drawRoundRect(bounds, 2f * density, 2f * density, paint)
			}
		}
	}

	private fun weekday(epochDay: Long): Int = Math.floorMod(epochDay + 3L, 7L).toInt()

	private fun blend(from: Int, to: Int, fraction: Float): Int {
		val inverse = 1f - fraction
		val a = (android.graphics.Color.alpha(from) * inverse + android.graphics.Color.alpha(to) * fraction).toInt()
		val r = (android.graphics.Color.red(from) * inverse + android.graphics.Color.red(to) * fraction).toInt()
		val g = (android.graphics.Color.green(from) * inverse + android.graphics.Color.green(to) * fraction).toInt()
		val b = (android.graphics.Color.blue(from) * inverse + android.graphics.Color.blue(to) * fraction).toInt()
		return android.graphics.Color.argb(a, r, g, b)
	}

	private companion object {
		const val WEEKS = 53
		const val DAY_MS = 86_400_000L
	}
}
