package app.aether.details.ui.pager.pages

import androidx.core.net.toUri
import coil3.ImageLoader
import coil3.decode.DataSource
import coil3.decode.ImageSource
import coil3.fetch.FetchResult
import coil3.fetch.Fetcher
import coil3.fetch.SourceFetchResult
import coil3.network.HttpException
import coil3.network.NetworkHeaders
import coil3.network.NetworkResponse
import coil3.network.NetworkResponseBody
import coil3.request.Options
import coil3.size.pxOrElse
import okhttp3.Headers
import okhttp3.OkHttpClient
import okhttp3.Response
import okio.FileSystem
import okio.Path.Companion.toOkioPath
import app.aether.core.model.LocalMangaSource
import app.aether.core.network.MangaHttpClient
import app.aether.core.network.imageproxy.ImageProxyInterceptor
import app.aether.core.parser.MangaRepository
import app.aether.core.util.MimeTypes
import app.aether.core.util.ext.fetch
import app.aether.core.util.ext.isLocalUri
import app.aether.core.util.ext.isNetworkUri
import app.aether.core.util.ext.toMimeTypeOrNull
import app.aether.local.data.LocalStorageCache
import app.aether.local.data.PageCache
import app.aether.parsers.model.MangaPage
import app.aether.parsers.util.mimeType
import app.aether.parsers.util.requireBody
import app.aether.parsers.util.runCatchingCancellable
import app.aether.reader.domain.PageLoader
import javax.inject.Inject

class MangaPageFetcher(
	private val okHttpClient: OkHttpClient,
	private val pagesCache: LocalStorageCache,
	private val options: Options,
	private val page: MangaPage,
	private val mangaRepositoryFactory: MangaRepository.Factory,
	private val imageProxyInterceptor: ImageProxyInterceptor,
	private val imageLoader: ImageLoader,
) : Fetcher {

	override suspend fun fetch(): FetchResult? {
		// Local pages must never resolve through a remote preview/URL. A leftover remote
		// preview (e.g. a bookmark made while reading online) is ignored for LOCAL pages;
		// only a local preview URI may be used.
		val preview = page.preview
		if (!preview.isNullOrEmpty() &&
			(page.source != LocalMangaSource || preview.toUri().isLocalUri()) &&
			isThumbnailRequest()
		) {
			runCatchingCancellable {
				imageLoader.fetch(checkNotNull(preview), options)
			}.onSuccess {
				return it
			}
		}
		val repo = mangaRepositoryFactory.create(page.source)
		val pageUrl = repo.getPageUrl(page)
		if (options.diskCachePolicy.readEnabled) {
			pagesCache[pageUrl]?.let { file ->
				return SourceFetchResult(
					source = ImageSource(file.toOkioPath(), options.fileSystem),
					mimeType = MimeTypes.getMimeTypeFromExtension(file.name)?.toString(),
					dataSource = DataSource.DISK,
				)
			}
		}
		return loadPage(pageUrl)
	}

	/**
	 * `page.preview` is a thumbnail. Grids and detail lists ask for small targets and may use it;
	 * full-screen surfaces (reader pages, page viewer) ask for the whole viewport and must
	 * resolve the ORIGINAL image instead of the thumbnail.
	 */
	private fun isThumbnailRequest(): Boolean {
		val width = options.size.width.pxOrElse { Int.MAX_VALUE }
		val height = options.size.height.pxOrElse { Int.MAX_VALUE }
		return maxOf(width, height) <= THUMBNAIL_MAX_PX
	}

	private suspend fun loadPage(pageUrl: String): FetchResult? = when {
		pageUrl.toUri().isNetworkUri() -> {
			// Hard isolation: a LOCAL page that somehow carries a network URL is a
			// data error, not something to fetch online.
			check(page.source != LocalMangaSource) { "Local page is missing a local file URL: $pageUrl" }
			fetchPage(pageUrl)
		}

		else -> imageLoader.fetch(pageUrl, options)
	}

	private suspend fun fetchPage(pageUrl: String): FetchResult {
		val request = PageLoader.createPageRequest(pageUrl, page.source)
		return imageProxyInterceptor.interceptPageRequest(request, okHttpClient).use { response ->
			if (!response.isSuccessful) {
				throw HttpException(response.toNetworkResponse())
			}
			val mimeType = response.mimeType?.toMimeTypeOrNull()
			val file = response.requireBody().use {
				pagesCache.set(pageUrl, it.source(), mimeType)
			}
			SourceFetchResult(
				source = ImageSource(file.toOkioPath(), FileSystem.SYSTEM),
				mimeType = mimeType?.toString(),
				dataSource = DataSource.NETWORK,
			)
		}
	}

	private fun Response.toNetworkResponse() = NetworkResponse(
		code = code,
		requestMillis = sentRequestAtMillis,
		responseMillis = receivedResponseAtMillis,
		headers = headers.toNetworkHeaders(),
		body = body?.source()?.let(::NetworkResponseBody),
		delegate = this,
	)

	private fun Headers.toNetworkHeaders(): NetworkHeaders {
		val headers = NetworkHeaders.Builder()
		for ((key, values) in this) {
			headers.add(key, values)
		}
		return headers.build()
	}

	private companion object {
		/** Requests at or below this many pixels are treated as thumbnail targets. */
		const val THUMBNAIL_MAX_PX = 640
	}

	class Factory @Inject constructor(
		@MangaHttpClient private val okHttpClient: OkHttpClient,
		@PageCache private val pagesCache: LocalStorageCache,
		private val mangaRepositoryFactory: MangaRepository.Factory,
		private val imageProxyInterceptor: ImageProxyInterceptor,
	) : Fetcher.Factory<MangaPage> {

		override fun create(data: MangaPage, options: Options, imageLoader: ImageLoader) = MangaPageFetcher(
			okHttpClient = okHttpClient,
			pagesCache = pagesCache,
			options = options,
			page = data,
			mangaRepositoryFactory = mangaRepositoryFactory,
			imageProxyInterceptor = imageProxyInterceptor,
			imageLoader = imageLoader,
		)
	}
}
