package app.aether.list.ui.model

import app.aether.core.ui.model.MangaOverride
import app.aether.parsers.model.Manga

data class MangaCompactListModel(
	override val manga: Manga,
	override val override: MangaOverride?,
	val subtitle: String,
	override val counter: Int,
) : MangaListModel()
