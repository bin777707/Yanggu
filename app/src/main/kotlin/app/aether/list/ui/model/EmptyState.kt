package app.aether.list.ui.model

import androidx.annotation.StringRes

/**
 * Empty-list placeholder. It is text-only: the old mascot illustration was removed on purpose.
 */
data class EmptyState(
	@StringRes val textPrimary: Int,
	@StringRes val textSecondary: Int,
	@StringRes val actionStringRes: Int,
) : ListModel {

	override fun areItemsTheSame(other: ListModel): Boolean {
		return other is EmptyState
	}
}
