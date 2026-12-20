package eu.kanade.tachiyomi.network

/*
 * Host-side interceptors the Keiyoushi source runtime (KeiSource) requires on
 * the default client. It checks the chain by CLASS SIMPLE NAME:
 *   application interceptors must contain UncaughtExceptionInterceptor,
 *   UserAgentInterceptor and CloudflareInterceptor; network interceptors must
 *   contain neither IgnoreGzipInterceptor nor BrotliInterceptor. These live in
 *   the eu.kanade.tachiyomi.network package so type-based checks resolve too.
 */

import app.aether.parsers.network.CloudFlareHelper
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import java.io.IOException

/** Catches unexpected exceptions in the chain and rethrows them as IOException. */
class UncaughtExceptionInterceptor : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response = try {
        chain.proceed(chain.request())
    } catch (e: IOException) {
        throw e
    } catch (e: Throwable) {
        // Throwable, not Exception: extension code runs on okhttp dispatcher
        // threads where Errors (NoClassDefFoundError, UnsatisfiedLinkError, ...)
        // would otherwise kill the process. Wrap so callers see an IOException
        // and surface it as a normal fetch failure.
        throw IOException("Uncaught exception in the network chain: ${describe(e)}", e)
    }
}

/** Cause chain + throwing frame, so a copied error text pinpoints the failing class. */
fun describe(throwable: Throwable): String = buildString {
    var e: Throwable? = throwable
    var depth = 0
    while (e != null && depth < 5) {
        if (depth > 0) append(" <- ")
        append(e.javaClass.name)
        e.message?.let { append(": ").append(it) }
        e.stackTrace.firstOrNull()?.let { append(" @ ").append(it) }
        e = e.cause
        depth++
    }
}

/** Injects the default User-Agent when a request carries none. */
class UserAgentInterceptor(
    private val userAgent: String = NetworkHelper.DEFAULT_USER_AGENT,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        return chain.proceed(
            if (request.header("User-Agent") == null) {
                request.newBuilder().header("User-Agent", userAgent).build()
            } else {
                request
            },
        )
    }
}

/**
 * Solves Cloudflare challenges interactively. When a challenge page comes back,
 * the host's solver (a WebView activity, registered on [TachiyomiHttp]) is
 * invoked and the request is retried after clearance. Concurrent challenges
 * share one solve session; if solving fails, the challenge response is returned
 * so the host's outer interceptor can raise a resolvable error.
 */
class CloudflareInterceptor : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        repeat(MAX_SOLVES) {
            val response = chain.proceed(request)
            if (CloudFlareHelper.checkResponseForProtection(response) ==
                CloudFlareHelper.PROTECTION_NOT_DETECTED
            ) {
                return response
            }
            response.close()
            val solved = runBlocking {
                CloudflareSolveGate.solve(request.url.toString(), request.headers)
            }
            if (!solved) return chain.proceed(request)
        }
        return chain.proceed(request)
    }

    private companion object {
        const val MAX_SOLVES = 2
    }
}

/** Single-flight gate so parallel requests share one interactive solve session. */
internal object CloudflareSolveGate {
    private val mutex = Mutex()

    @Volatile
    private var lastSolvedAt = 0L

    suspend fun solve(url: String, headers: okhttp3.Headers): Boolean = mutex.withLock {
        // A sibling request may have just obtained clearance for the same host.
        if (System.currentTimeMillis() - lastSolvedAt < SOLVE_FRESHNESS_MS) return true
        val solved = TachiyomiHttp.cloudflareSolver?.invoke(url, headers) ?: false
        if (solved) lastSolvedAt = System.currentTimeMillis()
        solved
    }

    private const val SOLVE_FRESHNESS_MS = 10_000L
}

/** Adds the three interceptors the extension runtime expects on the default client. */
fun OkHttpClient.withTachiyomiHostInterceptors(): OkHttpClient = newBuilder()
    .addInterceptor(UncaughtExceptionInterceptor())
    .addInterceptor(UserAgentInterceptor())
    .addInterceptor(CloudflareInterceptor())
    .build()
