package app.aether.stats.ui.views

import android.app.DatePickerDialog
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import app.aether.R
import app.aether.core.util.ext.getThemeColor
import androidx.appcompat.R as appcompatR
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

/** Month calendar heatmap. Keys are epoch-day values; tapping the card selects a month and year. */
class ReadingHeatmapView @JvmOverloads constructor(
	context: Context,
	attrs: AttributeSet? = null,
	defStyleAttr: Int = 0,
) : View(context, attrs, defStyleAttr) {

	private val cellPaint = Paint(Paint.ANTI_ALIAS_FLAG)
	private val cardPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		color = context.getThemeColor(com.google.android.material.R.attr.colorSurfaceContainerHigh)
	}
	private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		color = context.getThemeColor(com.google.android.material.R.attr.colorOnSurfaceVariant)
		textSize = 10f * resources.displayMetrics.scaledDensity
	}
	private val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
		color = context.getThemeColor(com.google.android.material.R.attr.colorOnSurface)
		textSize = 13f * resources.displayMetrics.scaledDensity
		isFakeBoldText = true
	}
	private val bounds = RectF()
	private val emptyColor = context.getThemeColor(com.google.android.material.R.attr.colorSurfaceVariant)
	private val activeColor = context.getThemeColor(appcompatR.attr.colorPrimary)
	private var durations: Map<Long, Long> = emptyMap()
	private var selectedMonth: YearMonth = YearMonth.now()
	private val density = resources.displayMetrics.density
	private val monthFormatter = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.getDefault())
	private val weekdayFormatter = DateTimeFormatter.ofPattern("EEEEE", Locale.getDefault())

	init {
		isFocusable = true
		isClickable = true
		importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
		setOnClickListener { showMonthPicker() }
	}

	fun setData(value: Map<Long, Long>) {
		durations = value
		updateDescription()
		invalidate()
	}

	private fun showMonthPicker() {
		DatePickerDialog(
			context,
			{ _, year, month, _ ->
				selectedMonth = YearMonth.of(year, month + 1)
				updateDescription()
				invalidate()
			},
			selectedMonth.year,
			selectedMonth.monthValue - 1,
			1,
		).apply {
			datePicker.maxDate = System.currentTimeMillis()
		}.show()
	}

	private fun updateDescription() {
		val count = countActiveDays()
		contentDescription = context.getString(R.string.reading_heatmap) + ", " +
			monthFormatter.format(selectedMonth) + ", " +
			context.getString(R.string.days_with_reading, count) + ". " +
			context.getString(R.string.reading_heatmap_subtitle)
	}

	private fun countActiveDays(): Int {
		val first = selectedMonth.atDay(1).toEpochDay()
		return (0 until selectedMonth.lengthOfMonth()).count { (durations[first + it] ?: 0L) > 0L }
	}

	override fun onDraw(canvas: Canvas) {
		super.onDraw(canvas)
		val left = paddingLeft.toFloat()
		val top = paddingTop.toFloat()
		val availableWidth = (width - paddingLeft - paddingRight).toFloat()
		val availableHeight = (height - paddingTop - paddingBottom).toFloat()
		if (availableWidth <= 0f || availableHeight <= 0f) return

		bounds.set(left, top, left + availableWidth, top + availableHeight)
		canvas.drawRoundRect(bounds, 18f * density, 18f * density, cardPaint)

		val inset = 12f * density
		val contentLeft = left + inset
		val contentRight = left + availableWidth - inset
		val firstDay = selectedMonth.atDay(1).toEpochDay()
		val firstColumn = weekday(firstDay)
		val rows = (firstColumn + selectedMonth.lengthOfMonth() + 6) / 7
		val activeDays = countActiveDays()
		val days = (0 until selectedMonth.lengthOfMonth()).map { offset ->
			firstDay + offset to (durations[firstDay + offset] ?: 0L)
		}

		canvas.drawText(context.getString(R.string.reading_heatmap), contentLeft, top + 19f * density, titlePaint)
		textPaint.textAlign = Paint.Align.RIGHT
		canvas.drawText(monthFormatter.format(selectedMonth), contentRight, top + 19f * density, textPaint)
		textPaint.textAlign = Paint.Align.LEFT
		canvas.drawText(context.getString(R.string.days_with_reading, activeDays), contentLeft, top + 35f * density, textPaint)
		canvas.drawText(context.getString(R.string.reading_heatmap_subtitle), contentLeft, top + 49f * density, textPaint)

		val gap = 3f * density
		val cell = min(
			(contentRight - contentLeft - gap * 6f) / 7f,
			(availableHeight - 80f * density - gap * (rows - 1)) / rows,
		).coerceAtLeast(1f)
		val gridTop = top + 65f * density
		for (column in 0 until 7) {
			val labelDate = LocalDate.of(2023, 12, 31).plusDays(column.toLong())
			val label = weekdayFormatter.format(labelDate)
			val x = contentLeft + column * (cell + gap) + cell / 2f
			textPaint.textAlign = Paint.Align.CENTER
			canvas.drawText(label, x, gridTop - 3f * density, textPaint)
		}
		textPaint.textAlign = Paint.Align.LEFT

		val maxDuration = max(1L, days.maxOfOrNull { it.second } ?: 1L)
		for ((day, duration) in days) {
			val offset = (day - firstDay).toInt() + firstColumn
			val column = offset % 7
			val row = offset / 7
			cellPaint.color = when {
				duration <= 0L -> emptyColor
				duration < maxDuration / 4 -> blend(emptyColor, activeColor, 0.35f)
				duration < maxDuration / 2 -> blend(emptyColor, activeColor, 0.58f)
				duration < maxDuration -> blend(emptyColor, activeColor, 0.78f)
				else -> activeColor
			}
			val x = contentLeft + column * (cell + gap)
			val y = gridTop + row * (cell + gap)
			bounds.set(x, y, x + cell, y + cell)
			canvas.drawRoundRect(bounds, 2f * density, 2f * density, cellPaint)
		}
	}

	/** Convert Java's Monday-first day index to a zero-based Monday-first column. */
	private fun weekday(epochDay: Long): Int = Math.floorMod(epochDay + 3L, 7L).toInt()

	private fun blend(from: Int, to: Int, fraction: Float): Int {
		val inverse = 1f - fraction
		val a = (android.graphics.Color.alpha(from) * inverse + android.graphics.Color.alpha(to) * fraction).toInt()
		val r = (android.graphics.Color.red(from) * inverse + android.graphics.Color.red(to) * fraction).toInt()
		val g = (android.graphics.Color.green(from) * inverse + android.graphics.Color.green(to) * fraction).toInt()
		val b = (android.graphics.Color.blue(from) * inverse + android.graphics.Color.blue(to) * fraction).toInt()
		return android.graphics.Color.argb(a, r, g, b)
	}

}
