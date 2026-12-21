package app.aether.parsers.site.zeistmanga.pt

import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.MangaSourceParser
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.site.zeistmanga.ZeistMangaParser

@MangaSourceParser("LER999", "Ler999", "pt")
internal class Ler999(context: MangaLoaderContext) :
	ZeistMangaParser(context, MangaParserSource.LER999, "ler999.blogspot.com")
