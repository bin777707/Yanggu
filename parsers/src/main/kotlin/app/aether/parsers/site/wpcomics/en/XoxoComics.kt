package app.aether.parsers.site.wpcomics.en

import androidx.collection.ArrayMap
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.withLock
import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.MangaSourceParser
import app.aether.parsers.model.ContentRating
import app.aether.parsers.model.ContentType
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaChapter
import app.aether.parsers.model.MangaListFilter
import app.aether.parsers.model.MangaPage
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.model.MangaState
import app.aether.parsers.model.MangaTag
import app.aether.parsers.model.RATING_UNKNOWN
import app.aether.parsers.model.SortOrder
import app.aether.parsers.site.wpcomics.WpComicsParser
import app.aether.parsers.util.attrAsRelativeUrl
import app.aether.parsers.util.generateUid
import app.aether.parsers.util.host
import app.aether.parsers.util.mapChapters
import app.aether.parsers.util.mapToSet
import app.aether.parsers.util.oneOrThrowIfMany
import app.aether.parsers.util.parseHtml
import app.aether.parsers.util.parseSafe
import app.aether.parsers.util.removeSuffix
import app.aether.parsers.util.selectFirstOrThrow
import app.aether.parsers.util.textOrNull
import app.aether.parsers.util.toAbsoluteUrl
import app.aether.parsers.util.toTitleCase
import app.aether.parsers.util.urlEncoded
import java.text.SimpleDateFormat
import java.util.EnumSet

@MangaSourceParser("XOXOCOMICS", "XoxoComics", "en", ContentType.COMICS)
internal class XoxoComics(context: MangaLoaderContext) :
    WpComicsParser(context, MangaParserSource.XOXOCOMICS, "xoxocomic.com", 36) {

    override val listUrl = "/comic-list"
    override val datePattern = "MM/dd/yyyy"

    override val availableSortOrders: Set<SortOrder> = EnumSet.of(
        SortOrder.UPDATED,
        SortOrder.NEWEST,
        SortOrder.POPULARITY,
        SortOrder.ALPHABETICAL,
    )

    override suspend fun getListPage(page: Int, order: SortOrder, filter: MangaListFilter): List<Manga> {
        val url = buildString {
            append("https://")
            append(domain)
            when {
                !filter.query.isNullOrEmpty() -> {
                    append("/search-comic?keyword=")
                    append(filter.query.urlEncoded())
                    append("&page=")
                    append(page.toString())
                }

                else -> {
                    // Handle state filters
                    val state = filter.states.oneOrThrowIfMany()
                    val tag = filter.tags.oneOrThrowIfMany()

                    when {
                        // Tag filtering (genre pages)
                        tag != null -> {
                            append("/")
                            append(tag.key)
                            append("-comic")
                            when (order) {
                                SortOrder.POPULARITY -> append("/popular")
                                SortOrder.UPDATED -> append("/latest")
                                SortOrder.NEWEST -> append("/newest")
                                SortOrder.ALPHABETICAL -> append("")
                                else -> append("/latest")
                            }
                        }
                        // State filtering (ongoing/completed)
                        state != null -> {
                            when (state) {
                                MangaState.ONGOING -> append("/ongoing-comic")
                                MangaState.FINISHED -> append("/completed-comic")
                                else -> append(listUrl)
                            }
                            when (order) {
                                SortOrder.POPULARITY -> append("/popular")
                                SortOrder.UPDATED -> append("/latest")
                                SortOrder.NEWEST -> append("/newest")
                                SortOrder.ALPHABETICAL -> append("")
                                else -> append("/latest")
                            }
                        }
                        // Default listing
                        else -> {
                            when (order) {
                                SortOrder.UPDATED -> append("/comic-update")
                                SortOrder.POPULARITY -> append("/popular-comic")
                                SortOrder.NEWEST -> append("/new-comic")
                                SortOrder.ALPHABETICAL -> append(listUrl)
                                else -> append("/comic-update")
                            }
                        }
                    }

                    append("?page=")
                    append(page.toString())
                }
            }
        }
        val doc = webClient.httpGet(url).parseHtml()

        // Handle different page layouts: popular comics (article.item), ongoing/completed (div.item), and list pages (li.row)
        val elements = doc.select("div.items article.item, div.row div.item, li.row")

        return elements.map { element ->
            // Find the main link - could be in different locations depending on page type
            val a = element.selectFirst("figure figcaption h3 a")
                ?: element.selectFirst("figcaption h3 a")
                ?: element.selectFirst("h3 a")
                ?: element.selectFirst("a")
                ?: throw IllegalStateException("Could not find main link in element")

            val href = a.attrAsRelativeUrl("href")

            // Handle different image structures and lazy loading
            val img = element.selectFirst("img")
            val coverUrl = when {
                img?.hasAttr("data-original") == true -> img.attr("data-original")
                img?.hasAttr("data-src") == true -> img.attr("data-src")
                img?.hasAttr("src") == true -> img.attr("src")
                else -> ""
            }.takeIf { it.isNotBlank() && !it.contains("data:image") } ?: ""

            val title = a.text().trim()

            Manga(
                id = generateUid(href),
                url = href,
                publicUrl = href.toAbsoluteUrl(element.host ?: domain),
                coverUrl = coverUrl,
                title = title,
                altTitles = emptySet(),
                rating = RATING_UNKNOWN,
                tags = emptySet(),
                authors = emptySet(),
                state = null,
                source = source,
                contentRating = if (isNsfwSource) ContentRating.ADULT else null,
            )
        }
    }

    override suspend fun getOrCreateTagMap(): ArrayMap<String, MangaTag> = mutex.withLock {
        tagCache?.let { return@withLock it }
        val doc = webClient.httpGet("https://$domain$listUrl").parseHtml()
        val list = doc.select("div.genres ul li:not(.active)").mapNotNull { li ->
            val a = li.selectFirst("a") ?: return@mapNotNull null
            val href = a.attr("href").removeSuffix('/').substringAfterLast('/')
            MangaTag(
                key = href,
                title = a.text(),
                source = source,
            )
        }
        val result = list.associateByTo(ArrayMap(list.size)) { it.title }
        tagCache = result
        result
    }

    override suspend fun getDetails(manga: Manga): Manga = coroutineScope {
        val fullUrl = manga.url.toAbsoluteUrl(domain)
        val doc = webClient.httpGet(fullUrl).parseHtml()
        val chaptersDeferred = async { loadChapters(fullUrl) }
        val desc = doc.selectFirstOrThrow(selectDesc).html()
        val stateDiv = doc.selectFirst(selectState)
        val state = stateDiv?.let {
            when (it.text()) {
                in ongoing -> MangaState.ONGOING
                in finished -> MangaState.FINISHED
                else -> null
            }
        }
        val author = doc.body().select(selectAut).textOrNull()
        manga.copy(
            tags = doc.body().select(selectTag).mapToSet { a ->
                MangaTag(
                    key = a.attr("href").removeSuffix('/').substringAfterLast('/'),
                    title = a.text().toTitleCase(),
                    source = source,
                )
            },
            description = desc,
            authors = setOfNotNull(author),
            state = state,
            chapters = chaptersDeferred.await(),
        )
    }

    private val dateFormat = SimpleDateFormat("MM/dd/yyyy", sourceLocale)

    private suspend fun loadChapters(baseUrl: String): List<MangaChapter> {
        val chapters = ArrayList<MangaChapter>()
        var page = 0
        while (true) {
            ++page
            val doc = webClient.httpGet("$baseUrl?page=$page").parseHtml()
            val chapterElements = doc.select("#nt_listchapter nav ul li:not(.heading)")
            if (chapterElements.isEmpty()) break

            chapters.addAll(
                chapterElements.mapChapters { _, li ->
                    val a = li.selectFirstOrThrow("a")
                    val href = a.attr("href")
                    val dateText = li.selectFirst("div.col-xs-3")?.text()
                    MangaChapter(
                        id = generateUid(href),
                        title = a.text(),
                        number = 0f,
                        volume = 0,
                        url = href,
                        scanlator = null,
                        uploadDate = dateFormat.parseSafe(dateText),
                        branch = null,
                        source = source,
                    )
                },
            )
        }
        chapters.reverse()
        return chapters.mapIndexed { i, x -> x.copy(volume = x.volume, number = (i + 1).toFloat()) }
    }

    override suspend fun getPages(chapter: MangaChapter): List<MangaPage> {
        val fullUrl = chapter.url.toAbsoluteUrl(domain) + "/all"
        val doc = webClient.httpGet(fullUrl).parseHtml()
        return doc.select("img[data-original]").mapNotNull { img ->
            val imgUrl = img.attr("data-original").takeIf { it.isNotBlank() } ?: return@mapNotNull null
            val originalImage = imgUrl.replace("[", "").replace("]", "")
            MangaPage(
                id = generateUid(originalImage),
                url = originalImage,
                preview = null,
                source = source,
            )
        }
    }
}
