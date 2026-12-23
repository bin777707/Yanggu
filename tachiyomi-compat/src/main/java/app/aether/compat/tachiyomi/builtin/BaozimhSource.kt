package app.aether.compat.tachiyomi.builtin

/*
 * Built-in baozimh source (appcn.baozimh.com/baozimhapp): a plain HTML site
 * fetched with the site's own app UA, ported from the open-source MangaDock
 * extension so the host ships it without an APK (that repo's APK links 404).
 */

import android.content.Context
import eu.kanade.tachiyomi.network.TachiyomiHttp
import eu.kanade.tachiyomi.network.awaitSuccess
import eu.kanade.tachiyomi.source.model.MangasPage
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.model.SMangaUpdate
import eu.kanade.tachiyomi.source.online.HttpSource
import okhttp3.Headers
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.net.URLEncoder

open class BaozimhSource(
    override val name: String = "包子漫画",
    override val lang: String = "zh",
) : HttpSource() {

    override val baseUrl: String = BaozimhParser.BASE_URL

    // Same id as the extension so libraries and chapter state line up.
    override val id: Long = SOURCE_ID

    override val supportsLatest: Boolean = true

    // The site expects its own app UA; the extension also routes through the
    // Cloudflare-capable client for the same reason.
    override val client: OkHttpClient
        get() = TachiyomiHttp.cloudflareClient

    override fun headersBuilder(): Headers.Builder = Headers.Builder()
        .set("User-Agent", UA)
        .set("Referer", REFERER)
        .set("Accept-Language", "zh-CN,zh;q=0.9")

    // ------------------------------------------------------------- lists

    override suspend fun getPopularManga(page: Int): MangasPage = fetchList("$baseUrl/homepage")

    override suspend fun getLatestUpdates(page: Int): MangasPage = fetchList("$baseUrl/homepage")

    override suspend fun getSearchManga(page: Int, query: String, filters: eu.kanade.tachiyomi.source.model.FilterList): MangasPage =
        fetchList("$baseUrl/search?q=${URLEncoder.encode(query, "UTF-8")}")

    private suspend fun fetchList(url: String): MangasPage {
        val html = get(url)
        // Single-page site lists: no further pages.
        return MangasPage(BaozimhParser.parseMangaList(html), false)
    }

    // ------------------------------------------------------------- detail

    override suspend fun getMangaUpdate(
        manga: SManga,
        chapters: List<SChapter>,
        fetchDetails: Boolean,
        fetchChapters: Boolean,
    ): SMangaUpdate {
        val html = get(BaozimhParser.absolute(manga.url))
        val details = BaozimhParser.parseDetails(html).also { it.url = manga.url }
        val episodeList = BaozimhParser.parseChapters(html)
        return SMangaUpdate(details, episodeList)
    }

    // ------------------------------------------------------------- reader

    override suspend fun getPageList(chapter: SChapter): List<Page> {
        val html = get(BaozimhParser.absolute(chapter.url))
        return BaozimhParser.parsePages(html).mapIndexed { i, (pageUrl, imageUrl) ->
            Page(i.toLong().toString(), pageUrl).also { it.imageUrl = imageUrl }
        }
    }

    override suspend fun getImageUrl(page: Page): String = page.imageUrl ?: page.url

    // --------------------------------------------------------------- net

    private suspend fun get(url: String): String {
        val request = Request.Builder().url(url.toHttpUrl()).headers(headers).get().build()
        return client.newCall(request).awaitSuccess().use { it.body.string() }
    }

    companion object {
        private const val SOURCE_ID = 8960219712623152374L
        private const val REFERER = "https://appcn.baozimh.com/"
        private const val UA = "baozimh_android/1.0.31/cn/adset"
    }
}

/**
 * Built-in extension entry for the baozimh source, registered next to the
 * bilibili pair on every reload.
 */
object BaozimhBuiltin {

    @Volatile
    var appContext: Context? = null
        private set

    fun install(context: Context) {
        appContext = context.applicationContext
    }

    fun createExtension(): app.aether.compat.tachiyomi.model.LoadedExtension? {
        val context = appContext ?: return null
        return app.aether.compat.tachiyomi.model.LoadedExtension(
            pkgName = PKG,
            name = "包子漫画",
            versionName = "1.4.6",
            versionCode = 6,
            libVersion = 1.6,
            lang = "zh",
            contentWarning = 0,
            sources = listOf(BaozimhSource()),
            signatures = emptyList(),
            apkFile = java.io.File(context.filesDir, "builtin-$PKG.apk"),
        )
    }

    private const val PKG = "app.aether.builtin.baozimh"
}
