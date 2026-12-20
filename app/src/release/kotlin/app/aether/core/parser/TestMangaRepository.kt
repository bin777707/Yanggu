package app.aether.core.parser

import app.aether.core.cache.MemoryContentCache
import app.aether.core.model.TestMangaSource
import app.aether.parsers.MangaLoaderContext

@Suppress("unused")
class TestMangaRepository(
	private val loaderContext: MangaLoaderContext,
	cache: MemoryContentCache
) : EmptyMangaRepository(TestMangaSource)
