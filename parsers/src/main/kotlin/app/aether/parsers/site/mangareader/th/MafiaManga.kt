package app.aether.parsers.site.mangareader.th

import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.MangaSourceParser
import app.aether.parsers.model.MangaListFilterCapabilities
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.site.mangareader.MangaReaderParser

@MangaSourceParser("MAFIAMANGA", "MafiaManga", "th")
internal class MafiaManga(context: MangaLoaderContext) :
	MangaReaderParser(context, MangaParserSource.MAFIAMANGA, "mafia-manga.com", pageSize = 20, searchPageSize = 10) {
	override val filterCapabilities: MangaListFilterCapabilities
		get() = super.filterCapabilities.copy(
			isTagsExclusionSupported = false,
		)
}
