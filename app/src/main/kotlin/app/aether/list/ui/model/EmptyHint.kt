package app.aether.list.ui.model

import androidx.annotation.StringRes

/** Text-only hint card shown inside a list (e.g. "no sources"). */
data class EmptyHint(
	@StringRes val textPrimary: Int,
	@StringRes val textSecondary: Int,
	@StringRes val actionStringRes: Int,
) : ListModel {

	fun toState() = EmptyState(textPrimary, textSecondary, actionStringRes)

	override fun areItemsTheSame(other: ListModel): Boolean {
		return other is EmptyHint && textPrimary == other.textPrimary
	}
}
