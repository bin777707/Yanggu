package app.aether.download.ui.list

/** 0..1000; queued/unknown books contribute zero, never NaN or an indeterminate bar. */
internal fun sequenceProgress(fractions: List<Float>): Int = if (fractions.isEmpty()) 0 else {
	(fractions.sumOf { if (it.isFinite()) it.coerceIn(0f, 1f).toDouble() else 0.0 } * 1000 / fractions.size).toInt()
}
