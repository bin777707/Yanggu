package app.aether.parsers.site.madara.tr

import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.MangaSourceParser
import app.aether.parsers.model.ContentType
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.site.madara.MadaraParser

@MangaSourceParser("YAOIMANGAOKU", "YaoiMangaOku", "tr", ContentType.HENTAI)
internal class YaoiMangaOku(context: MangaLoaderContext) :
	MadaraParser(context, MangaParserSource.YAOIMANGAOKU, "yaoimangaoku.net", 16) {
	override val datePattern = "d MMMM yyyy"
}
