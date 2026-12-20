package app.aether.explore.ui.model

import app.aether.list.ui.model.ListModel

/** Row at the top of Explore: Aether / Tachiyomi source family switch. */
data class SourceFamilyToggleItem(
	val isTachiyomiFamily: Boolean,
) : ListModel {

	override fun areItemsTheSame(other: ListModel): Boolean {
		return other is SourceFamilyToggleItem
	}
}
