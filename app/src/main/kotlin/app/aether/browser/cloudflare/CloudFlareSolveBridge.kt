package app.aether.browser.cloudflare

import android.app.Application
import android.content.Intent
import app.aether.core.exceptions.CloudFlareProtectedException
import app.aether.core.nav.AppRouter
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.Headers

/**
 * Bridges the Tachiyomi-extension network chain to the interactive CloudFlare
 * activity. The extension-side interceptor blocks its dispatcher thread while
 * this launches [CloudFlareActivity] and waits for the check result, then the
 * request is retried with the fresh clearance cookies.
 */
object CloudFlareSolveBridge {

    private const val SOLVE_TIMEOUT_MS = 5 * 60 * 1000L

    @Volatile
    private var pending: CompletableDeferred<Boolean>? = null

    /** Called from [CloudFlareActivity.finish] with the outcome of the check. */
    fun notifyResult(solved: Boolean) {
        pending?.complete(solved)
    }

    suspend fun solve(app: Application, url: String, headers: Headers): Boolean {
        val deferred = CompletableDeferred<Boolean>()
        pending = deferred
        val input = CloudFlareProtectedException(url, null, headers)
        val intent = AppRouter.cloudFlareResolveIntent(app, input)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { app.startActivity(intent) }
            .onFailure {
                deferred.complete(false)
                return false
            }
        val result = withTimeoutOrNull(SOLVE_TIMEOUT_MS) { deferred.await() } ?: false
        pending = null
        return result
    }
}
