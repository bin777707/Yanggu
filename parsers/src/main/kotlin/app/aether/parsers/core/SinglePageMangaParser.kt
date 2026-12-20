package app.aether.parsers.core

import app.aether.parsers.InternalParsersApi
import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaListFilter
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.model.SortOrder

@InternalParsersApi
public abstract class SinglePageMangaParser(
	context: MangaLoaderContext,
	source: MangaParserSource,
) : AbstractMangaParser(context, source) {

	final override suspend fun getList(offset: Int, order: SortOrder, filter: MangaListFilter): List<Manga> {
		if (offset > 0) {
			return emptyList()
		}
		return getList(order, filter)
	}

	public abstract suspend fun getList(order: SortOrder, filter: MangaListFilter): List<Manga>
}
