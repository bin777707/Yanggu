package app.aether.compat.tachiyomi.builtin

/*
 * Built-in bilibili manga sources (manga.bilibili.com): the twirp
 * comic.v1.Comic API with the site's own request signing, ported from the
 * open-source Keiyoushi extension so the host ships them without an APK.
 * Two source entries are registered — "哔哩漫画" and "bilibili漫画" — over
 * the same implementation.
 */

import android.content.Context
import android.content.SharedPreferences
import android.util.Base64
import eu.kanade.tachiyomi.network.TachiyomiHttp
import eu.kanade.tachiyomi.network.awaitSuccess
import eu.kanade.tachiyomi.source.model.Filter
import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.MangasPage
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.model.SMangaUpdate
import eu.kanade.tachiyomi.source.online.HttpSource
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.decodeFromJsonElement
import okhttp3.Headers
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.security.KeyPairGenerator
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.TimeZone
import kotlin.random.Random

open class BilibiliMangaSource(
    override val name: String,
    override val lang: String = "zh",
) : HttpSource() {

    override val baseUrl = "https://manga.bilibili.com"

    override val supportsLatest = true

    private val prefs: SharedPreferences
        get() = requireNotNull(BilibiliBuiltin.appContext) { "BilibiliBuiltin.install() not called" }
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    // One shared reader key pair: ImageToken is issued for its public key (m1)
    // and the host-wide image client decrypts with the matching private key.
    private val m1: String get() = BilibiliImageCrypto.m1

    private val m2: String get() {
        val seed = prefs.getLong(M2_SEED_PREF, 0L).takeIf { it != 0L }
            ?: Random.nextLong().also { prefs.edit().putLong(M2_SEED_PREF, it).apply() }
        val fingerprint = M2.fingerprint(
            headers["User-Agent"].orEmpty(),
            headers["Accept-Language"],
            TimeZone.getDefault().id,
            seed,
        )
        return M2.fromBase64(Base64.encodeToString(fingerprint.encodeToByteArray(), Base64.NO_WRAP))
    }

    override val client: OkHttpClient by lazy {
        TachiyomiHttp.client.newBuilder()
            .addInterceptor(BilibiliImageCrypto.imageInterceptor)
            .build()
    }

    // Image loads carry the buvid cookie too, the way the extension's client does.
    override fun imageRequest(page: Page): Request {
        val buvid = prefs.getString(BUVID3_PREF, null) ?: return super.imageRequest(page)
        return super.imageRequest(page).newBuilder()
            .header("Cookie", "buvid3=$buvid; buvid4=${prefs.getString(BUVID4_PREF, "")}")
            .build()
    }

    override fun headersBuilder(): Headers.Builder = Headers.Builder()
        .set("User-Agent", CHROME_UA)
        .set("Accept", "*/*")
        .set("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8")
        .set("Referer", "$baseUrl/")

    // ------------------------------------------------------------ list APIs

    override suspend fun getPopularManga(page: Int): MangasPage = classPage(page, order = 0)

    override suspend fun getLatestUpdates(page: Int): MangasPage = classPage(page, order = 1)

    override suspend fun getSearchManga(page: Int, query: String, filters: FilterList): MangasPage {
        if (query.isNotBlank()) {
            val body = SearchBody(query, page, PAGE_SIZE).toJsonString()
            val from = baseUrl.toHttpUrl().newBuilder().addPathSegment("search").addQueryParameter("keyword", query).build()
            val result = twirp("Search", body, from.toString()).parseAs<SearchDto>()
            return MangasPage(result.list.map { it.toSManga() }, page * PAGE_SIZE < result.totalNum)
        }
        return classPage(
            page,
            order = (filters.firstOrNull { it is OrderFilter } as? OrderFilter)?.state ?: 0,
        )
    }

    private suspend fun classPage(page: Int, order: Int): MangasPage {
        val body = ClassPageBody(-1, -1, -1, order, 0, page, PAGE_SIZE, -1, m2).toJsonString()
        val items = twirp("ClassPage", body, "/classify", "-1").parseAs<List<ClassPageItemDto>>()
        // Pages can come back short while more follow.
        return MangasPage(items.map { it.toSManga() }, items.isNotEmpty())
    }

    // ----------------------------------------------------------- detail APIs

    override suspend fun getMangaUpdate(
        manga: SManga,
        chapters: List<SChapter>,
        fetchDetails: Boolean,
        fetchChapters: Boolean,
    ): SMangaUpdate {
        val comic = comicDetail(manga.url.substringAfter("mc").toInt())
        val showLocked = prefs.getBoolean(SHOW_LOCKED_PREF, true)
        val episodes = comic.episodes
            .filter { showLocked || !it.isPaywalled }
            .sortedBy { it.ord }
        return SMangaUpdate(comic.toSManga(baseUrl), episodes.map { it.toSChapter(comic.id) })
    }

    private suspend fun comicDetail(id: Int): ComicDto {
        val body = ComicIdBody(id).toJsonString()
        return twirp("ComicDetail", body, "/detail/mc$id", id.toString()).parseAs<ComicDto>()
    }

    // ------------------------------------------------------------- reader

    override suspend fun getPageList(chapter: SChapter): List<Page> {
        val epId = chapter.url.substringAfterLast("/").toInt()
        val body = ImageIndexBody(epId, m2).toJsonString()
        val chapterUrl = getChapterUrl(chapter).toHttpUrl()
        val images = twirp("GetImageIndex", body, chapterUrl.toString(), epId.toString())
            .parseAs<ImageIndexDto>().images
        // The image path rides as a fragment: ImageToken is asked per page,
        // its tokens expire in minutes.
        return images.mapIndexed { i, image ->
            Page(i, url = chapterUrl.newBuilder().fragment(image.path).build().toString())
        }
    }

    override suspend fun getImageUrl(page: Page): String {
        val pageUrl = page.url.toHttpUrl()
        val urls = listOf(pageUrl.fragment + IMAGE_QUALITY_DEFAULT).toJsonString()
        val body = ImageTokenBody(urls, m1).toJsonString()
        // The urls field doubles as ImageToken's id field for the response key.
        val token = twirp("ImageToken", body, pageUrl.newBuilder().fragment(null).build().toString(), urls)
            .parseAs<List<ImageTokenDto>>().single()
        return token.completeUrl.toHttpUrl().newBuilder().addQueryParameter("code", "DanmakuInfo").build().toString()
    }

    // ------------------------------------------------------------- filters

    override fun getFilterList(): FilterList = FilterList(
        Filter.Header("搜索文字时忽略筛选"),
        OrderFilter(),
    )

    // --------------------------------------------------------------- twirp

    // idField: the request's id field (comic_id, ep_id, urls), given for the
    // signed methods, whose responses come encrypted.
    private suspend fun twirp(method: String, body: String, from: String, idField: String? = null): JsonElement {
        val buvid = ensureBuvid()
        val url = baseUrl.toHttpUrl().newBuilder()
            .addPathSegments("twirp/comic.v1.Comic/$method")
            .addQueryParameter("device", "pc")
            .addQueryParameter("platform", "web")
            .apply {
                if (idField != null) {
                    addQueryParameter("ultra_sign", UltraSign.sign(body, System.currentTimeMillis()))
                }
            }
            .addQueryParameter("nov", "27")
            .addQueryParameter("a", "810")
            .build()
        val requestHeaders = headers.newBuilder().apply {
            set("Referer", from)
            set("Origin", baseUrl)
            set("Content-Type", "application/json")
            set("Sec-Fetch-Site", "same-origin")
            set("Sec-Fetch-Mode", "cors")
            set("Sec-Fetch-Dest", "empty")
            set("Cookie", "buvid3=${prefs.getString(BUVID3_PREF, "")}; buvid4=${prefs.getString(BUVID4_PREF, "")}")
            if (idField != null) set("x-bili-data-sn", DATA_SN)
        }.build()
        val request = Request.Builder()
            .url(url)
            .headers(requestHeaders)
            .post(body.toRequestBody(JSON_MEDIA_TYPE))
            .build()
        val text = client.newCall(request).awaitSuccess().use { it.body.string() }
        val response = text.parseAs<ResponseDto>()
        if (response.code != 0) throw Exception(response.msg.ifEmpty { "Error ${response.code}" })
        val encrypted = response.bytesData ?: return response.data ?: JsonNull
        return BytesData.decrypt(Base64.decode(encrypted, Base64.DEFAULT), buvid, idField!!)
            .parseAs<JsonElement>()
    }

    private val buvidLock = kotlinx.coroutines.sync.Mutex()

    private suspend fun ensureBuvid(): String = buvidLock.withLock {
        prefs.getString(BUVID3_PREF, null)?.let { return@withLock it }
        val request = Request.Builder()
            .url(BUVID_URL)
            .headers(
                headers.newBuilder()
                    .set("Referer", "$baseUrl/")
                    .set("Origin", baseUrl)
                    .set("Sec-Fetch-Site", "same-origin")
                    .set("Sec-Fetch-Mode", "cors")
                    .set("Sec-Fetch-Dest", "empty")
                    .build(),
            )
            .get()
            .build()
        val text = client.newCall(request).awaitSuccess().use { it.body.string() }
        val buvid = text.parseAs<BuvidDto>().data
        prefs.edit()
            .putString(BUVID3_PREF, buvid.buvid3)
            .putString(BUVID4_PREF, buvid.buvid4)
            .apply()
        buvid.buvid3
    }

    companion object {
        private const val PREFS_NAME = "bilibili_manga_builtin"
        private const val PAGE_SIZE = 15
        private const val BUVID_URL = "https://api.bilibili.com/x/frontend/finger/spi"
        private const val DATA_SN = "1E74C20E5720FBF3BB351965D7A9DFC1"
        private const val BUVID3_PREF = "buvid3"
        private const val BUVID4_PREF = "buvid4"
        private const val M2_SEED_PREF = "m2Seed"
        private const val SHOW_LOCKED_PREF = "showLockedChapters"
        // webp: every decoder in the host reads it; avif does not guarantee that.
        private const val IMAGE_QUALITY_DEFAULT = "@1100w.webp"

        // A desktop Chrome the site's client hints and fetch metadata match.
        private const val CHROME_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

        private val JSON_MEDIA_TYPE = "application/json".toMediaType()

        private val JSON = Json { ignoreUnknownKeys = true }

        private val JsonNull = Json.parseToJsonElement("null")

        private inline fun <reified T> String.parseAs(): T = JSON.decodeFromString(this)

        private inline fun <reified T> JsonElement.parseAs(): T = JSON.decodeFromJsonElement(this)

        private inline fun <reified T> T.toJsonString(): String = JSON.encodeToString(this)
    }
}

private class OrderFilter : Filter.Select<String>("排序", arrayOf("热度", "最新"))

/**
 * Built-in extension entry for the bilibili manga sources: registered by the
 * registry on every reload so the sources exist without an installed APK.
 */
object BilibiliBuiltin {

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
            name = "哔哩哔哩漫画",
            versionName = "1.6.1",
            versionCode = 1,
            libVersion = 1.6,
            lang = "zh",
            contentWarning = 0,
            sources = listOf(
                BilibiliMangaSource("哔哩漫画"),
                BilibiliMangaSource("bilibili漫画"),
            ),
            signatures = emptyList(),
            apkFile = java.io.File(context.filesDir, "builtin-$PKG.apk"),
        )
    }

    private const val PKG = "app.aether.builtin.bilibilimanga"
}
