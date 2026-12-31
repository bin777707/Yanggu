package app.aether.core.image

import coil3.intercept.Interceptor
import coil3.network.httpHeaders
import coil3.request.ImageResult
import app.aether.core.model.unwrap
import app.aether.core.network.CommonHeaders
import app.aether.core.util.ext.mangaSourceKey
import app.aether.parsers.model.MangaParserSource

class MangaSourceHeaderInterceptor : Interceptor {

	override suspend fun intercept(chain: Interceptor.Chain): ImageResult {
		val unwrapped = chain.request.extras[mangaSourceKey]?.unwrap() ?: return chain.proceed()
		val sourceName = when (unwrapped) {
			is MangaParserSource -> unwrapped.name
			is app.aether.compat.tachiyomi.TachiyomiMangaSource -> unwrapped.name
			else -> return chain.proceed()
		}
		val request = chain.request
		val newHeaders = request.httpHeaders.newBuilder()
			.set(CommonHeaders.MANGA_SOURCE, sourceName)
			.build()
		val newRequest = request.newBuilder()
			.httpHeaders(newHeaders)
			.build()
		return chain.withRequest(newRequest).proceed()
	}
}
