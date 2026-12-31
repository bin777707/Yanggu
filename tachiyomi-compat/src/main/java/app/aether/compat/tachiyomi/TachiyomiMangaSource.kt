package app.aether.compat.tachiyomi

/*
 * Dynamic MangaSource identity for a source provided by an installed Tachiyomi
 * extension. Persisted as "ext:<pkg>/<sourceId>" — the same scheme used for
 * ExternalMangaSource's "content:pkg/authority" names.
 */

import app.aether.parsers.model.MangaSource

data class TachiyomiMangaSource(
    val pkg: String,
    val sourceId: Long,
    val sourceName: String,
    val locale: String,
    /** 0 = safe, 1 = mixed, 2 = nsfw (from extension metadata) */
    val contentWarning: Int = 0,
) : MangaSource {

    override val name: String
        get() = "$PREFIX$pkg/$sourceId"

    companion object {
        const val PREFIX = "ext:"

        fun parse(name: String): TachiyomiMangaSource? {
            if (!name.startsWith(PREFIX)) return null
            val body = name.substring(PREFIX.length)
            val slash = body.lastIndexOf('/')
            if (slash <= 0 || slash == body.lastIndex) return null
            val pkg = body.substring(0, slash)
            val id = body.substring(slash + 1).toLongOrNull() ?: return null
            // Display metadata is resolved from the registry; parse keeps identity only.
            return TachiyomiMangaSource(pkg = pkg, sourceId = id, sourceName = "", locale = "")
        }
    }
}
