package app.aether.download.ui.list

import androidx.collection.ArrayMap
import androidx.collection.LongSet
import androidx.collection.LongSparseArray
import androidx.collection.getOrElse
import androidx.collection.set
import androidx.lifecycle.viewModelScope
import androidx.work.WorkInfo
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.plus
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import app.aether.R
import app.aether.account.data.AccountSession
import app.aether.core.parser.MangaDataRepository
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.TriStateOption
import app.aether.core.parser.MangaRepository
import app.aether.core.ui.BaseViewModel
import app.aether.core.ui.model.DateTimeAgo
import app.aether.core.ui.util.ReversibleAction
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.calculateTimeAgo
import app.aether.core.util.ext.call
import app.aether.core.util.ext.isEmpty
import app.aether.download.domain.DownloadState
import app.aether.download.domain.DownloadSelfCheck
import app.aether.download.ui.list.chapters.DownloadChapter
import app.aether.download.ui.worker.DownloadTask
import app.aether.download.ui.worker.DownloadWorker
import app.aether.download.ui.worker.PendingDownload
import app.aether.download.ui.worker.downloadAccountId
import app.aether.download.ui.worker.SEQUENCE_GROUP_TAG
import app.aether.list.ui.model.EmptyState
import app.aether.list.ui.model.ListHeader
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.model.LoadingState
import app.aether.local.data.LocalMangaRepository
import app.aether.local.data.LocalStorageChanges
import app.aether.local.domain.model.LocalManga
import app.aether.parsers.model.Manga
import app.aether.parsers.util.mapToSet
import app.aether.parsers.util.runCatchingCancellable
import java.util.LinkedList
import java.util.UUID
import javax.inject.Inject

@HiltViewModel
class DownloadsViewModel @Inject constructor(
	private val workScheduler: DownloadWorker.Scheduler,
	private val mangaDataRepository: MangaDataRepository,
	private val mangaRepositoryFactory: MangaRepository.Factory,
	@LocalStorageChanges private val localStorageChanges: MutableSharedFlow<LocalManga?>,
	private val localMangaRepository: LocalMangaRepository,
	private val selfCheck: DownloadSelfCheck,
	private val settings: AppSettings,
	private val accountSession: AccountSession,
) : BaseViewModel() {

	private val mangaCache = LongSparseArray<Manga>()
	private val cacheMutex = Mutex()
	private val expanded = MutableStateFlow(emptySet<UUID>())
	private val expandedGroups = MutableStateFlow(emptySet<String>())
	private val revealedGroups = MutableStateFlow(emptySet<String>())
	private val chaptersCache = ArrayMap<UUID, StateFlow<List<DownloadChapter>?>>()

	private val works = combine(
		workScheduler.observeWorks(),
		workScheduler.observePending(),
		expanded,
		accountSession.activeIdFlow,
	) { allWorks, allPending, exp, accountId ->
		// WorkManager is global to the app. Never expose another local profile's work rows.
		val list = allWorks.filter { it.downloadAccountId() == accountId }
		val pending = allPending.filter { it.task.accountId == accountId }
		val activeIds = list.mapTo(HashSet()) { it.id }
		(list.toDownloadsList(exp) + pending.filterNot { it.id in activeIds }.mapNotNull { it.toUiModel(it.id in exp) })
			.sortedByDescending { it.timestamp }
	}.withErrorHandling()
		.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Eagerly, null)

	val onActionDone = MutableEventFlow<ReversibleAction>()

	val onSelfCheckDone = MutableEventFlow<List<DownloadSelfCheck.Failure>>()

	val isSelfCheckRunning = MutableStateFlow(false)

	val items = combine(works, expandedGroups, revealedGroups) { list, groups, revealed ->
		list?.toUiList(groups, revealed) ?: listOf(LoadingState)
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Eagerly, listOf(LoadingState))

	val hasPausedWorks = works.map {
		it?.any { x -> x.canResume } == true
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.WhileSubscribed(5000), false)

	val hasActiveWorks = works.map {
		it?.any { x -> x.canPause } == true
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.WhileSubscribed(5000), false)

	val hasCancellableWorks = works.map {
		it?.any { x -> !x.workState.isFinished } == true
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.WhileSubscribed(5000), false)

	fun cancel(id: UUID) {
		launchJob(Dispatchers.Default) {
			workScheduler.cancel(id)
		}
	}

	fun cancel(ids: Set<Long>) {
		launchJob(Dispatchers.Default) {
			val snapshot = works.value ?: return@launchJob
			workScheduler.cancel(snapshot.filter { it.id.mostSignificantBits in ids }.map { it.id })
			onActionDone.call(ReversibleAction(R.string.downloads_cancelled, null))
		}
	}

	fun runSelfCheck() {
		if (isSelfCheckRunning.value) {
			return
		}
		launchJob(Dispatchers.Default) {
			isSelfCheckRunning.value = true
			try {
				onSelfCheckDone.call(selfCheck())
			} finally {
				isSelfCheckRunning.value = false
			}
		}
	}

	/**
	 * Re-creates whole-book downloads for self-check failures without asking anything, then removes
	 * the old failed records. Uses the same defaults as the download dialog: sequential mode from
	 * settings, system default folder, preferred format. Metered networks are used only when
	 * the setting allows it; "ask" falls back to not using metered networks (no prompt here).
	 */
	fun redownloadFailed(failures: List<DownloadSelfCheck.Failure>) {
		if (failures.isEmpty()) {
			return
		}
		launchLoadingJob(Dispatchers.Default) {
			val allowMetered = settings.allowDownloadOnMeteredNetwork == TriStateOption.ENABLED
			val tasks = failures.map { failure ->
				failure.manga to DownloadTask(
					mangaId = failure.manga.id,
					isPaused = false,
					isSilent = false,
					chaptersIds = null,
					destination = null,
					format = null,
					allowMeteredNetwork = allowMetered,
				)
			}
			// Create the new tasks first so a failure while scheduling never drops the old records.
			workScheduler.schedule(tasks, settings.isSequentialDownloadEnabled)
			workScheduler.delete(failures.map { it.workId })
			onActionDone.call(ReversibleAction(R.string.download_self_check_redownload_started, null))
		}
	}

	fun removeWorks(ids: Collection<UUID>) {
		if (ids.isEmpty()) {
			return
		}
		launchJob(Dispatchers.Default) {
			workScheduler.delete(ids.toList())
		}
	}

	fun cancelAll() {
		launchJob(Dispatchers.Default) {
			workScheduler.cancelAll()
			onActionDone.call(ReversibleAction(R.string.downloads_cancelled, null))
		}
	}

	fun pause(ids: Set<Long>) {
		val snapshot = works.value ?: return
		for (work in snapshot) {
			if (work.id.mostSignificantBits in ids) {
				workScheduler.pause(work.id)
			}
		}
		onActionDone.call(ReversibleAction(R.string.downloads_paused, null))
	}

	fun pauseAll() {
		val snapshot = works.value ?: return
		var isPaused = false
		for (work in snapshot) {
			if (work.canPause) {
				workScheduler.pause(work.id)
				isPaused = true
			}
		}
		if (isPaused) {
			onActionDone.call(ReversibleAction(R.string.downloads_paused, null))
		}
	}

	fun resumeAll() {
		val snapshot = works.value ?: return
		var isResumed = false
		for (work in snapshot) {
			if (work.workState == WorkInfo.State.RUNNING && work.isPaused) {
				workScheduler.resume(work.id)
				isResumed = true
			}
		}
		if (isResumed) {
			onActionDone.call(ReversibleAction(R.string.downloads_resumed, null))
		}
	}

	fun resume(ids: Set<Long>) {
		val snapshot = works.value ?: return
		for (work in snapshot) {
			if (work.id.mostSignificantBits in ids) {
				workScheduler.resume(work.id)
			}
		}
		onActionDone.call(ReversibleAction(R.string.downloads_resumed, null))
	}

	fun remove(ids: Set<Long>) {
		launchJob(Dispatchers.Default) {
			val snapshot = works.value ?: return@launchJob
			val uuids = HashSet<UUID>(ids.size)
			for (work in snapshot) {
				if (work.id.mostSignificantBits in ids) {
					uuids.add(work.id)
				}
			}
			workScheduler.delete(uuids)
			onActionDone.call(ReversibleAction(R.string.downloads_removed, null))
		}
	}

	fun removeCompleted() {
		launchJob(Dispatchers.Default) {
			workScheduler.removeCompleted()
			onActionDone.call(ReversibleAction(R.string.downloads_removed, null))
		}
	}

	fun snapshot(ids: LongSet): Collection<DownloadItemModel> {
		return works.value?.filterTo(ArrayList(ids.size)) { x -> x.id.mostSignificantBits in ids }.orEmpty()
	}

	fun allIds(): Set<Long> = works.value?.mapToSet {
		it.id.mostSignificantBits
	} ?: emptySet()

	fun expandCollapse(item: DownloadItemModel) {
		expanded.update {
			if (item.id in it) {
				it - item.id
			} else {
				it + item.id
			}
		}
	}

	private suspend fun List<WorkInfo>.toDownloadsList(exp: Set<UUID>): List<DownloadItemModel> {
		if (isEmpty()) {
			return emptyList()
		}
		val list = mapNotNullTo(ArrayList(size)) { it.toUiModel(it.id in exp) }
		list.sortByDescending { it.timestamp }
		return list
	}

	fun expandCollapseGroup(id: String) {
		expandedGroups.update { if (id in it) it - id else it + id }
	}

	fun revealGroup(id: String) {
		revealedGroups.update { if (id in it) emptySet() else setOf(id) }
	}

	private fun List<DownloadItemModel>.toUiList(groups: Set<String>, revealed: Set<String>): List<ListModel> {
		val sequences = filter { it.sequenceGroup != null }.groupBy { checkNotNull(it.sequenceGroup) }
		val result = sequences.map { (id, children) ->
			DownloadGroupModel(id, children.sortedBy { it.sequenceOrder }, id in groups, id in revealed)
		}
		val others = filter { it.sequenceGroup == null }
		return if (result.isEmpty()) others.toUngroupedUiList() else result + if (others.isEmpty()) emptyList() else others.toUngroupedUiList()
	}

	private fun List<DownloadItemModel>.toUngroupedUiList(): List<ListModel> {
		if (isEmpty()) {
			return emptyStateList()
		}
		val queued = LinkedList<ListModel>()
		val running = LinkedList<ListModel>()
		val destination = ArrayDeque<ListModel>((size * 1.4).toInt())
		var prevDate: DateTimeAgo? = null
		for (item in this) {
			when (item.workState) {
				WorkInfo.State.RUNNING -> running += item
				WorkInfo.State.BLOCKED,
				WorkInfo.State.ENQUEUED -> queued += item

				else -> {
					val date = calculateTimeAgo(item.timestamp)
					if (prevDate != date) {
						destination += if (date != null) {
							ListHeader(date)
						} else {
							ListHeader(R.string.unknown)
						}
					}
					prevDate = date
					destination += item
				}
			}
		}
		if (running.isNotEmpty()) {
			running.addFirst(ListHeader(R.string.in_progress))
		}
		destination.addAll(0, running)
		if (queued.isNotEmpty()) {
			queued.addFirst(ListHeader(R.string.queued))
		}
		destination.addAll(0, queued)
		return destination
	}

	private suspend fun WorkInfo.toUiModel(isExpanded: Boolean): DownloadItemModel? {
		val workData = outputData.takeUnless { it.isEmpty }
			?: progress.takeUnless { it.isEmpty }
			?: workScheduler.getInputData(id)
			?: return null
		val mangaId = DownloadState.getMangaId(workData)
		if (mangaId == 0L) return null
		val manga = getManga(mangaId) ?: return null
		val chapters = synchronized(chaptersCache) {
			chaptersCache.getOrPut(id) {
				observeChapters(manga, id)
			}
		}
		return DownloadItemModel(
			id = id,
			sequenceGroup = tags.firstOrNull { it.startsWith(SEQUENCE_GROUP_TAG) }?.removePrefix(SEQUENCE_GROUP_TAG),
			sequenceOrder = tags.firstOrNull { it.startsWith("sequence-order:") }?.removePrefix("sequence-order:")?.toIntOrNull() ?: 0,
			workState = state,
			manga = manga,
			error = DownloadState.getError(workData),
			isIndeterminate = DownloadState.isIndeterminate(workData),
			isPaused = DownloadState.isPaused(workData),
			max = DownloadState.getMax(workData),
			progress = DownloadState.getProgress(workData),
			eta = DownloadState.getEta(workData),
			isStuck = DownloadState.isStuck(workData),
			timestamp = DownloadState.getTimestamp(workData),
			chaptersDownloaded = DownloadState.getDownloadedChapters(workData),
			isExpanded = isExpanded,
			chapters = chapters,
		)
	}

	private suspend fun PendingDownload.toUiModel(isExpanded: Boolean): DownloadItemModel? {
		val manga = getManga(task.mangaId) ?: return null
		val chapters = MutableStateFlow<List<DownloadChapter>?>(emptyList())
		return DownloadItemModel(
			id = id, sequenceGroup = task.sequenceGroup, sequenceOrder = task.sequenceOrder, workState = WorkInfo.State.ENQUEUED,
			isIndeterminate = false, isPaused = task.isPaused, manga = manga, error = null,
			max = 0, progress = 0, eta = 0, isStuck = false, timestamp = timestamp,
			chaptersDownloaded = 0, isExpanded = isExpanded, chapters = chapters,
		)
	}

	private fun emptyStateList() = listOf(
		EmptyState(
			textPrimary = R.string.text_downloads_list_holder,
			textSecondary = 0,
			actionStringRes = 0,
		),
	)

	private suspend fun getManga(mangaId: Long): Manga? {
		mangaCache[mangaId]?.let {
			return it
		}
		return cacheMutex.withLock {
			mangaCache.getOrElse(mangaId) {
				mangaDataRepository.findMangaById(mangaId, withChapters = true)?.also {
					mangaCache[mangaId] = it
				} ?: return null
			}
		}
	}

	private fun observeChapters(manga: Manga, workId: UUID): StateFlow<List<DownloadChapter>?> = flow {
		val task = workScheduler.getTask(workId)
		val chapterIds = task?.chaptersIds
		val accountId = task?.accountId ?: accountSession.activeId
		val chapters = (if (manga.chapters.isNullOrEmpty()) tryLoad(manga) ?: manga else manga).chapters ?: return@flow

		suspend fun mapChapters(): List<DownloadChapter> {
			val size = chapterIds?.size ?: chapters.size
			val localChapters =
				localMangaRepository.findSavedManga(manga, accountId = accountId)?.manga?.chapters?.mapToSet { it.id }.orEmpty()
			return chapters.mapNotNullTo(ArrayList(size)) {
				if (chapterIds == null || it.id in chapterIds) {
					DownloadChapter(
						number = it.numberString(),
						name = it.name,
						isDownloaded = it.id in localChapters,
					)
				} else {
					null
				}
			}
		}
		emit(mapChapters())
		localStorageChanges.collect {
			if (it?.manga?.id == manga.id) {
				emit(mapChapters())
			}
		}
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.WhileSubscribed(5000), null)

	private suspend fun tryLoad(manga: Manga) = runCatchingCancellable {
		mangaRepositoryFactory.create(manga.source).getDetails(manga)
	}.getOrNull()
}
