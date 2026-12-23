package app.aether.compat.tachiyomi.builtin

/*
 * HTML parsing for the built-in baozimh source (appcn.baozimh.com/baozimhapp),
 * ported line-for-line from the open-source MangaDock extension (Baozimh.java):
 * legacy JS-message lists first, anchor/card fallbacks, cover and chapter
 * helpers included.
 */

import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import java.util.Locale
import java.util.regex.Pattern

internal object BaozimhParser {

    private val COMIC_MSG = Pattern.compile("""\['comic',\s*'([^']+)'\]""")
    private val CHAPTER_MSG = Pattern.compile("""\['chapter',\s*'([^']+)',\s*(\d+),\s*(\d+)\]""")
    private val TITLE_ATTR = Pattern.compile("""title="([^"]*)"""")
    private val DATA_SRC = Pattern.compile("""data-src="([^"]+)"""")
    private val CARD = Pattern.compile(
        """<a\b(?=[^>]*\bhref="(/comic/(?!chapter/)[^"]+)")(?=[^>]*\btitle="([^"]*)")[^>]*>""",
        Pattern.CASE_INSENSITIVE,
    )
    private val H1_TITLE = Pattern.compile("""<h1[^>]*comics-detail__title[^>]*>(.*?)</h1>""", Pattern.DOTALL or Pattern.CASE_INSENSITIVE)
    private val TITLE_CLASS = Pattern.compile("""class="[^"]*comics-detail__title[^"]*"[^>]*>(.*?)</""", Pattern.DOTALL or Pattern.CASE_INSENSITIVE)
    private val BOOK_NAME = Pattern.compile("""<meta[^>]+property="og:novel:book_name"[^>]+content="([^"]*)"""", Pattern.CASE_INSENSITIVE)
    private val AUTHOR = Pattern.compile("""class="[^"]*comics-detail__author[^"]*"[^>]*>(.*?)</""", Pattern.DOTALL or Pattern.CASE_INSENSITIVE)
    private val DESC = Pattern.compile("""class="[^"]*comics-detail__desc[^"]*"[^>]*>(.*?)</p>""", Pattern.DOTALL or Pattern.CASE_INSENSITIVE)
    private val META_DESC = Pattern.compile("""<meta[^>]+name="description"[^>]+content="([^"]*)"""", Pattern.CASE_INSENSITIVE)
    private val OG_STATUS = Pattern.compile("""<meta[^>]+property="og:novel:status"[^>]+content="([^"]*)"""", Pattern.CASE_INSENSITIVE)
    private val OG_IMAGE = Pattern.compile("""<meta[^>]+(?:property|name)="og:image"[^>]+content="([^"]*)"""", Pattern.CASE_INSENSITIVE)
    private val TAG = Pattern.compile("""<span[^>]*class="[^"]*\btag\b[^"]*"[^>]*>(.*?)</span>""", Pattern.DOTALL or Pattern.CASE_INSENSITIVE)
    private val MEDIA = Pattern.compile("""<(?:amp-img|img)\b[^>]*\bsrc="([^"]+)"[^>]*>""", Pattern.CASE_INSENSITIVE)
    private val BG_COVER = Pattern.compile("""de-info__bg"[^>]*style="[^']*url\('([^']+)'\)""", Pattern.CASE_INSENSITIVE)
    private val CHAPTER_LINK = Pattern.compile(
        """comic_id=([^&"']+)&(?:amp;)?section_slot=(\d+)&(?:amp;)?chapter_slot=(\d+)"[^>]*>[\s\S]{0,400}?<span[^>]*>([^<]*)</span>""",
        Pattern.CASE_INSENSITIVE,
    )
    private val SPAN_TEXT = Pattern.compile("""<span[^>]*>([^<]{1,80})</span>""")
    private val IMG_TAG = Pattern.compile("""<img\b[^>]*>""", Pattern.CASE_INSENSITIVE)
    private val IMG_OR_AMP = Pattern.compile("""<(?:img|amp-img)\b[^>]*>""", Pattern.CASE_INSENSITIVE)
    private val PLACEHOLDER_MARKERS = listOf(
        "default_cover", "apple-icon", "/logo", "social_home", "/pwa-",
        "loading", "placeholder", "blank.gif", "transparent.gif", "spacer",
    )
    private val DIGITS = Pattern.compile("""(\d+(?:\.\d+)?)""")
    private val CHINESE_CHAPTER = Pattern.compile("""第([零〇一二三四五六七八九十百两兩]{1,6})[话話]""")
    private val CHINESE_CHAPTER_RE = Regex("""第([零〇一二三四五六七八九十百两兩]{1,6})[话話]""")
    private val CHAPTER_NUM = Pattern.compile("""第\s*(\d+(?:\.\d+)?)\s*[话話]""")
    private val LEADING_NUM = Pattern.compile("""^\s*(\d+(?:\.\d+)?)""")

    fun parseDetails(html: String): SManga {
        val manga = SManga.create()
        val title = firstNonBlank(
            stripTags(first(H1_TITLE, html)),
            stripTags(first(TITLE_CLASS, html)),
            first(BOOK_NAME, html),
        )
        if (title.isNotEmpty()) manga.title = title
        val author = stripTags(first(AUTHOR, html))
        if (author.isNotEmpty()) manga.author = author
        val description = firstNonBlank(stripTags(first(DESC, html)), first(META_DESC, html))
        if (description.isNotEmpty()) manga.description = description
        val cover = coverUrl(html)
        if (cover.isNotEmpty()) manga.thumbnail_url = cover
        val genres = genres(html)
        if (genres.isNotEmpty()) manga.genre = genres
        manga.status = status("${first(OG_STATUS, html)} $genres")
        manga.initialized = true
        return manga
    }

    fun parseChapters(html: String): List<SChapter> {
        // Pages can carry BOTH forms (inline JS calls for older sections,
        // anchor links for newer ones); taking only the first non-empty set
        // dropped the other half. Merge by url, ascending.
        val merged = LinkedHashMap<String, SChapter>()
        for (chapter in parseLegacyChapters(html)) merged[chapter.url] = chapter
        for (chapter in parseAnchorChapters(html)) merged.putIfAbsent(chapter.url, chapter)
        return merged.values.sortedWith(compareBy({ it.chapter_number }, { it.url }))
    }

    fun parseMangaList(html: String): List<SManga> {
        parseLegacyMangaList(html).let { if (it.isNotEmpty()) return it }
        val cards = mutableListOf<SManga>()
        val seen = LinkedHashMap<String, Boolean>()
        val matcher = CARD.matcher(html)
        while (matcher.find()) {
            val path = unescape(matcher.group(1))
            if (path.isEmpty() || seen.containsKey(path)) continue
            seen[path] = true
            var title = unescape(matcher.group(2))
            if (title.isEmpty()) title = path.substring(path.lastIndexOf('/') + 1)
            val window = html.substring(matcher.end(), minOf(html.length, matcher.end() + 1200))
            var cover = firstUsable(DATA_SRC, window)
            if (cover.isEmpty()) cover = firstUsable(MEDIA, window)
            val manga = SManga.create()
            manga.title = title
            manga.url = path
            if (cover.isNotEmpty()) manga.thumbnail_url = cover
            cards.add(manga)
        }
        return cards
    }

    fun parsePages(html: String): List<Pair<String, String>> {
        val pages = mutableListOf<Pair<String, String>>()
        val seen = LinkedHashSet<String>()
        // Chapter bodies may use <img> or <amp-img>; scan both in document
        // order and drop duplicates (recommendation widgets repeat urls).
        val images = IMG_OR_AMP.matcher(html)
        while (images.find()) {
            val tag = images.group()
            var url = unescape(attr(tag, "data-src"))
            if (url.isEmpty()) url = unescape(attr(tag, "src"))
            if (!isPageImage(tag, url) || !seen.add(url)) continue
            pages.add(url to url)
        }
        return pages
    }

    // ------------------------------------------------------------ list internals

    private fun parseLegacyMangaList(html: String): List<SManga> {
        val mangas = mutableListOf<SManga>()
        val seen = LinkedHashMap<String, Boolean>()
        val matcher = COMIC_MSG.matcher(html)
        while (matcher.find()) {
            val slug = matcher.group(1)
            if (slug.isNullOrEmpty() || seen.containsKey(slug)) continue
            seen[slug] = true
            val window = html.substring(matcher.end(), minOf(html.length, matcher.end() + 900))
            var title = unescape(first(TITLE_ATTR, window))
            val cover = firstUsable(DATA_SRC, window)
            if (title.isEmpty()) title = slug
            val manga = SManga.create()
            manga.title = title
            manga.url = "/comic/$slug"
            if (cover.isNotEmpty()) manga.thumbnail_url = cover
            mangas.add(manga)
        }
        return mangas
    }

    private class ChapterRef(
        val comicId: String,
        val section: Int,
        val chapter: Int,
        var label: String,
        var global: Int = 0,
        var number: Double = 0.0,
    )

    private fun parseLegacyChapters(html: String): List<SChapter> {
        val chapters = LinkedHashMap<String, ChapterRef>()
        val matcher = CHAPTER_MSG.matcher(html)
        while (matcher.find()) {
            val comicId = matcher.group(1)
            val section = matcher.group(2).toInt()
            val chapter = matcher.group(3).toInt()
            val key = "${section}_$chapter"
            if (chapters.containsKey(key)) continue
            var next = html.indexOf("['chapter'", matcher.end())
            var end = minOf(html.length, matcher.end() + 600)
            if (next in 1 until end) end = next
            var label = unescape(stripTags(first(SPAN_TEXT, html.substring(matcher.end(), end)))).trim()
            if (label.isEmpty()) label = "第${chapter}话"
            chapters[key] = ChapterRef(comicId, section, chapter, label)
        }
        val ordered = chapters.values.toMutableList()
        ordered.sortWith(compareBy({ it.section }, { it.chapter }))
        numberLegacyChapters(ordered)
        ordered.sortWith(
            compareBy<ChapterRef> { it.number }
                .thenBy { it.section }
                .thenBy { it.chapter },
        )
        return toChapters(ordered, slotInUrl = false)
    }

    private fun numberLegacyChapters(chapters: MutableList<ChapterRef>) {
        var max = 0.0
        var useGlobal = false
        for ((i, chapter) in chapters.withIndex()) {
            chapter.global = i + 1
            chapter.label = normalizeChapterLabel(chapter.label)
            val extracted = extractNumber(chapter.label)
            when {
                extracted < 0 -> useGlobal = true
                extracted <= 1.5 && max >= 5 -> useGlobal = true
                else -> max = maxOf(max, extracted)
            }
            if (useGlobal) {
                chapter.label = "第${chapter.global}话 ${chapter.label}"
                chapter.number = chapter.global.toDouble()
            } else {
                chapter.number = extracted
            }
        }
    }

    private fun parseAnchorChapters(html: String): List<SChapter> {
        val chapters = LinkedHashMap<String, ChapterRef>()
        val matcher = CHAPTER_LINK.matcher(html)
        while (matcher.find()) {
            val comicId = unescape(matcher.group(1))
            val section = matcher.group(2).toInt()
            val slot = matcher.group(3).toInt()
            val key = "$comicId/${section}_$slot"
            if (chapters.containsKey(key)) continue
            var label = unescape(matcher.group(4)).trim()
            if (label.isEmpty()) label = "第${slot + 1}话"
            val ref = ChapterRef(comicId, section, slot, label)
            val extracted = extractNumber(label)
            ref.number = if (extracted >= 0) extracted else (slot + 1).toDouble()
            chapters[key] = ref
        }
        val ordered = chapters.values.toMutableList()
        ordered.sortWith(compareBy<ChapterRef> { it.section }.thenBy { it.chapter })
        return toChapters(ordered, slotInUrl = true)
    }

    private fun toChapters(chapters: List<ChapterRef>, slotInUrl: Boolean): List<SChapter> {
        val result = chapters.map { chapter ->
            SChapter.create().apply {
                name = chapter.label
                url = "/comic/chapter/${chapter.comicId}/${chapter.section}_${chapter.chapter}.html"
                chapter_number = if (slotInUrl) (chapter.chapter + 1).toFloat() else chapter.number.toFloat()
            }
        }.toMutableList()
        if (slotInUrl) {
            result.sortWith(compareBy { it.chapter_number })
        }
        return result
    }

    // ----------------------------------------------------------- cover/helpers

    private fun coverUrl(html: String): String {
        var start = html.indexOf("""class="comics-detail"""")
        if (start < 0) start = html.indexOf("""class="de-info""")
        val fromDetail = if (start < 0) "" else firstUsable(MEDIA, html.substring(start))
        if (fromDetail.isNotEmpty()) return fromDetail
        val fromBackground = firstUsable(BG_COVER, html)
        if (fromBackground.isNotEmpty()) return fromBackground
        return firstUsable(OG_IMAGE, html)
    }

    private fun firstUsable(pattern: Pattern, html: String): String {
        val matcher = pattern.matcher(html)
        while (matcher.find()) {
            val url = unescape(matcher.group(1))
            if (isCover(url)) return url
        }
        return ""
    }

    private fun isCover(url: String): Boolean {
        if (url.isEmpty()) return false
        val lower = url.lowercase(Locale.US)
        if (!lower.startsWith("http://") && !lower.startsWith("https://")) return false
        return !lower.contains("default_cover") &&
            !lower.contains("apple-icon") &&
            !lower.contains("/logo") &&
            !lower.contains("social_home") &&
            !lower.contains("/pwa-")
    }

    private fun genres(html: String): String {
        val genres = mutableListOf<String>()
        val matcher = TAG.matcher(html)
        while (matcher.find()) {
            val text = unescape(stripTags(matcher.group(1)))
            if (text.isEmpty() || isStatus(text) || text in genres) continue
            genres.add(text)
        }
        return genres.joinToString(", ")
    }

    private fun isStatus(text: String): Boolean =
        listOf("连载", "連載", "完结", "完結", "已完").any { it in text }

    private fun status(text: String): Int = when {
        listOf("完结", "完結", "已完").any { it in text } -> SManga.COMPLETED
        listOf("连载", "連載").any { it in text } -> SManga.ONGOING
        else -> SManga.UNKNOWN
    }

    fun absolute(url: String?): String = when {
        url.isNullOrEmpty() -> BASE_URL
        url.startsWith("http://") || url.startsWith("https://") -> url
        url.startsWith("/") -> BASE_URL + url
        else -> "$BASE_URL/$url"
    }

    private fun extractNumber(text: String?): Double {
        if (text.isNullOrEmpty()) return -1.0
        CHAPTER_NUM.matcher(text).let { if (it.find()) return it.group(1).toDouble() }
        LEADING_NUM.matcher(text).let { if (it.find()) return it.group(1).toDouble() }
        return -1.0
    }

    private fun normalizeChapterLabel(text: String?): String {
        if (text.isNullOrEmpty() || DIGITS.matcher(text).find()) return text.orEmpty()
        return CHINESE_CHAPTER_RE.replace(text) { m ->
            "第${chineseToNumber(m.groupValues[1])}话"
        }
    }

    private fun chineseToNumber(text: String): String {
        var total = 0
        var current = 0
        for (c in text) {
            val d = digit(c)
            if (d >= 0) {
                current = d
                continue
            }
            val unit = when (c) {
                '百' -> 100
                '十' -> 10
                else -> 0
            }
            if (unit == 0) continue
            if (current == 0) current = 1
            total += current * unit
            current = 0
        }
        return (total + current).toString()
    }

    private fun digit(c: Char): Int = when (c) {
        '零', '〇' -> 0
        '一' -> 1
        '二', '两', '兩' -> 2
        '三' -> 3
        '四' -> 4
        '五' -> 5
        '六' -> 6
        '七' -> 7
        '八' -> 8
        '九' -> 9
        else -> -1
    }

    private fun firstNonBlank(vararg values: String): String {
        for (value in values) {
            val text = unescape(value)
            if (text.isNotEmpty()) return text
        }
        return ""
    }

    private fun first(pattern: Pattern, text: String): String {
        val matcher = pattern.matcher(text)
        return if (matcher.find()) matcher.group(1) ?: "" else ""
    }

    private fun attr(tag: String, name: String): String {
        val matcher = Pattern.compile("""$name="([^"]*)"""").matcher(tag)
        return if (matcher.find()) matcher.group(1) ?: "" else ""
    }

    private fun stripTags(text: String?): String {
        if (text == null) return ""
        return unescape(text.replace(Regex("<[^>]+>"), " ").replace(Regex("\\s+"), " ").trim())
    }

    fun unescape(text: String?): String {
        if (text.isNullOrEmpty()) return ""
        return text
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&nbsp;", " ")
            .replace("&amp;", "&")
            .trim()
    }

    private fun isPageImage(tag: String, url: String): Boolean {
        if (url.isEmpty()) return false
        val lower = url.lowercase(Locale.US)
        if (!lower.startsWith("http://") && !lower.startsWith("https://")) return false
        // Never treat chrome/placeholder art as a page.
        for (bad in PLACEHOLDER_MARKERS) {
            if (bad in lower) return false
        }
        return "comic-contain__item" in tag ||
            "/scomic/" in lower || "bzcdn" in lower || "baozicdn" in lower
    }

    const val BASE_URL = "https://appcn.baozimh.com/baozimhapp"
}
