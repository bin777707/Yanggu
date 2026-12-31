package app.aether.reader.ui.pager.vm

import android.graphics.Rect
import android.net.Uri
import androidx.annotation.WorkerThread
import com.davemorrissey.labs.subscaleview.DefaultOnImageEventListener
import com.davemorrissey.labs.subscaleview.ImageSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlinx.coroutines.withContext
import okio.IOException
import app.aether.core.exceptions.resolve.ExceptionResolver
import app.aether.core.model.LocalMangaSource
import app.aether.core.os.NetworkState
import app.aether.core.util.ext.isNetworkError
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.throttle
import app.aether.parsers.model.MangaPage
import app.aether.reader.domain.PageHold
import app.aether.reader.domain.PageLoader
import app.aether.reader.ui.config.ReaderSettings

class PageViewModel(
	private val loader: PageLoader,
	val settingsProducer: ReaderSettings.Producer,
	private val networkState: NetworkState,
	private val exceptionResolver: ExceptionResolver,
	private val isWebtoon: Boolean,
) : DefaultOnImageEventListener {

	private val scope = loader.loaderScope + Dispatchers.Main.immediate
	private var job: Job? = null

	/** Watches a network-type page failure and reloads the page once the link is back. */
	private var recoveryJob: Job? = null
	private var cachedBounds: Rect? = null
	private val pageHold = PageHold<Uri>(loader::retainPage, loader::releasePage)

	val state = MutableStateFlow<PageState>(PageState.Empty)

	fun isLoading() = job?.isActive == true

	fun onBind(page: MangaPage) {
		recoveryJob?.cancel()
		val prevJob = job
		state.value = PageState.Empty
		cachedBounds = null
		job = scope.launch(Dispatchers.Default) {
			prevJob?.cancelAndJoin()
			state.value = PageState.Empty
			doLoad(page, force = false)
		}
	}

	fun retry(page: MangaPage, isFromUser: Boolean) {
		val prevJob = job
		job = scope.launch {
			prevJob?.cancelAndJoin()
			val e = (state.value as? PageState.Error)?.error
			if (e != null && ExceptionResolver.canResolve(e)) {
				if (isFromUser) {
					exceptionResolver.resolve(e)
				}
			}
			withContext(Dispatchers.Default) {
				doLoad(page, force = true)
			}
		}
	}

	fun showErrorDetails(url: String?) {
		val e = (state.value as? PageState.Error)?.error ?: return
		exceptionResolver.showErrorDetails(e, url)
	}

	fun onRecycle() {
		recoveryJob?.cancel()
		state.value = PageState.Empty
		cachedBounds = null
		job?.cancel()
		pageHold.releaseHeld()
	}

	override fun onImageLoaded() {
		state.update { currentState ->
			if (currentState is PageState.Loaded) {
				PageState.Shown(currentState.source, currentState.isConverted)
			} else {
				currentState
			}
		}
	}

	override fun onImageLoadError(e: Throwable) {
		e.printStackTraceDebug()

		state.update { currentState ->
			if (currentState is PageState.Loaded) {
				val uri = (currentState.source as? ImageSource.Uri)?.uri
				if (!currentState.isConverted && uri != null && e is IOException) {
					tryConvert(uri, e)
					PageState.Converting()
				} else {
					PageState.Error(e)
				}
			} else {
				currentState
			}
		}
	}

	private fun tryConvert(uri: Uri, e: Exception) {
		val prevJob = job
		job = scope.launch(Dispatchers.Default) {
			prevJob?.join()
			state.value = PageState.Converting()
			try {
				val newUri = loader.convertBimap(uri)
				pageHold.releaseHeld()
				cachedBounds = if (settingsProducer.value.isPagesCropEnabled(isWebtoon)) {
					loader.getTrimmedBounds(newUri)
				} else {
					null
				}
				state.value = PageState.Loaded(newUri.toImageSource(cachedBounds), isConverted = true)
			} catch (ce: CancellationException) {
				throw ce
			} catch (e2: Throwable) {
				e2.printStackTrace()
				e.addSuppressed(e2)
				state.value = PageState.Error(e)
			}
		}
	}

	@WorkerThread
	private suspend fun doLoad(data: MangaPage, force: Boolean) = coroutineScope {
		state.value = PageState.Loading(null, -1)
		val previewJob = launch {
			val preview = loader.loadPreview(data) ?: return@launch
			state.update {
				if (it is PageState.Loading) it.copy(preview = preview) else it
			}
		}
		try {
			val task = loader.loadPageAsync(data, force)
			val progressObserver = observeProgress(this, task.progressAsFlow())
			val uri = task.await()
			progressObserver.cancelAndJoin()
			previewJob.cancel()
			check(pageHold.hold(uri)) { "Page file was removed before it was shown" }
			cachedBounds = if (settingsProducer.value.isPagesCropEnabled(isWebtoon)) {
				loader.getTrimmedBounds(uri)
			} else {
				null
			}
			state.value = PageState.Loaded(uri.toImageSource(cachedBounds), isConverted = false)
		} catch (e: CancellationException) {
			throw e
		} catch (e: Throwable) {
			e.printStackTraceDebug()
			pageHold.releaseHeld()
			state.value = PageState.Error(e)
			// Connectivity-type failures recover by themselves: reload the page once
			// the link is back. [NetworkState] only tracks the transport, so an outage
			// behind an associated Wi-Fi (uplink dead, transport still up) never flips
			// the state flow — the recovery watcher then falls back to a bounded
			// backoff poll. A missing/corrupt local file is not a connectivity
			// failure: waiting for a network callback there leaves offline books
			// stuck in a permanent retry state.
			if (e.isNetworkError() && data.source != LocalMangaSource) {
				armNetworkRecovery(data)
			}
		}
	}

	/**
	 * Watches a network-type page failure and reloads the page once connectivity
	 * returns. When [NetworkState] can observe the outage (the transport actually
	 * went away) the reload fires immediately on reconnection; otherwise the
	 * watcher polls with an exponential backoff capped at one attempt per minute,
	 * so a flapped uplink recovers within a minute without hammering a dead host.
	 * Cancelled by onBind/onRecycle; exits once the page is no longer showing a
	 * recoverable network error (recovered, resolved by hand, or a different
	 * non-network failure that must not be retried blindly).
	 */
	private fun armNetworkRecovery(page: MangaPage) {
		if (recoveryJob?.isActive == true) return
		recoveryJob = scope.launch {
			var delayMs = RECOVERY_DELAY_INITIAL_MS
			while (isActive) {
				val error = (state.value as? PageState.Error)?.error
				if (error == null || !error.isNetworkError()) return@launch
				if (job?.isActive == true) {
					// A load attempt is already in flight (the one that just failed is
					// still finishing, or the user tapped retry) — wait for its outcome.
					job?.join()
				} else {
					if (!networkState.value) {
						networkState.awaitForConnection()
					} else {
						delay(delayMs)
						if (delayMs < RECOVERY_DELAY_MAX_MS) delayMs *= 2
					}
					if (!isActive) return@launch
					retry(page, isFromUser = false)
					job?.join()
				}
			}
		}
	}

	private fun observeProgress(scope: CoroutineScope, progress: Flow<Float>) = progress
		.throttle(250)
		.onEach {
			val progressValue = (100 * it).toInt()
			state.update { currentState ->
				if (currentState is PageState.Loading) {
					currentState.copy(progress = progressValue)
				} else {
					currentState
				}
			}
		}.launchIn(scope)

	private fun Uri.toImageSource(bounds: Rect?): ImageSource {
		val source = ImageSource.uri(this)
		return if (bounds != null) {
			source.region(bounds)
		} else {
			source
		}
	}
}

private const val RECOVERY_DELAY_INITIAL_MS = 3_000L
private const val RECOVERY_DELAY_MAX_MS = 60_000L
