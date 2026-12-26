package app.aether.explore.ui.model

import app.aether.core.model.MangaSourceInfo
import app.aether.list.ui.model.ListModel
import app.aether.parsers.util.longHashCode

data class MangaSourceItem(
	val source: MangaSourceInfo,
	val isGrid: Boolean,
) : ListModel {

	val id: Long = source.name.longHashCode()

	override fun areItemsTheSame(other: ListModel): Boolean {
		return other is MangaSourceItem && other.source == source
	}
}
