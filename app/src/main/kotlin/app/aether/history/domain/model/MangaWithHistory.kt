package app.aether.history.domain.model

import app.aether.core.model.MangaHistory
import app.aether.parsers.model.Manga

data class MangaWithHistory(
	val manga: Manga,
	val history: MangaHistory
)
