package app.aether.parsers.site.madara.en

import app.aether.parsers.Broken
import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.MangaSourceParser
import app.aether.parsers.model.ContentType
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.site.madara.MadaraParser

@Broken
@MangaSourceParser("BIBIMANGA", "BibiManga", "en", ContentType.HENTAI)
internal class BibiManga(context: MangaLoaderContext) :
	MadaraParser(context, MangaParserSource.BIBIMANGA, "bibimanga.com") {
	override val datePattern = "MMMM dd, yyyy"
}
