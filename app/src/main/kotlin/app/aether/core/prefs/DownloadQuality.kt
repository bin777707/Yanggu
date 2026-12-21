package app.aether.core.prefs

import androidx.annotation.Keep

/**
 * Local compression applied to freshly downloaded pages.
 *
 * [maxWidth] limits the page WIDTH (0 = keep original). Width is used instead of the longest
 * side so long webtoon strips keep readable text. Smaller files also load faster in the reader.
 */
@Keep
enum class DownloadQuality(
	val maxWidth: Int,
	val jpegQuality: Int,
) {

	ORIGINAL(0, 0),
	MEDIUM(1600, 85),
	LOW(1080, 72),
	;

	val isEnabled: Boolean
		get() = maxWidth > 0
}
