package app.aether.search.domain

import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaListFilter
import app.aether.parsers.model.SortOrder

data class SearchResults(
	val listFilter: MangaListFilter,
	val sortOrder: SortOrder,
	val manga: List<Manga>,
)
