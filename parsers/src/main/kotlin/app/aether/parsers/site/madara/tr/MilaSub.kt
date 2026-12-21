package app.aether.parsers.site.madara.tr

import app.aether.parsers.Broken
import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.MangaSourceParser
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.site.madara.MadaraParser

@Broken("Content not found or removed")
@MangaSourceParser("MILASUB", "MilaSub", "tr")
internal class MilaSub(context: MangaLoaderContext) :
	MadaraParser(context, MangaParserSource.MILASUB, "milascans.tr", 20) {
	override val datePattern = "d MMMM yyyy"
}
