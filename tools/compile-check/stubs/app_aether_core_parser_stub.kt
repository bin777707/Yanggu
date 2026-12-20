@file:Suppress("unused", "UNUSED_PARAMETER")

package app.aether.core.parser

import app.aether.core.cache.MemoryContentCache
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaChapter
import app.aether.parsers.model.MangaListFilter
import app.aether.parsers.model.MangaListFilterCapabilities
import app.aether.parsers.model.MangaListFilterOptions
import app.aether.parsers.model.MangaPage
import app.aether.parsers.model.MangaSource
import app.aether.parsers.model.SortOrder

abstract class CachingMangaRepository(private val cache: MemoryContentCache) {

    abstract val source: MangaSource

    abstract val sortOrders: Set<SortOrder>

    abstract var defaultSortOrder: SortOrder

    abstract val filterCapabilities: MangaListFilterCapabilities

    open suspend fun getList(offset: Int, order: SortOrder?, filter: MangaListFilter?): List<Manga> =
        throw UnsupportedOperationException()

    open suspend fun getDetails(manga: Manga): Manga = throw UnsupportedOperationException()

    open suspend fun getPages(chapter: MangaChapter): List<MangaPage> = throw UnsupportedOperationException()

    open suspend fun getPageUrl(page: MangaPage): String = throw UnsupportedOperationException()

    open suspend fun getFilterOptions(): MangaListFilterOptions = throw UnsupportedOperationException()

    open suspend fun getRelated(seed: Manga): List<Manga> = throw UnsupportedOperationException()

    protected abstract suspend fun getDetailsImpl(manga: Manga): Manga

    protected abstract suspend fun getRelatedMangaImpl(seed: Manga): List<Manga>

    protected abstract suspend fun getPagesImpl(chapter: MangaChapter): List<MangaPage>
}
