package app.aether.compat.tachiyomi

/*
 * Adapter: a Tachiyomi extension Source (extensions-lib 1.3–1.6, both the rx
 * "fetch*" era and the suspend "get*" era) presented as an Aether MangaRepository.
 */

import app.aether.core.cache.MemoryContentCache
import app.aether.core.parser.CachingMangaRepository
import app.aether.parsers.InternalParsersApi
import app.aether.parsers.model.ContentRating
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaChapter
import app.aether.parsers.model.MangaListFilter
import app.aether.parsers.model.MangaListFilterCapabilities
import app.aether.parsers.model.MangaListFilterOptions
import app.aether.parsers.model.MangaPage
import app.aether.parsers.model.MangaSource
import app.aether.parsers.model.MangaState
import app.aether.parsers.model.MangaTag
import app.aether.parsers.model.SortOrder
import app.aether.parsers.util.runCatchingCancellable
import eu.kanade.tachiyomi.source.model.Filter
import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SChapterImpl
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.model.SMangaImpl
import eu.kanade.tachiyomi.source.model.Page as SPage
import eu.kanade.tachiyomi.source.Source as TachiSource
import android.util.Log
import eu.kanade.tachiyomi.network.TachiyomiHttp
import eu.kanade.tachiyomi.network.awaitSuccess
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import java.security.MessageDigest
import java.util.Locale

private const val TAG = "TachiyomiRepo"

@OptIn(InternalParsersApi::class)
class TachiyomiMangaRepository(
    private val tachiSource: TachiyomiMangaSource,
    private val delegate: TachiSource,
    cache: MemoryContentCache,
) : CachingMangaRepository(cache) {

    override val source: MangaSource
        get() = tachiSource

    override val sortOrders: Set<SortOrder> = buildSet {
        add(SortOrder.POPULARITY)
        if (delegate.supportsLatest) add(SortOrder.UPDATED)
        add(SortOrder.RELEVANCE)
    }

    override var defaultSortOrder: SortOrder = SortOrder.POPULARITY

    override val filterCapabilities = MangaListFilterCapabilities(
        isMultipleTagsSupported = true,
        isTagsExclusionSupported = true,
        isSearchSupported = true,
        isSearchWithFiltersSupported = true,
        isAuthorSearchSupported = true,
    )

    // ---- pagination buffer: tachiyomi pages (variable size) → offset slices ----

    private data class PageKey(val order: SortOrder?, val filter: MangaListFilter?)

    private val bufferMutex = Mutex()
    private var bufferKey: PageKey? = null
    private val buffer = ArrayList<Manga>()
    private var nextPage = 1
    private var endReached = false

    override suspend fun getList(offset: Int, order: SortOrder?, filter: MangaListFilter?): List<Manga> {
        val key = PageKey(order, filter)
        bufferMutex.withLock {
            if (bufferKey != key) {
                bufferKey = key
                buffer.clear()
                nextPage = 1
                endReached = false
            }
            val wanted = offset + PAGE_SIZE
            while (buffer.size < wanted && !endReached) {
                val page = fetchPage(nextPage, order, filter)
                if (page.mangas.isEmpty()) {
                    endReached = true
                } else {
                    buffer.addAll(page.mangas)
                    nextPage += 1
                    if (!page.hasNextPage) endReached = true
                }
            }
            if (offset >= buffer.size) return emptyList()
            return buffer.subList(offset, minOf(offset + PAGE_SIZE, buffer.size)).toList()
        }
    }

    private suspend fun fetchPage(page: Int, order: SortOrder?, filter: MangaListFilter?): TachiPage {
        val query = filter?.query
        val hasActiveFilter = filter != null && filter.isNotEmpty()
        return when {
            !query.isNullOrEmpty() -> {
                val mp = delegate.getSearchManga(page, query, buildFilterList(filter))
                TachiPage(mp.mangas.map { fromSManga(it) }, mp.hasNextPage)
            }
            // Popular/latest endpoints ignore FilterList entirely; when the user has
            // applied any filter, route through search (with an empty query) so the
            // selection actually takes effect on those screens as well.
            hasActiveFilter -> {
                val mp = delegate.getSearchManga(page, query.orEmpty(), buildFilterList(filter))
                TachiPage(mp.mangas.map { fromSManga(it) }, mp.hasNextPage)
            }
            order == SortOrder.UPDATED && delegate.supportsLatest -> {
                val mp = delegate.getLatestUpdates(page)
                TachiPage(mp.mangas.map { fromSManga(it) }, mp.hasNextPage)
            }
            else -> {
                val mp = delegate.getPopularManga(page)
                TachiPage(mp.mangas.map { fromSManga(it) }, mp.hasNextPage)
            }
        }
    }

    private data class TachiPage(val mangas: List<Manga>, val hasNextPage: Boolean)

    // ---- details / pages ----

    override suspend fun getDetailsImpl(manga: Manga): Manga {
        val smanga = toSManga(manga)
        val update = delegate.getMangaUpdate(smanga, emptyList(), fetchDetails = true, fetchChapters = true)
        val details = fromSManga(update.manga())
        // Chapters are secondary: a chapter-fetch failure must not discard the
        // details that already loaded (r15: one failing parseAs emptied the
        // whole Danbooru detail page). Degrade to "no chapters" instead.
        val chapters = runCatchingCancellable { update.chapters() }
            .onFailure { Log.w(TAG, "Chapter fetch failed for ${manga.title}", it) }
            .getOrDefault(emptyList())
            // Tachiyomi sources hand out their chapter list newest-first (the
            // documented Mihon convention); Aether expects oldest-first — the
            // reader walks index+1 and MangaDex-style parsers order ascending.
            // Reverse before mapping so the stable chapter id keeps its
            // ascending index.
            .asReversed()
            .mapIndexed { index, schapter -> fromSChapter(schapter, manga, index) }
        return details.copy(chapters = chapters, source = tachiSource)
    }

    override suspend fun getPagesImpl(chapter: MangaChapter): List<MangaPage> {
        val schapter = SChapterImpl().apply {
            url = chapter.url
            name = chapter.title ?: "Chapter ${chapter.number}"
            chapter_number = chapter.number
            date_upload = chapter.uploadDate
            scanlator = chapter.scanlator
        }
        return delegate.getPageList(schapter).mapIndexed { index, page -> fromSPage(page, index) }
    }

    override suspend fun getPageUrl(page: MangaPage): String {
        page.preview?.let { return it }
        val sdelegate = delegate as? eu.kanade.tachiyomi.source.online.HttpSource
            ?: return page.url
        return runCatching {
            sdelegate.getImageUrl(SPage(url = page.url, imageUrl = null))
        }.getOrDefault(page.url)
    }

    override suspend fun getRelatedMangaImpl(seed: Manga): List<Manga> = runCatching {
        // Best-effort: the KeiSource bridge rejects getMangaUpdate with both fetch
        // flags false, so related may be unavailable depending on the source ABI.
        val update = delegate.getMangaUpdate(
            toSManga(seed),
            emptyList(),
            fetchDetails = false,
            fetchChapters = false,
        )
        update.related?.invoke()?.map { fromSManga(it) } ?: emptyList()
    }.getOrDefault(emptyList())

    // ---- filters ----

    override suspend fun getFilterOptions(): MangaListFilterOptions {
        val tags = LinkedHashSet<MangaTag>()
        val editable = LinkedHashSet<String>()
        val list = runCatching { delegate.getFilterList() }.getOrDefault(FilterList())
        collectTags(list, tags, editable)
        val locales = delegate.lang.takeIf { it.isNotBlank() && it != "all" }
            ?.let { setOf(Locale.forLanguageTag(it)) }
            ?: emptySet()
        return MangaListFilterOptions(
            availableTags = tags,
            availableLocales = locales,
            editableTagNames = editable,
        )
    }

    private fun collectTags(filters: List<*>, out: MutableSet<MangaTag>, editable: MutableSet<String>) {
        for (f in filters) {
            when (f) {
                is Filter<*> -> {
                    val name = f.name
                    when {
                        f is Filter.Group<*> -> collectTags(f.state, out, editable)
                        f is Filter.Select<*> -> {
                            // Expose every selectable value as its own option, e.g.
                            // "Type: Pools". A bare Select name cannot be mapped back to
                            // a concrete value when the filter is applied later.
                            if (name.isNotBlank()) {
                                f.values.forEach { value ->
                                    if (value.toString().isNotBlank()) {
                                        out.add(tag("$name: $value"))
                                    }
                                }
                            }
                        }
                        f is Filter.Text -> {
                            // Free-text source filters (e.g. "Tags", "Description").
                            // Exposed as the bare name; selecting prompts for a value
                            // and applies it as "Name: Value" (see applyTags).
                            if (name.isNotBlank()) {
                                out.add(tag(name))
                                editable.add(name)
                            }
                        }
                        f is Filter.Sort -> {
                            // Flatten to "Order: Last updated", like Select values.
                            if (name.isNotBlank()) {
                                f.values.forEach { value ->
                                    if (value.isNotBlank()) {
                                        out.add(tag("$name: $value"))
                                    }
                                }
                            }
                        }
                        f is Filter.CheckBox || f is Filter.TriState -> {
                            if (name.isNotBlank()) out.add(tag(name))
                        }
                    }
                }
            }
        }
    }

    private fun buildFilterList(filter: MangaListFilter?): FilterList {
        val list = runCatching { delegate.getFilterList() }.getOrDefault(FilterList())
        if (filter == null) return list
        // Original titles (not lowercased): free-text values must keep their case.
        val included = filter.tags.map { it.title }
        val excluded = filter.tagsExclude.map { it.title }
        applyTags(list, included, excluded)
        filter.author?.let { author ->
            // Best effort: many sources expose an author Text filter.
            applyTextFilter(list, listOf("author", "author name", "作者"), author)
        }
        return list
    }

    private fun applyTags(filters: List<*>, included: List<String>, excluded: List<String>) {
        for (f in filters) {
            when (f) {
                is Filter.Group<*> -> applyTags(f.state, included, excluded)
                is Filter.TriState -> {
                    val n = f.name
                    f.state = when {
                        included.any { it.equals(n, true) } -> 1
                        excluded.any { it.equals(n, true) } -> 2
                        else -> f.state
                    }
                }
                is Filter.CheckBox -> {
                    val n = f.name
                    if (included.any { it.equals(n, true) }) f.state = true
                }
                is Filter.Select<*> -> {
                    val n = f.name
                    // Options are collected as "FilterName: Value" (see collectTags).
                    val wanted = included.firstOrNull { it.startsWith("$n:", ignoreCase = true) }
                    if (wanted != null) {
                        val value = wanted.substringAfter(':').trim()
                        val idx = f.values.indexOfFirst { it.toString().equals(value, ignoreCase = true) }
                        if (idx >= 0) {
                            f.state = idx
                        }
                    } else {
                        // Legacy entries equal to one of the values.
                        val legacy = included.firstOrNull { it.equals(n, true) }
                        if (legacy != null) {
                            val idx = f.values.indexOfFirst { it.toString().equals(legacy, ignoreCase = true) }
                            if (idx >= 0) f.state = idx
                        }
                    }
                }
                is Filter.Text -> {
                    // Free-text filters applied as "Name: Value" tags (see collectTags).
                    val n = f.name
                    val wanted = included.firstOrNull { it.startsWith("$n:", ignoreCase = true) }
                    if (wanted != null) {
                        f.state = wanted.substringAfter(':').trim()
                    }
                }
                is Filter.Sort -> {
                    // Order options collected as "Order: <value>" (see collectTags).
                    val n = f.name
                    val wanted = included.firstOrNull { it.startsWith("$n:", ignoreCase = true) }
                    if (wanted != null) {
                        val value = wanted.substringAfter(':').trim()
                        val idx = f.values.indexOfFirst { it.equals(value, ignoreCase = true) }
                        if (idx >= 0) {
                            f.state = Filter.Sort.Selection(idx, false)
                        }
                    }
                }
                else -> Unit
            }
        }
    }

    private fun applyTextFilter(filters: List<*>, names: List<String>, value: String) {
        for (f in filters) {
            when (f) {
                is Filter.Group<*> -> applyTextFilter(f.state, names, value)
                is Filter.Text -> if (f.name.lowercase() in names) f.state = value
                else -> Unit
            }
        }
    }

    // ---- mapping ----

    private fun fromSManga(s: SManga): Manga {
        val url = s.url
        return Manga(
            id = stableId(tachiSource.sourceId, url),
            title = s.title,
            altTitles = s.altTitles.toSet(),
            url = url,
            publicUrl = resolvePublicUrl(url),
            rating = s.rating?.let { (it.score / 2f).coerceIn(0f, 5f) } ?: 0f,
            contentRating = mapContentRating(s.contentRating),
            coverUrl = s.thumbnail_url,
            tags = s.genres.map { tag(it) }.toSet() + s.genre?.split(",")?.mapNotNull { g ->
                g.trim().takeIf { it.isNotEmpty() }?.let { tag(it) }
            }.orEmpty(),
            state = mapState(s.status),
            authors = setOfNotNull(s.author?.trim()?.takeIf { it.isNotEmpty() }),
            largeCoverUrl = s.banner ?: s.thumbnail_url,
            description = s.description,
            chapters = null,
            source = tachiSource,
        )
    }

    private fun fromSChapter(s: SChapter, manga: Manga, index: Int): MangaChapter {
        return MangaChapter(
            id = stableId(tachiSource.sourceId, "${manga.url}#${s.url}#${index}"),
            title = s.name,
            number = s.chapter_number,
            volume = 0,
            url = s.url,
            scanlator = s.scanlator,
            uploadDate = s.date_upload,
            branch = null,
            source = tachiSource,
        )
    }

    private fun fromSPage(p: SPage, index: Int): MangaPage {
        return MangaPage(
            id = stableId(tachiSource.sourceId, "${p.url}#$index"),
            url = p.url,
            preview = p.imageUrl,
            source = tachiSource,
        )
    }

    private fun toSManga(m: Manga): SManga = SMangaImpl().apply {
        url = m.url
        title = m.title
        thumbnail_url = m.coverUrl
        description = m.description
        author = m.authors.firstOrNull()
        genre = m.tags.joinToString(", ") { it.title }
        status = when (m.state) {
            MangaState.ONGOING -> 1
            MangaState.FINISHED -> 2
            MangaState.RESTRICTED -> 3
            else -> 0
        }
        initialized = true
    }

    private fun mapState(status: Int): MangaState? = when (status) {
        1 -> MangaState.ONGOING
        2 -> MangaState.FINISHED
        3 -> MangaState.RESTRICTED
        else -> null
    }

    private fun mapContentRating(rating: SManga.ContentRating?): ContentRating? = when (rating) {
        SManga.ContentRating.Everyone -> ContentRating.SAFE
        SManga.ContentRating.Teen -> ContentRating.SAFE
        SManga.ContentRating.Mature -> ContentRating.SUGGESTIVE
        SManga.ContentRating.Adults -> ContentRating.ADULT
        null -> null
        else -> null
    }

    private fun tag(title: String): MangaTag = MangaTag(
        title = title,
        key = title.lowercase(Locale.ENGLISH).replace(' ', '_'),
        source = tachiSource,
    )

    private fun resolvePublicUrl(url: String): String {
        if (url.startsWith("http")) return url
        val base = (delegate as? eu.kanade.tachiyomi.source.online.HttpSource)?.baseUrl.orEmpty()
        return if (base.isEmpty()) url else base.trimEnd('/') + "/" + url.trimStart('/')
    }

    /** Source home page — Cloudflare verifier target when a third-party challenge carries no URL. */
    fun homeUrl(): String? =
        (delegate as? eu.kanade.tachiyomi.source.online.HttpSource)?.baseUrl?.trimEnd('/')
            ?.takeIf { it.isNotBlank() }

    /**
     * Pulls tags straight from the source website's booru-style `tags.json`
     * endpoint (Danbooru/Gelbooru family) — the same "fetch tags from the web"
     * behaviour native parsers provide via `getFilterOptions().availableTags`.
     * A blank query returns the most-used tags; a non-blank query matches
     * `search[name_matches]` server-side. Sources without that endpoint (or a
     * rate limit / Cloudflare failure) simply return an empty list and the
     * catalog falls back to locally cached tags.
     *
     * Returned tags use a `online:` key prefix so the catalog can map a tap
     * through the source's text filter ("Tags: value") when applying it.
     */
    suspend fun searchOnlineTags(query: String): List<MangaTag> {
        val base = homeUrl() ?: return emptyList()
        val q = query.trim()
        val url = (base + "/tags.json").toHttpUrl().newBuilder()
            .addQueryParameter("limit", "50")
            .addQueryParameter("order", "count")
            .apply {
                if (q.isNotEmpty()) addQueryParameter("search[name_matches]", "*$q*")
            }
            .build()
        val body = runCatching {
            TachiyomiHttp.client.newCall(
                Request.Builder()
                    .url(url)
                    .tag(MangaSource::class.java, source)
                    .build(),
            ).awaitSuccess().use { it.body.string() }
        }.getOrDefault("")
        if (body.isEmpty()) return emptyList()
        val root = runCatching { Json.parseToJsonElement(body) }.getOrNull() as? JsonArray
            ?: return emptyList()
        return root.asSequence()
            .filterIsInstance<JsonObject>()
            .mapNotNull { o -> (o["name"] as? JsonPrimitive)?.contentOrNull?.takeIf { it.isNotBlank() } }
            .distinct()
            .map { title ->
                MangaTag(
                    title = title,
                    key = "$ONLINE_TAG_KEY_PREFIX${title.lowercase(Locale.ENGLISH)}",
                    source = tachiSource,
                )
            }
            .toList()
    }

    private fun stableId(sourceId: Long, key: String): Long {
        val digest = MessageDigest.getInstance("SHA-256").digest("$sourceId/$key".encodeToByteArray())
        var value = 0L
        for (i in 0 until 8) {
            value = (value shl 8) or (digest[i].toLong() and 0xFF)
        }
        return value and Long.MAX_VALUE
    }

    companion object {
        /** Marks a tag that came from [searchOnlineTags] rather than the filter list. */
        const val ONLINE_TAG_KEY_PREFIX = "online:"

        private const val PAGE_SIZE = 25
    }
}
