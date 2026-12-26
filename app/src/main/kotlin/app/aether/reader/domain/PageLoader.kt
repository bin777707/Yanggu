package app.aether.reader.domain

import android.content.Context
import android.graphics.Rect
import android.net.Uri
import androidx.annotation.AnyThread
import androidx.annotation.CheckResult
import androidx.collection.LongSparseArray
import androidx.collection.set
import androidx.core.net.toFile
import androidx.core.net.toUri
import coil3.BitmapImage
import coil3.Image
import coil3.ImageLoader
import coil3.memory.MemoryCache
import coil3.request.ImageRequest
import coil3.request.transformations
import coil3.toBitmap
import com.davemorrissey.labs.subscaleview.ImageSource
import dagger.hilt.android.ActivityRetainedLifecycle
import dagger.hilt.android.lifecycle.RetainedLifecycle
import dagger.hilt.android.scopes.ActivityRetainedScoped
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import okhttp3.OkHttpClient
import okhttp3.Request
import okio.source
import okio.use
import org.jetbrains.annotations.Blocking
import app.aether.core.LocalizedAppContext
import app.aether.core.model.LocalMangaSource
import app.aether.core.image.BitmapDecoderCompat
import app.aether.core.image.CbzArchiveCache
import app.aether.core.network.CommonHeaders
import app.aether.core.network.MangaHttpClient
import app.aether.core.network.imageproxy.ImageProxyInterceptor
import app.aether.core.parser.CachingMangaRepository
import app.aether.core.parser.MangaRepository
import app.aether.core.prefs.AppSettings
import app.aether.core.ui.image.TrimTransformation
import app.aether.core.util.FileSize
import app.aether.core.util.MimeTypes
import app.aether.core.util.ext.cancelChildrenAndJoin
import app.aether.core.util.ext.ensureRamAtLeast
import app.aether.core.util.ext.ensureSuccess
import app.aether.core.util.ext.getCompletionResultOrNull
import app.aether.core.util.ext.isFileUri
import app.aether.core.util.ext.isLocalUri
import app.aether.core.util.ext.isNotEmpty
import app.aether.core.util.ext.isPowerSaveMode
import app.aether.core.util.ext.isZipUri
import app.aether.core.util.ext.lifecycleScope
import app.aether.core.util.ext.mangaSourceExtra
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.ramAvailable
import app.aether.core.util.ext.toMimeType
import app.aether.core.util.ext.use
import app.aether.core.util.ext.withProgress
import app.aether.core.util.progress.ProgressDeferred
import app.aether.download.ui.worker.DownloadSlowdownDispatcher
import app.aether.local.data.LocalStorageCache
import app.aether.local.data.PageCache
import app.aether.parsers.model.MangaPage
import app.aether.parsers.model.MangaSource
import app.aether.parsers.util.requireBody
import app.aether.parsers.util.runCatchingCancellable
import app.aether.reader.ui.pager.ReaderPage
import java.io.File
import java.io.FileNotFoundException
import java.util.LinkedList
import java.util.concurrent.atomic.AtomicInteger
import javax.inject.Inject
import kotlin.coroutines.AbstractCoroutineContextElement
import kotlin.coroutines.CoroutineContext

@ActivityRetainedScoped
class PageLoader @Inject constructor(
	@LocalizedAppContext private val context: Context,
	lifecycle: ActivityRetainedLifecycle,
	@MangaHttpClient private val okHttp: OkHttpClient,
	@PageCache private val cache: LocalStorageCache,
	private val coil: ImageLoader,
	private val settings: AppSettings,
	private val mangaRepositoryFactory: MangaRepository.Factory,
	private val imageProxyInterceptor: ImageProxyInterceptor,
	private val downloadSlowdownDispatcher: DownloadSlowdownDispatcher,
) {

	val loaderScope = lifecycle.lifecycleScope + InternalErrorHandler() + Dispatchers.Default

	private val tasks = LongSparseArray<ProgressDeferred<Uri, Float>>()
	// High-performance mode doubles the concurrent fill so the 17-page buffer (8 up + 8 down
	// + current) keeps filling while the reader is being scrolled.
	private val semaphore by lazy { Semaphore(if (settings.isHighPerformanceMode) 6 else 3) }
	private val convertLock = Mutex()
	private val prefetchLock = Mutex()

	@Volatile
	private var repository: MangaRepository? = null
	private val prefetchQueue = LinkedList<MangaPage>()
	private val counter = AtomicInteger(0)
	private var prefetchQueueLimit = PREFETCH_LIMIT_DEFAULT // TODO adaptive
	private val edgeDetector = EdgeDetector(context)

	/** Reference-counted temp files of extracted CBZ pages. */
	private val tempFiles by lazy { TempPageFiles(pageTempDir) }

	private val pageTempDir: File by lazy<File> {
		File(context.cacheDir, PAGE_TEMP_DIR).apply {
			mkdirs()
			synchronized(Companion) {
				if (!isTempDirSwept) {
					// Files left by a previous process can not be referenced any more. Sweep only
					// once per process: another loader may still be using its files.
					listFiles()?.forEach { it.delete() }
					isTempDirSwept = true
				}
			}
		}
	}

	init {
		lifecycle.addOnClearedListener(object : RetainedLifecycle.OnClearedListener {
			override fun onCleared() {
				deleteAllTempPages()
			}
		})
	}

	fun isPrefetchApplicable(): Boolean {
		if (!settings.isPagesPreloadEnabled || context.isPowerSaveMode() || isLowRam()) {
			return false
		}
		val repo = repository ?: return false
		// Plain local pages and cached remote pages are cheap to prefetch. Compressed
		// archive entries are filtered out below rather than inflated and discarded.
		return repo is CachingMangaRepository || repo.source == LocalMangaSource
	}

	@AnyThread
	fun prefetch(pages: List<ReaderPage>) = loaderScope.launch {
		prefetchLock.withLock {
			for (page in pages.asReversed()) {
				if (synchronized(tasks) { tasks[page.id]?.isValid() == true }) {
					continue
				}
				val mangaPage = page.toMangaPage()
				// Inflating a cbz entry costs CPU/disk; normal mode skips it so a queue entry
				// that gets trimmed is never inflated and discarded. High-performance mode
				// trades that work for pages already extracted when the reader reaches them.
				if (mangaPage.url.toUri().isZipUri() && !settings.isHighPerformanceMode) {
					continue
				}
				prefetchQueue.offerFirst(mangaPage)
				val limit = if (settings.isHighPerformanceMode) {
					PREFETCH_LIMIT_HIGH_PERF
				} else {
					prefetchQueueLimit
				}
				if (prefetchQueue.size > limit) {
					prefetchQueue.pollLast()
				}
			}
		}
		if (counter.get() == 0) {
			onIdle()
		}
	}

	suspend fun loadPreview(page: MangaPage): ImageSource? {
		val preview = page.preview
		if (preview.isNullOrEmpty()) {
			return null
		}
		// Local (cbz/folder) pages load straight from disk: a preview only adds a
		// preview→full swap flash. This also covers remote previews mixed into old
		// bookmark data for local pages.
		if (page.source == LocalMangaSource) {
			return null
		}
		val request = ImageRequest.Builder(context)
			.data(preview)
			.mangaSourceExtra(page.source)
			.transformations(TrimTransformation())
			.build()
		return coil.execute(request).image?.toImageSource()
	}

	fun peekPreviewSource(preview: String?): ImageSource? {
		if (preview.isNullOrEmpty()) {
			return null
		}
		coil.memoryCache?.let { cache ->
			val key = MemoryCache.Key(preview)
			cache[key]?.image?.let {
				return if (it is BitmapImage) {
					ImageSource.cachedBitmap(it.toBitmap())
				} else {
					ImageSource.bitmap(it.toBitmap())
				}
			}
		}
		coil.diskCache?.let { cache ->
			cache.openSnapshot(preview)?.use { snapshot ->
				return ImageSource.file(snapshot.data.toFile())
			}
		}
		return null
	}

	fun loadPageAsync(page: MangaPage, force: Boolean): ProgressDeferred<Uri, Float> = synchronized(tasks) {
		val task = tasks[page.id]?.takeIf { it.isValid() }
		if (!force && task != null && !task.isCancelled) {
			return@synchronized task
		}
		if (force) {
			task?.cancel()
		}
		loadPageAsyncImpl(page, skipCache = force, isPrefetch = false).also {
			tasks[page.id] = it
		}
	}

	suspend fun loadPage(page: MangaPage, force: Boolean): Uri {
		return loadPageAsync(page, force).await()
	}

	@CheckResult
	suspend fun convertBimap(uri: Uri): Uri = convertLock.withLock {
		val image = if (uri.isZipUri()) {
			runInterruptible(Dispatchers.IO) {
				val zip = CbzArchiveCache.getZipFile(File(requireNotNull(uri.schemeSpecificPart)))
				val entry = zip.getEntry(uri.fragment)
					?: throw FileNotFoundException("${uri.fragment} in ${uri.schemeSpecificPart}")
				context.ensureRamAtLeast(entry.size * 2)
				zip.getInputStream(entry).use {
					BitmapDecoderCompat.decode(it, MimeTypes.getMimeTypeFromExtension(entry.name))
				}
			}
		} else {
			val file = uri.toFile()
			runInterruptible(Dispatchers.IO) {
				context.ensureRamAtLeast(file.length() * 2)
				BitmapDecoderCompat.decode(file)
			}
		}
		// Store the converted bitmap under its own key instead of overwriting the
		// cached page in place: the disk cache accounts for its own entries, so
		// mutating a cached file underneath it can desynchronise it.
		image.use { bitmap ->
			cache.set(uri.toString() + CONVERTED_KEY_SUFFIX, bitmap).toUri()
		}
	}

	suspend fun getTrimmedBounds(uri: Uri): Rect? = runCatchingCancellable {
		edgeDetector.getBounds(ImageSource.uri(uri))
	}.onFailure { error ->
		error.printStackTraceDebug()
	}.getOrNull()

	suspend fun getPageUrl(page: MangaPage): String {
		// Local URLs must never be sent to an online parser, including retry/prefetch.
		val uri = page.url.toUri()
		if (uri.isLocalUri()) return page.url
		check(page.source != LocalMangaSource) { "Local page is missing a local file URL" }
		return getRepository(page.source).getPageUrl(page)
	}

	suspend fun invalidate(clearCache: Boolean) {
		synchronized(tasks) { tasks.clear() }
		loaderScope.cancelChildrenAndJoin()
		if (clearCache) {
			cache.clear()
		}
	}

	/**
	 * Called when the reader screen closes: cancel in-flight loads, drop the task map and
	 * reclaim decoded memory. Temp page files are swept here, and leftovers from a force-killed
	 * session are swept by the once-per-process cleanup the next time a book is opened.
	 */
	suspend fun releaseOnExit() {
		invalidate(clearCache = false)
		coil.memoryCache?.clear()
		deleteAllTempPages()
	}

	private fun onIdle() = loaderScope.launch {
		prefetchLock.withLock {
			while (prefetchQueue.isNotEmpty()) {
				val page = prefetchQueue.pollFirst() ?: return@launch
				val uri = page.url.toUri()
				// Normal mode never inflates cbz entries just to prefetch them (a trimmed
				// queue entry would be decompressed and discarded). High-performance mode
				// trades that CPU/disk work for pages that are already extracted when the
				// reader reaches them — this is what makes cbz prefetch actually do anything.
				if (uri.isZipUri() && !settings.isHighPerformanceMode) {
					continue
				}
				synchronized(tasks) {
					if (tasks[page.id]?.isValid() != true) {
						tasks[page.id] = loadPageAsyncImpl(page, skipCache = false, isPrefetch = true)
					}
				}
			}
		}
	}

	private fun loadPageAsyncImpl(
		page: MangaPage,
		skipCache: Boolean,
		isPrefetch: Boolean,
	): ProgressDeferred<Uri, Float> {
		val progress = MutableStateFlow(PROGRESS_UNDEFINED)
		val deferred = loaderScope.async {
			counter.incrementAndGet()
			try {
				loadPageImpl(
					page = page,
					progress = progress,
					isPrefetch = isPrefetch,
					skipCache = skipCache,
				)
			} finally {
				if (counter.decrementAndGet() == 0) {
					onIdle()
				}
			}
		}
		return ProgressDeferred(deferred, progress)
	}

	@Synchronized
	private fun getRepository(source: MangaSource): MangaRepository {
		val result = repository
		return if (result != null && result.source == source) {
			result
		} else {
			mangaRepositoryFactory.create(source).also { repository = it }
		}
	}

	private suspend fun loadPageImpl(
		page: MangaPage,
		progress: MutableStateFlow<Float>,
		isPrefetch: Boolean,
		skipCache: Boolean,
	): Uri = semaphore.withPermit {
		val pageUrl = getPageUrl(page)
		check(pageUrl.isNotBlank()) { "Cannot obtain full image url for $page" }
		if (!skipCache) {
			cache.get(pageUrl)?.let { return it.toUri() }
		}
		val uri = pageUrl.toUri()
		return when {
			uri.isZipUri() -> extractToTempFile(uri)

			uri.isFileUri() || uri.scheme == "content" -> uri
			else -> {
				if (isPrefetch) {
					downloadSlowdownDispatcher.delay(page.source)
				}
				val request = createPageRequest(pageUrl, page.source)
				imageProxyInterceptor.interceptPageRequest(request, okHttp).ensureSuccess().use { response ->
					response.requireBody().withProgress(progress).use {
						cache.set(pageUrl, it.source(), it.contentType()?.toMimeType())
					}
				}.toUri()
			}
		}
	}

	/**
	 * Unpacks a single entry of a CBZ into a temp file and returns its file uri.
	 *
	 * The image view needs a real file, but the file is not kept in the page cache: it lives
	 * until every holder has released it (see [retainPage] and [releasePage]), so reading a book
	 * does not leave decompressed copies on disk.
	 */
	private suspend fun extractToTempFile(uri: Uri): Uri {
		val file = File(requireNotNull(uri.schemeSpecificPart))
		val entryName = requireNotNull(uri.fragment)
		val ext = entryName.substringAfterLast('.', "").ifEmpty { "img" }
		return runInterruptible(Dispatchers.IO) {
			val zip = CbzArchiveCache.getZipFile(file)
			val entry = zip.getEntry(entryName)
				?: throw FileNotFoundException("$entryName in ${file.path}")
			tempFiles.create(ext) { target ->
				zip.getInputStream(entry).use { input ->
					target.outputStream().use { output ->
						input.copyTo(output, bufferSize = ZIP_COPY_BUFFER_SIZE)
					}
				}
			}.toUri()
		}
	}

	/**
	 * Marks a page uri as in use. Returns false if it is an extracted temp file that has already
	 * been deleted. Other uris are not tracked and always return true.
	 */
	fun retainPage(uri: Uri): Boolean {
		val file = tempFileOf(uri) ?: return true
		return tempFiles.retain(file)
	}

	/** Releases a page uri previously passed to [retainPage]. */
	fun releasePage(uri: Uri) {
		val file = tempFileOf(uri) ?: return
		tempFiles.release(file)
	}

	private fun tempFileOf(uri: Uri): File? {
		if (!uri.isFileUri()) return null
		val file = uri.toFile()
		return file.takeIf { tempFiles.contains(it) }
	}

	private fun deleteAllTempPages() {
		tempFiles.clear()
	}

	private fun isLowRam(): Boolean {
		return context.ramAvailable <= FileSize.MEGABYTES.convert(PREFETCH_MIN_RAM_MB, FileSize.BYTES)
	}

	private fun Image.toImageSource(): ImageSource = if (this is BitmapImage) {
		ImageSource.cachedBitmap(toBitmap())
	} else {
		ImageSource.bitmap(toBitmap())
	}

	private fun Deferred<Uri>.isValid(): Boolean {
		return getCompletionResultOrNull()?.map { uri ->
			uri.exists() && uri.isTargetNotEmpty()
		}?.getOrDefault(false) != false
	}

	private class InternalErrorHandler : AbstractCoroutineContextElement(CoroutineExceptionHandler),
		CoroutineExceptionHandler {

		override fun handleException(context: CoroutineContext, exception: Throwable) {
			exception.printStackTraceDebug()
		}
	}

	companion object {

		private var isTempDirSwept = false
		private const val PROGRESS_UNDEFINED = -1f
		private const val PREFETCH_LIMIT_DEFAULT = 12
		private const val PREFETCH_LIMIT_HIGH_PERF = 24
		private const val PREFETCH_MIN_RAM_MB = 80L
		private const val CONVERTED_KEY_SUFFIX = "#converted"
		private const val PAGE_TEMP_DIR = "reader_pages"
		private const val ZIP_COPY_BUFFER_SIZE = 64 * 1024

		fun createPageRequest(pageUrl: String, mangaSource: MangaSource) = Request.Builder()
			.url(pageUrl)
			.get()
			.header(CommonHeaders.ACCEPT, "image/webp,image/png;q=0.9,image/jpeg,*/*;q=0.8")
			.cacheControl(CommonHeaders.CACHE_CONTROL_NO_STORE)
			.tag(MangaSource::class.java, mangaSource)
			.build()


		@Blocking
		private fun Uri.exists(): Boolean = when {
			isFileUri() -> toFile().exists()
			isZipUri() -> runCatching {
				val file = File(requireNotNull(schemeSpecificPart))
				file.exists() && CbzArchiveCache.getZipFile(file).getEntry(fragment) != null
			}.getOrDefault(false)

			else -> false
		}

		@Blocking
		private fun Uri.isTargetNotEmpty(): Boolean = when {
			isFileUri() -> toFile().isNotEmpty()
			isZipUri() -> runCatching {
				val file = File(requireNotNull(schemeSpecificPart))
				file.exists() && (CbzArchiveCache.getZipFile(file).getEntry(fragment)?.size ?: 0L) != 0L
			}.getOrDefault(false)

			else -> false
		}
	}
}
