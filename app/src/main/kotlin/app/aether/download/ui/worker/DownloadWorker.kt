package app.aether.download.ui.worker

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.os.Build
import androidx.core.net.toUri
import androidx.core.graphics.scale
import androidx.hilt.work.HiltWorker
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.await
import dagger.Reusable
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.internal.closeQuietly
import okio.Buffer
import okio.BufferedSink
import okio.IOException
import okio.Source
import okio.buffer
import okio.sink
import okio.use
import app.aether.R
import app.aether.account.data.AccountEntity
import app.aether.account.data.AccountSession
import app.aether.core.image.BitmapDecoderCompat
import app.aether.core.model.ids
import app.aether.core.model.isLocal
import app.aether.core.network.MangaHttpClient
import app.aether.core.network.imageproxy.ImageProxyInterceptor
import app.aether.core.parser.MangaDataRepository
import app.aether.core.parser.MangaRepository
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.SourceSettings
import app.aether.core.util.MimeTypes
import app.aether.core.util.Throttler
import app.aether.core.util.ext.MimeType
import app.aether.core.util.ext.awaitFinishedWorkInfosByTag
import app.aether.core.util.ext.awaitUpdateWork
import app.aether.core.util.ext.awaitWorkInfosByTag
import app.aether.core.util.ext.deleteAwait
import app.aether.core.util.ext.deleteWork
import app.aether.core.util.ext.deleteWorks
import app.aether.core.util.ext.ensureSuccess
import app.aether.core.util.ext.getDisplayMessage
import app.aether.core.util.ext.getWorkInputData
import app.aether.core.util.ext.getWorkSpec
import app.aether.core.util.ext.openSource
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.toFileOrNull
import app.aether.core.util.ext.toMimeType
import app.aether.core.util.ext.toMimeTypeOrNull
import app.aether.core.util.ext.withTicker
import app.aether.core.util.ext.cancellable
import app.aether.core.util.progress.RealtimeEtaEstimator
import app.aether.download.domain.DownloadProgress
import app.aether.download.domain.DownloadState
import app.aether.local.data.LocalMangaRepository
import app.aether.local.data.LocalStorageCache
import app.aether.local.data.LocalStorageChanges
import app.aether.local.data.PageCache
import app.aether.local.data.input.LocalMangaParser
import app.aether.local.data.output.LocalMangaOutput
import app.aether.local.domain.MangaLock
import app.aether.local.domain.model.LocalManga
import app.aether.parsers.exception.TooManyRequestExceptions
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaChapter
import app.aether.parsers.model.MangaSource
import app.aether.parsers.util.ifNullOrEmpty
import app.aether.parsers.util.mapToSet
import app.aether.parsers.util.requireBody
import app.aether.parsers.util.runCatchingCancellable
import app.aether.download.domain.PageCompressor
import app.aether.reader.domain.PageLoader
import java.io.File
import java.util.Collections
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import javax.inject.Inject

@HiltWorker
class DownloadWorker @AssistedInject constructor(
	@Assisted appContext: Context,
	@Assisted params: WorkerParameters,
	@MangaHttpClient private val okHttp: OkHttpClient,
	@PageCache private val cache: LocalStorageCache,
	private val localMangaRepository: LocalMangaRepository,
	private val mangaLock: MangaLock,
	private val mangaDataRepository: MangaDataRepository,
	private val mangaRepositoryFactory: MangaRepository.Factory,
	private val settings: AppSettings,
	@LocalStorageChanges private val localStorageChanges: MutableSharedFlow<LocalManga?>,
	private val slowdownDispatcher: DownloadSlowdownDispatcher,
	private val imageProxyInterceptor: ImageProxyInterceptor,
	private val downloadQueue: DownloadQueue,
	notificationFactoryFactory: DownloadNotificationFactory.Factory,
) : CoroutineWorker(appContext, params) {

	private val task = DownloadTask(params.inputData)
	private val notificationFactory = notificationFactoryFactory.create(uuid = params.id, isSilent = task.isSilent)
	private val notificationManager = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

	@Volatile
	private var lastPublishedState: DownloadState? = null
	private val currentState: DownloadState
		get() = checkNotNull(lastPublishedState)

	private val etaEstimator = RealtimeEtaEstimator()
	private val notificationThrottler = Throttler(400)
	private val tempFiles = Collections.newSetFromMap(ConcurrentHashMap<File, Boolean>())

	/** Set when this run ends with a scheduled automatic retry; the sequential queue must wait. */
	@Volatile
	private var retryScheduled = false

	@Volatile
	private var taskSource: MangaSource? = null

	override suspend fun doWork(): Result {
		val pausingHandle = PausingHandle()
		if (task.isPaused) pausingHandle.pause()
		var pausingReceiver: PausingReceiver? = null
		return try {
			pausingReceiver = PausingReceiver.register(applicationContext, id, pausingHandle)
			doWorkImpl(pausingHandle)
		} finally {
			withContext(NonCancellable) {
				pausingReceiver?.let { receiver ->
					runCatching { PausingReceiver.unregister(applicationContext, receiver) }
						.onFailure(Throwable::printStackTraceDebug)
				}
				runCatchingCancellable {
					val sourceTag = tags.firstOrNull { it.startsWith(SEQUENCE_SOURCE_TAG) }
					if (!isStopped && !retryScheduled && (task.sequenceGroup != null || sourceTag != null)) {
						val source = sourceTag?.removePrefix(SEQUENCE_SOURCE_TAG)
							?.substringAfter(':', missingDelimiterValue = "")
							?.takeIf(String::isNotEmpty)
							?: mangaDataRepository.findMangaById(task.mangaId, withChapters = false)?.source?.name
						// Constraint stops retry the same work; only a completed sequential task advances.
						if (source != null) downloadQueue.advance(task.accountId, source, id)
					}
				}.onFailure(Throwable::printStackTraceDebug)
			}
		}
	}

	private suspend fun doWorkImpl(pausingHandle: PausingHandle): Result {
		setForeground(getForegroundInfo())
		val manga = mangaDataRepository.findMangaById(task.mangaId, withChapters = true) ?: return Result.failure()
		taskSource = manga.source
		publishState(DownloadState(manga = manga, isIndeterminate = true).also { lastPublishedState = it })
		val downloadedIds = getDoneChapters(manga, task.accountId)
		return try {
			withContext(pausingHandle) {
				downloadMangaImpl(manga, task, downloadedIds)
			}
			Result.success(currentState.toWorkData())
		} catch (_: CancellationException) {
			withContext(NonCancellable) {
				val notification = notificationFactory.create(currentState.copy(isStopped = true))
				notificationManager.notify(id.hashCode(), notification)
			}
			Result.failure(
				currentState.copy(eta = -1L, isStuck = false).toWorkData(),
			)
		} catch (e: Exception) {
			e.printStackTraceDebug()
			if (shouldAutoRetry()) {
				// WorkManager re-runs this same work after the source's linear backoff.
				retryScheduled = true
				return Result.retry()
			}
			Result.failure(
				currentState.copy(
					error = e,
					errorMessage = e.getDisplayMessage(applicationContext.resources),
					eta = -1L,
					isStuck = false,
				).toWorkData(),
			)
		} finally {
			notificationManager.cancel(id.hashCode())
		}
	}

	/**
	 * Retries only when the source enabled it. A negative retry limit means unlimited, so the
	 * download keeps retrying until it is paused or cancelled.
	 */
	private fun shouldAutoRetry(): Boolean {
		val source = taskSource ?: return false
		val settings = SourceSettings(applicationContext, source)
		if (!settings.isAutoRetryEnabled) {
			return false
		}
		val maxRetries = settings.autoRetryMaxRetries
		return maxRetries < 0 || runAttemptCount < maxRetries
	}

	override suspend fun getForegroundInfo() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
		ForegroundInfo(
			id.hashCode(),
			notificationFactory.create(lastPublishedState),
			ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
		)
	} else {
		ForegroundInfo(
			id.hashCode(),
			notificationFactory.create(lastPublishedState),
		)
	}

	private suspend fun downloadMangaImpl(
		subject: Manga,
		task: DownloadTask,
		excludedIds: Set<Long>,
	) {
		var manga = subject
		val chaptersToSkip = excludedIds.toMutableSet()
		checkIsPaused()
		mangaLock.withLock(manga) {
			val destination = localMangaRepository.getOutputDir(manga, task.destination, task.accountId)
			checkNotNull(destination) { applicationContext.getString(R.string.cannot_find_available_storage) }
			var output: LocalMangaOutput? = null
			try {
				if (manga.isLocal) {
					manga = localMangaRepository.getRemoteManga(manga)
						?: error("Cannot obtain remote manga instance")
				}
				val repo = mangaRepositoryFactory.create(manga.source)
				val mangaDetails = if (manga.chapters.isNullOrEmpty() || manga.description.isNullOrEmpty()) repo.getDetails(manga) else manga
				output = LocalMangaOutput.getOrCreate(
					root = destination,
					manga = mangaDetails,
					format = task.format ?: settings.preferredDownloadFormat,
				)
				val coverUrl = mangaDetails.largeCoverUrl.ifNullOrEmpty { mangaDetails.coverUrl }
				if (!coverUrl.isNullOrEmpty()) {
					downloadFile(coverUrl, destination, repo.source)
						.let { applyDownloadQuality(it, destination) }
						.let { file ->
							output.addCover(file, getMediaType(coverUrl, file))
							file.deleteAwait()
						}
				}
				val chapters = getChapters(mangaDetails, task)
				for ((chapterIndex, chapter) in chapters.withIndex()) {
					checkIsPaused()
					if (chaptersToSkip.remove(chapter.value.id)) {
						publishState(currentState.copy(downloadedChapters = currentState.downloadedChapters + 1))
						continue
					}
					val pages = runFailsafe {
						repo.getPages(chapter.value)
					} ?: continue
					val pageCounter = AtomicInteger(0)
					channelFlow {
						val semaphore = Semaphore(MAX_PAGES_PARALLELISM)
						for ((pageIndex, page) in pages.withIndex()) {
							checkIsPaused()
							launch {
								semaphore.withPermit {
									runFailsafe {
										val url = repo.getPageUrl(page)
										val cached = cache[url]
										val file = if (cached != null) {
											cached
										} else {
											applyDownloadQuality(downloadFile(url, destination, repo.source), destination)
										}
										output.addPage(
											chapter = chapter,
											file = file,
											pageNumber = pageIndex,
											type = getMediaType(url, file),
										)
										if (file.extension == "tmp") {
											file.deleteAwait()
										}
									}
									send(pageIndex)
								}
							}
						}
					}.map {
						DownloadProgress(
							totalChapters = chapters.size,
							currentChapter = chapterIndex,
							totalPages = pages.size,
							currentPage = pageCounter.getAndIncrement(),
						)
					}.withTicker(2L, TimeUnit.SECONDS).collect { progress ->
						publishState(
							currentState.copy(
								totalChapters = progress.totalChapters,
								currentChapter = progress.currentChapter,
								totalPages = progress.totalPages,
								currentPage = progress.currentPage,
								isIndeterminate = false,
								eta = etaEstimator.getEta(),
								isStuck = etaEstimator.isStuck(),
							),
						)
					}
					if (output.flushChapter(chapter.value)) {
						runCatchingCancellable {
							localStorageChanges.emit(LocalMangaParser(output.rootFile).getManga(withDetails = false))
						}.onFailure(Throwable::printStackTraceDebug)
					}
					publishState(currentState.copy(downloadedChapters = currentState.downloadedChapters + 1))
				}
				publishState(currentState.copy(isIndeterminate = true, eta = -1L, isStuck = false))
				output.mergeWithExisting()
				output.finish()
				val localManga = LocalMangaParser(output.rootFile).getManga(withDetails = false)
				localStorageChanges.emit(localManga)
				publishState(currentState.copy(localManga = localManga, eta = -1L, isStuck = false))
			} catch (e: Exception) {
				if (e !is CancellationException) {
					publishState(
						currentState.copy(
							error = e,
							errorMessage = e.getDisplayMessage(applicationContext.resources),
						),
					)
				}
				throw e
			} finally {
				withContext(NonCancellable) {
					output?.closeQuietly()
					output?.cleanup()
					// Only delete the temporary files created by this worker. The destination
					// directory is shared between all concurrent downloads, so a blind sweep
					// of every *.tmp file would delete other workers' in-progress files
					// (including their output CBZ) and silently lose those downloads.
					tempFiles.forEach {
						it.deleteAwait()
					}
					tempFiles.clear()
				}
			}
		}
	}

	private suspend fun <R> runFailsafe(
		block: suspend () -> R,
	): R? {
		checkIsPaused()
		var countDown = MAX_FAILSAFE_ATTEMPTS
		failsafe@ while (true) {
			try {
				return block()
			} catch (e: IOException) {
				val retryDelay = if (e is TooManyRequestExceptions) {
					e.getRetryDelay()
				} else {
					DOWNLOAD_ERROR_DELAY
				}
				if (countDown <= 0 || retryDelay < 0 || retryDelay > MAX_RETRY_DELAY) {
					val pausingHandle = PausingHandle.current()
					if (pausingHandle.skipAllErrors()) {
						return null
					}
					publishState(
						currentState.copy(
							isPaused = true,
							error = e,
							errorMessage = e.getDisplayMessage(applicationContext.resources),
							eta = -1L,
							isStuck = false,
						),
					)
					countDown = MAX_FAILSAFE_ATTEMPTS
					pausingHandle.pause()
					try {
						pausingHandle.awaitResumed()
						if (pausingHandle.skipCurrentError()) {
							return null
						}
					} finally {
						publishState(currentState.copy(isPaused = false, error = null, errorMessage = null))
					}
				} else {
					countDown--
					delay(retryDelay)
				}
			}
		}
	}

	private suspend fun checkIsPaused() {
		val pausingHandle = PausingHandle.current()
		if (pausingHandle.isPaused) {
			publishState(currentState.copy(isPaused = true, eta = -1L, isStuck = false))
			try {
				pausingHandle.awaitResumed()
			} finally {
				publishState(currentState.copy(isPaused = false))
			}
		}
	}

	private suspend fun getMediaType(url: String, file: File): MimeType? = runInterruptible(Dispatchers.IO) {
		BitmapDecoderCompat.probeMimeType(file)?.let {
			return@runInterruptible it
		}
		MimeTypes.getMimeTypeFromUrl(url)
	}

	/** Copies in bounded chunks and checks the pause gate between reads, including long transfers. */
	private suspend fun BufferedSink.writeAllPauseAware(source: Source) {
		val cancellableSource = source.cancellable()
		withContext(Dispatchers.IO) {
			val buffer = Buffer()
			while (true) {
				checkIsPaused()
				val count = cancellableSource.read(buffer, 64L * 1024)
				if (count == -1L) break
				write(buffer, count)
			}
		}
	}

	private suspend fun downloadFile(
		url: String,
		destination: File,
		source: MangaSource,
	): File {
		if (url.startsWith("content:", ignoreCase = true) || url.startsWith("file:", ignoreCase = true)) {
			val uri = url.toUri()
			val cr = applicationContext.contentResolver
			val ext = uri.toFileOrNull()?.let {
				MimeTypes.getNormalizedExtension(it.name)
			} ?: cr.getType(uri)?.toMimeTypeOrNull()?.let { MimeTypes.getExtension(it) }
			val file = destination.createTempFile(ext)
			try {
				cr.openSource(uri).use { input ->
					file.sink(append = false).buffer().use {
						it.writeAllPauseAware(input)
					}
				}
			} catch (e: Exception) {
				file.delete()
				throw e
			}
			return file
		}
		checkIsPaused()
		val request = PageLoader.createPageRequest(url, source)
		slowdownDispatcher.delay(source)
		checkIsPaused()
		return imageProxyInterceptor.interceptPageRequest(request, okHttp)
			.ensureSuccess()
			.use { response ->
				var file: File? = null
				try {
					response.requireBody().use { body ->
						file = destination.createTempFile(
							ext = MimeTypes.getExtension(body.contentType()?.toMimeType())
						)
						file.sink(append = false).buffer().use {
							it.writeAllPauseAware(body.source())
						}
					}
				} catch (e: Exception) {
					file?.delete()
					throw e
				}
				checkNotNull(file)
			}
	}

	/**
	 * Applies the download quality setting (local compression, see [PageCompressor]).
	 * Any failure keeps the original page.
	 */
	private suspend fun applyDownloadQuality(file: File, destination: File): File {
		val quality = settings.downloadQuality
		if (!quality.isEnabled) {
			return file
		}
		return runInterruptible(Dispatchers.IO) {
			runCatchingCancellable {
				PageCompressor.compress(file, quality) { ext -> destination.createTempFile(ext) }
			}.getOrElse { error ->
				error.printStackTraceDebug()
				file
			}
		}
	}

	private fun File.createTempFile(ext: String?) = File(
		this,
		buildString {
			append(UUID.randomUUID().toString())
			if (!ext.isNullOrEmpty()) {
				append('.')
				append(ext)
			}
			append(".tmp")
		},
	).also { tempFiles.add(it) }

	private suspend fun publishState(state: DownloadState) {
		val previousState = currentState
		lastPublishedState = state
		if (previousState.isParticularProgress && state.isParticularProgress) {
			etaEstimator.onProgressChanged(state.progress, state.max)
		} else {
			etaEstimator.reset()
			notificationThrottler.reset()
		}
		val notification = notificationFactory.create(state)
		if (state.isFinalState) {
			if (!notificationFactory.isSilent) {
				notificationManager.notify(id.toString(), id.hashCode(), notification)
			}
		} else if (notificationThrottler.throttle()) {
			notificationManager.notify(id.hashCode(), notification)
		} else {
			return
		}
		setProgress(state.toWorkData())
	}

	private suspend fun getDoneChapters(manga: Manga, accountId: Long) = runCatchingCancellable {
		localMangaRepository.findSavedManga(manga, withDetails = true, accountId = accountId)
			?.manga?.chapters?.ids()
	}.getOrNull().orEmpty()

	private fun getChapters(
		manga: Manga,
		task: DownloadTask,
	): List<IndexedValue<MangaChapter>> {
		val chapters = checkNotNull(manga.chapters) { "Chapters list must not be null" }
		val chaptersIdsSet = task.chaptersIds?.toMutableSet()
		val result = ArrayList<IndexedValue<MangaChapter>>((chaptersIdsSet ?: chapters).size)
		val counters = HashMap<String?, Int>()
		for (chapter in chapters) {
			val index = counters[chapter.branch] ?: 0
			counters[chapter.branch] = index + 1
			if (chaptersIdsSet != null && !chaptersIdsSet.remove(chapter.id)) {
				continue
			}
			result.add(IndexedValue(index, chapter))
		}
		if (chaptersIdsSet != null) {
			check(chaptersIdsSet.isEmpty()) {
				"${chaptersIdsSet.size} of ${task.chaptersIds.size} requested chapters not found in manga"
			}
		}
		check(result.isNotEmpty()) { "Chapters list must not be empty" }
		return result
	}

	@Reusable
	class Scheduler @Inject constructor(
		@ApplicationContext private val context: Context,
		private val mangaDataRepository: MangaDataRepository,
		private val workManager: WorkManager,
		private val downloadQueue: DownloadQueue,
		private val accountSession: AccountSession,
	) {

		fun observePending() = downloadQueue.observePending()

		fun observeWorks(): Flow<List<WorkInfo>> = workManager
			.getWorkInfosByTagFlow(TAG)

		@SuppressLint("RestrictedApi")
		suspend fun getInputData(id: UUID): Data? {
			val spec = workManager.getWorkSpec(id) ?: return null
			return Data.Builder()
				.putAll(spec.input)
				.putLong(DownloadState.DATA_TIMESTAMP, spec.scheduleRequestedAt)
				.build()
		}

		suspend fun getTask(workId: UUID): DownloadTask? {
			return workManager.getWorkInputData(workId)?.let { DownloadTask(it) }
		}

		suspend fun cancel(id: UUID) = cancel(listOf(id))

		suspend fun cancel(ids: Collection<UUID>) {
			// Remove all selected pending rows before any finishing worker advances the queue.
			PausingReceiver.clearPending(ids)
			downloadQueue.cancelPending(ids)
			ids.forEach { workManager.cancelWorkById(it).await() }
			downloadQueue.recover()
		}

		suspend fun cancelAll() {
			val accountId = accountSession.activeId
			downloadQueue.clear(accountId)
			val ids = getWorks().filterNot { it.state.isFinished }.map { it.id }
			PausingReceiver.clearPending(ids)
			ids.forEach { workManager.cancelWorkById(it).await() }
			downloadQueue.recover()
		}

		suspend fun getWorks(): List<WorkInfo> = workManager.awaitWorkInfosByTag(TAG)
			.filter { it.downloadAccountId() == accountSession.activeId }

		fun pause(id: UUID) = PausingReceiver.requestPause(context, id)

		fun resume(id: UUID) = PausingReceiver.requestResume(context, id)

		fun skip(id: UUID) = PausingReceiver.requestSkip(context, id)

		fun skipAll(id: UUID) = PausingReceiver.requestSkipAll(context, id)

		suspend fun delete(id: UUID) {
			PausingReceiver.clearPending(listOf(id))
			downloadQueue.cancelPending(listOf(id))
			workManager.deleteWork(id)
		}

		suspend fun delete(ids: Collection<UUID>) {
			PausingReceiver.clearPending(ids)
			downloadQueue.cancelPending(ids)
			val wm = workManager
			ids.forEach { id -> wm.cancelWorkById(id).await() }
			workManager.deleteWorks(ids)
		}

		suspend fun removeCompleted() {
			val finishedWorks = getWorks().filter { it.state.isFinished }
			workManager.deleteWorks(finishedWorks.mapToSet { it.id })
		}

		suspend fun updateConstraints(allowMeteredNetwork: Boolean) {
			val constraints = createConstraints(allowMeteredNetwork)
			val works = workManager.awaitWorkInfosByTag(TAG)
			for (work in works) {
				if (work.state.isFinished) {
					continue
				}
				val input = getInputData(work.id) ?: continue
				val minutes = mangaDataRepository.findMangaById(DownloadTask(input).mangaId, withChapters = false)
					?.let { retryIntervalMinutes(it.source) } ?: DEFAULT_RETRY_MINUTES
				val request = OneTimeWorkRequestBuilder<DownloadWorker>()
					.setConstraints(constraints)
					.setBackoffCriteria(BackoffPolicy.LINEAR, minutes, TimeUnit.MINUTES)
					.setInputData(input)
					.addTag(TAG)
					.apply { work.tags.forEach { addTag(it) } }
					.setId(work.id)
					.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
					.build()
				workManager.awaitUpdateWork(request)
			}
		}

		suspend fun schedule(tasks: Collection<Pair<Manga, DownloadTask>>, sequential: Boolean = false) {
			// Take one ordered snapshot so storage and queue insertion cannot observe different
			// iteration orders when the caller supplied a mutable collection.
			val activeAccountId = accountSession.activeId
			val orderedTasks = tasks.map { (manga, task) -> manga to task.withAccount(activeAccountId) }
			if (orderedTasks.isEmpty()) {
				return
			}
			orderedTasks.forEach { (manga, _) ->
				mangaDataRepository.storeManga(manga, replaceExisting = true)
			}
			if (sequential) {
				downloadQueue.enqueue(orderedTasks)
				return
			}
			val requests = orderedTasks.map { (manga, task) ->
				createDownloadRequest(task, backoffMinutes = retryIntervalMinutes(manga.source))
			}
			workManager.enqueue(requests).await()
		}

		private fun DownloadTask.withAccount(accountId: Long) = DownloadTask(
			mangaId = mangaId,
			isPaused = isPaused,
			isSilent = isSilent,
			chaptersIds = chaptersIds,
			destination = destination,
			format = format,
			allowMeteredNetwork = allowMeteredNetwork,
			sequenceGroup = sequenceGroup,
			sequenceOrder = sequenceOrder,
			accountId = accountId,
		)

		private fun retryIntervalMinutes(source: MangaSource): Long =
			SourceSettings(context, source).autoRetryIntervalMinutes.toLong()

		private fun createConstraints(allowMeteredNetwork: Boolean) = Constraints.Builder()
			.setRequiredNetworkType(if (allowMeteredNetwork) NetworkType.CONNECTED else NetworkType.UNMETERED)
			.build()
	}

	private companion object {

		const val MAX_FAILSAFE_ATTEMPTS = 2
		const val MAX_PAGES_PARALLELISM = 4
		const val DOWNLOAD_ERROR_DELAY = 2_000L
		const val MAX_RETRY_DELAY = 7_200_000L // 2 hours
		const val TAG = DOWNLOAD_WORK_TAG
	}
}
