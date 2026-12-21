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
 * Delay before a directly-reachable target is declared passed: long enough
 * for a challenge redirect (or the challenge script bootstrap) to show up,
 * short enough that a plain load resolves the check quickly.
 */
private const val REACHABLE_PASS_DELAY_MS = 2_000L

/** Paths that only ever appear on an interactive Cloudflare challenge page. */
private val CHALLENGE_ASSET_PATHS = listOf(
	"/cdn-cgi/challenge-platform/",
	"/cdn-cgi/captcha/",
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

	/** Set when the page pulls challenge assets — proof a challenge is (or was) present. */
	@Volatile
	private var sawChallengeScript = false

	private val mainHandler = Handler(Looper.getMainLooper())
	private var pendingReachablePass: Runnable? = null

	override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
		super.onPageStarted(view, url, favicon)
		navigations++
		// A new navigation invalidates a pending "reached directly" pass.
		pendingReachablePass?.let {
			mainHandler.removeCallbacks(it)
			pendingReachablePass = null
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
		scheduleReachablePassCheck(webView, url)
	}

	override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
		if (request?.url?.toString()?.let { isChallengeAsset(it) } == true) {
			sawChallengeScript = true
		}
		return super.shouldInterceptRequest(view, request)
	}

	@Deprecated("Deprecated in Java")
	override fun shouldInterceptRequest(view: WebView?, url: String?): WebResourceResponse? {
		if (url != null && isChallengeAsset(url)) {
			sawChallengeScript = true
		}
		return super.shouldInterceptRequest(view, url)
	}

	fun reset() {
		counter = 0
		navigations = 0
		sawChallengeScript = false
		pendingReachablePass?.let {
			mainHandler.removeCallbacks(it)
			pendingReachablePass = null
		}
	}

	/**
	 * The verifier is not a dead end when the target loads straight through:
	 * no challenge assets, no redirect loop, no clearance change. That means
	 * the URL is reachable in the browser stack (cookies collected along the
	 * way are shared with OkHttp) — pass the check so the caller retries
	 * instead of stalling the user on a "verification" screen that already
	 * shows the working page. Any challenge navigation or challenge asset
	 * cancels the pending pass, so real challenges still run the full flow.
	 */
	private fun scheduleReachablePassCheck(webView: WebView, url: String?) {
		if (url != targetUrl) return
		if (pendingReachablePass != null) return
		val runnable = Runnable {
			pendingReachablePass = null
			if (navigations == 1 && !sawChallengeScript && webView.url == targetUrl) {
				callback.onCheckPassed()
			}
		}
		pendingReachablePass = runnable
		mainHandler.postDelayed(runnable, REACHABLE_PASS_DELAY_MS)
	}

	private fun isChallengeAsset(url: String): Boolean =
		CHALLENGE_ASSET_PATHS.any { url.contains(it) }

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
