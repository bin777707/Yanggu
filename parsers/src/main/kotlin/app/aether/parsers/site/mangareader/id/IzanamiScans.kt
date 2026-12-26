package app.aether.parsers.site.mangareader.id

import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.MangaSourceParser
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.site.mangareader.MangaReaderParser

@MangaSourceParser("IZANAMISCANS", "IzanamiScans", "id")
internal class IzanamiScans(context: MangaLoaderContext) :
	MangaReaderParser(context, MangaParserSource.IZANAMISCANS, "izanamiscans.my.id", pageSize = 20, searchPageSize = 10)
