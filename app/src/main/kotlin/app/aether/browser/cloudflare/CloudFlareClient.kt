package app.aether.browser.cloudflare

import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import app.aether.browser.BrowserClient
import app.aether.core.network.cookies.MutableCookieJar
import app.aether.core.network.webview.adblock.AdBlock
import app.aether.parsers.network.CloudFlareHelper

private const val LOOP_COUNTER = 3

/**
 * Delay before an image target is declared reachable: long enough for a
 * challenge redirect (or the challenge script bootstrap) to show up, short
 * enough that a direct image load resolves the check quickly.
 */
private const val IMAGE_PASS_DELAY_MS = 2_000L

private val IMAGE_EXTENSIONS = listOf(
	".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".avif", ".svg",
)

class CloudFlareClient(
	private val cookieJar: MutableCookieJar,
	private val callback: CloudFlareCallback,
	adBlock: AdBlock,
	private val targetUrl: String,
) : BrowserClient(callback, adBlock) {

	private val oldClearance = getClearance()
	private var counter = 0

	/** Main-frame navigations since [reset]; an interactive challenge always adds more than one. */
	@Volatile
	private var navigations = 0

	/** Set when the page pulls challenge assets from /cdn-cgi/ — proof a challenge is (or was) present. */
	@Volatile
	private var sawChallengeScript = false

	private val mainHandler = Handler(Looper.getMainLooper())
	private var pendingImagePass: Runnable? = null

	override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
		super.onPageStarted(view, url, favicon)
		navigations++
		// A new navigation invalidates a pending "image loaded directly" pass.
		pendingImagePass?.let {
			mainHandler.removeCallbacks(it)
			pendingImagePass = null
		}
		checkClearance()
	}

	override fun onPageCommitVisible(view: WebView, url: String) {
		super.onPageCommitVisible(view, url)
		callback.onPageLoaded()
	}

	override fun onPageFinished(webView: WebView, url: String) {
		super.onPageFinished(webView, url)
		callback.onPageLoaded()
		scheduleImagePassCheck(webView, url)
	}

	override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
		if (request?.url?.encodedPath?.startsWith("/cdn-cgi/") == true) {
			sawChallengeScript = true
		}
		return super.shouldInterceptRequest(view, request)
	}

	@Deprecated("Deprecated in Java")
	override fun shouldInterceptRequest(view: WebView?, url: String?): WebResourceResponse? {
		if (url != null && url.contains("/cdn-cgi/")) {
			sawChallengeScript = true
		}
		return super.shouldInterceptRequest(view, url)
	}

	fun reset() {
		counter = 0
		navigations = 0
		sawChallengeScript = false
		pendingImagePass?.let {
			mainHandler.removeCallbacks(it)
			pendingImagePass = null
		}
	}

	/**
	 * An image URL can never host an interactive challenge page. When the
	 * WebView loads the target directly (no redirect, no /cdn-cgi/ assets, no
	 * clearance change), the resource is reachable in the browser stack — pass
	 * the check so the caller retries instead of stalling the user on a
	 * "verification" screen that shows a plain picture.
	 */
	private fun scheduleImagePassCheck(webView: WebView, url: String?) {
		if (url != targetUrl || !isImageUrl(targetUrl)) return
		if (pendingImagePass != null) return
		val runnable = Runnable {
			pendingImagePass = null
			if (navigations == 1 && !sawChallengeScript && webView.url == targetUrl) {
				callback.onCheckPassed()
			}
		}
		pendingImagePass = runnable
		mainHandler.postDelayed(runnable, IMAGE_PASS_DELAY_MS)
	}

	private fun isImageUrl(url: String): Boolean {
		val path = url.substringBefore('?').substringBefore('#').lowercase()
		return IMAGE_EXTENSIONS.any { path.endsWith(it) }
	}

	private fun checkClearance() {
		val clearance = getClearance()
		if (clearance != null && clearance != oldClearance) {
			callback.onCheckPassed()
		} else {
			counter++
			if (counter >= LOOP_COUNTER) {
				reset()
				callback.onLoopDetected()
			}
		}
	}

	private fun getClearance() = CloudFlareHelper.getClearanceCookie(cookieJar, targetUrl)
}
