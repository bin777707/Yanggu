package app.aether.settings.about

import android.content.Context
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.drawable.GradientDrawable
import android.util.AttributeSet
import android.util.TypedValue
import android.view.View
import android.widget.ImageView
import androidx.core.graphics.ColorUtils
import androidx.preference.Preference
import androidx.preference.PreferenceViewHolder
import app.aether.R

/**
 * Non-selectable header for the About screen: a large centered logo plus a
 * dot / thin rule / dot divider above the app name. Everything ornamental is
 * tinted with the active theme's primary colour at bind time, so the header
 * follows every colour scheme while staying a pure vector (no aliasing).
 */
class AboutHeaderPreference @JvmOverloads constructor(
	context: Context,
	attrs: AttributeSet? = null,
	defStyleAttr: Int = 0,
) : Preference(context, attrs, defStyleAttr) {

	init {
		isSelectable = false
		layoutResource = R.layout.item_about_header
	}

	override fun onBindViewHolder(holder: PreferenceViewHolder) {
		super.onBindViewHolder(holder)
		val typedValue = TypedValue()
		// Appcompat's colorPrimary: the active theme's primary colour, dynamic included.
		context.theme.resolveAttribute(androidx.appcompat.R.attr.colorPrimary, typedValue, true)
		val color = typedValue.data

		holder.itemView.findViewById<ImageView>(R.id.header_logo)
			?.colorFilter = PorterDuffColorFilter(color, PorterDuff.Mode.SRC_IN)

		for (dotId in intArrayOf(R.id.header_dot_start, R.id.header_dot_end)) {
			(holder.itemView.findViewById<View>(dotId)?.background as? GradientDrawable)
				?.setTint(color)
		}

		holder.itemView.findViewById<View>(R.id.header_line)?.setBackgroundColor(
			ColorUtils.setAlphaComponent(color, 110),
		)
	}
}
