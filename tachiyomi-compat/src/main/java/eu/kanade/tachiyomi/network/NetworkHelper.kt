package eu.kanade.tachiyomi.network

/*
 * Compact host-side NetworkHelper for the Tachiyomi extension ABI.
 * Extensions obtain it via `by injectLazy()` (uy.kohesive.injekt); the Aether
 * TachiyomiExtensionRegistry registers the singleton instance at startup.
 * Member surface matches what real extensions reference: client / cloudflareClient.
 */

import android.content.Context
import okhttp3.OkHttpClient

class NetworkHelper(context: Context) {

    /** Main HTTP client used by extensions (backed by the host's client). */
    val client: OkHttpClient = TachiyomiHttp.client

    /**
     * Client for requests that may hit Cloudflare-protected hosts. Same as [client]
     * here: the host pipeline (cookies, UA, WebView challenge handling) is applied
     * to both.
     */
    val cloudflareClient: OkHttpClient = TachiyomiHttp.cloudflareClient

    /** Host application context (some extensions read cache dirs / UA). */
    val context: Context = context.applicationContext

    /**
     * Default User-Agent used by [eu.kanade.tachiyomi.source.online.HttpSource]
     * when a request carries none.
     */
    fun defaultUserAgentProvider(): String = DEFAULT_USER_AGENT

    companion object {
        const val DEFAULT_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 " +
                "(KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
    }
}

/**
 * Hook the host wires its OkHttp stack through. Assign before loading extensions.
 */
object TachiyomiHttp {
    @Volatile
    lateinit var client: OkHttpClient

    @Volatile
    lateinit var cloudflareClient: OkHttpClient

    fun ensureInitialized(default: OkHttpClient) {
        if (!this::client.isInitialized) client = default
        if (!this::cloudflareClient.isInitialized) cloudflareClient = client
    }

    /**
     * Host-provided interactive Cloudflare solver. Suspends until the user
     * passes the challenge (or it fails); returns true when the request can be
     * retried with fresh clearance cookies. Assigned by the host at startup.
     */
    @Volatile
    var cloudflareSolver: (suspend (url: String, headers: okhttp3.Headers) -> Boolean)? = null
}
