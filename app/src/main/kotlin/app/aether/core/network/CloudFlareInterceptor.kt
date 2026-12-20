package app.aether.core.network

import okhttp3.Interceptor
import okhttp3.Response
import okio.IOException
import app.aether.core.exceptions.CloudFlareBlockedException
import app.aether.core.exceptions.CloudFlareProtectedException
import app.aether.core.model.MangaSource
import app.aether.parsers.model.MangaSource
import app.aether.parsers.network.CloudFlareHelper

class CloudFlareInterceptor : Interceptor {

	override fun intercept(chain: Interceptor.Chain): Response {
		val request = chain.request()
		// Coil image requests (covers/thumbnails) carry the source as the
		// X-Manga-Source header (MangaSourceHeaderInterceptor) rather than an
		// OkHttp tag; without this fallback their CloudFlare exceptions landed
		// on UnknownMangaSource and CaptchaHandler dropped them silently,
		// leaving thumbnails stuck on the error placeholder with no way to
		// trigger verification.
		val source = request.tag(MangaSource::class.java)
			?: request.header(CommonHeaders.MANGA_SOURCE)?.let { MangaSource(it) }
		val response = chain.proceed(request)
		return when (CloudFlareHelper.checkResponseForProtection(response)) {
			CloudFlareHelper.PROTECTION_BLOCKED -> response.closeThrowing(
				CloudFlareBlockedException(
					url = request.url.toString(),
					source = source,
				),
			)

			CloudFlareHelper.PROTECTION_CAPTCHA -> response.closeThrowing(
				CloudFlareProtectedException(
					url = request.url.toString(),
					source = source,
					headers = request.headers,
				),
			)

			else -> response
		}
	}

	private fun Response.closeThrowing(error: IOException): Nothing {
		try {
			close()
		} catch (e: Exception) {
			error.addSuppressed(e)
		}
		throw error
	}
}
