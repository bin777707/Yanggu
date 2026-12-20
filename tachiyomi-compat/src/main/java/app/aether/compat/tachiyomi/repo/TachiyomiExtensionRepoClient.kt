package app.aether.compat.tachiyomi.repo

/*
 * Client for Tachiyomi extension repositories (Keiyoushi-style index files).
 * Two index shapes are accepted:
 *  - legacy: a bare JSON array [{name, pkg, apk, lang, nsfw}, ...]
 *    (the "index.min.json" era; many self-hosted repos still serve it)
 *  - current Keiyoushi "index.json": {name, extensionList: {extensions:
 *    [{name, packageName, resources: {apkUrl}, sources: [{language}],
 *    contentWarning, ...}]}}
 *
 * The repo may be given as the bare repository URL, a github.com web link, or a
 * direct index.json / index.min.json / index.pb link (.pb is rewritten to the
 * JSON equivalent beside it; protobuf is not supported).
 */

import eu.kanade.tachiyomi.network.awaitSuccess
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File

@Serializable
data class TachiyomiExtensionIndexEntry(
    val name: String = "",
    val pkg: String = "",
    val apk: String = "",
    val lang: String = "all",
    val nsfw: Int = 0,
)

object TachiyomiExtensionRepoClient {

    private val json = Json { ignoreUnknownKeys = true }

    private val GITHUB_WEB = Regex(
        """^https?://(?:www\.)?github\.com/([^/]+)/([^/]+)(?:/(?:raw|blob|tree)/([^/]+)(/.*)?)?$""",
    )

    /**
     * Accepts a repo root URL, a github.com web link, or a direct index link and
     * returns the candidate index URLs to try, best first. Tries both index.json
     * and index.min.json because upstream repos differ (Keiyoushi retired
     * index.min.json in favour of index.json).
     */
    fun normalizeIndexUrl(input: String): List<String> {
        var url = input.trim().trimEnd('/')
        if (url.isEmpty()) return emptyList()

        // github.com web links → raw.githubusercontent.com
        GITHUB_WEB.matchEntire(url)?.let { m ->
            val (owner, repo, branch, path) = m.destructured
            url = "https://raw.githubusercontent.com/$owner/$repo/${branch.ifEmpty { "repo" }}${path.orEmpty()}"
        }

        // index.pb (protobuf) → the JSON equivalent sits beside it.
        if (url.endsWith(".pb")) url = url.removeSuffix(".pb") + ".json"

        return when {
            url.endsWith("index.min.json") ->
                listOf(url, url.removeSuffix("index.min.json") + "index.json")

            url.endsWith("index.json") ->
                listOf(url, url.removeSuffix("index.json") + "index.min.json")

            url.endsWith(".json") -> listOf(url)

            else -> listOf("$url/index.json", "$url/index.min.json")
        }
    }

    suspend fun fetchIndex(client: OkHttpClient, repoUrl: String): List<TachiyomiExtensionIndexEntry> {
        val candidates = normalizeIndexUrl(repoUrl)
        if (candidates.isEmpty()) error("Empty repository URL")
        var lastError: Exception? = null
        for (indexUrl in candidates) {
            try {
                val body = client.newCall(Request.Builder().url(indexUrl).build())
                    .awaitSuccess()
                    .use { response -> response.body.string() }
                return parseIndex(body, indexUrl)
            } catch (e: Exception) {
                // Candidate failed (404, bad body, …); try the sibling index name.
                lastError = e
            }
        }
        throw lastError ?: IllegalStateException("No index URL to try")
    }

    private fun parseIndex(body: String, indexUrl: String): List<TachiyomiExtensionIndexEntry> {
        val root = json.parseToJsonElement(body)
        val elements: List<JsonObject> = when (root) {
            // legacy bare array, or {"extensions": [...]} / {"extensionList": {"extensions": [...]}}
            is JsonArray -> root.filterIsInstance<JsonObject>()

            is JsonObject -> {
                val nested = (root["extensionList"] as? JsonObject)?.get("extensions")
                val list = nested ?: root["extensions"]
                (list as? JsonArray)?.filterIsInstance<JsonObject>()
                    ?: error("Unrecognised index format")
            }

            else -> error("Unrecognised index format")
        }
        return elements
            .map { parseEntry(it, indexUrl) }
            .filter { it.pkg.isNotEmpty() && it.apk.isNotEmpty() }
            .sortedBy { it.name.lowercase() }
    }

    /** Maps one entry from either index shape onto [TachiyomiExtensionIndexEntry]. */
    private fun parseEntry(o: JsonObject, indexUrl: String): TachiyomiExtensionIndexEntry {
        val pkg = o.str("packageName").ifEmpty { o.str("pkg") }
        val apkRaw = (o["resources"] as? JsonObject)?.str("apkUrl").orEmpty().ifEmpty { o.str("apk") }
        val languages = (o["sources"] as? JsonArray)
            ?.filterIsInstance<JsonObject>()
            ?.mapNotNull { it.str("language").takeIf { l -> l.isNotBlank() } }
            .orEmpty()
            .toSet()
        val lang = o.str("lang").ifEmpty { languages.singleOrNull() ?: "all" }
        val nsfw = if ("nsfw" in o) {
            o.str("nsfw").toIntOrNull() ?: 0
        } else {
            when {
                o.str("contentWarning").contains("NSFW", true) -> 2
                o.str("contentWarning").contains("MIXED", true) -> 1
                else -> 0
            }
        }
        return TachiyomiExtensionIndexEntry(
            name = o.str("name"),
            pkg = pkg,
            apk = resolveUrl(indexUrl, apkRaw),
            lang = lang,
            nsfw = nsfw,
        )
    }

    /** Absolute URLs pass through; relative ones resolve against the index location. */
    private fun resolveUrl(base: String, ref: String): String = when {
        ref.isEmpty() -> ""
        ref.startsWith("http://") || ref.startsWith("https://") -> ref
        else -> base.substringBeforeLast('/') + "/" + ref.removePrefix("/")
    }

    private fun JsonObject.str(key: String): String =
        (this[key] as? JsonPrimitive)?.contentOrNull.orEmpty()

    /** Downloads an extension APK to [target]; caller installs it via the loader. */
    suspend fun downloadApk(client: OkHttpClient, apkUrl: String, target: File) {
        val request = Request.Builder().url(apkUrl).build()
        client.newCall(request).awaitSuccess().use { response ->
            val bytes = response.body.bytes()
            target.parentFile?.mkdirs()
            target.writeBytes(bytes)
        }
    }
}
