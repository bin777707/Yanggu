package app.aether.download.domain

import androidx.work.WorkInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import app.aether.core.parser.MangaDataRepository
import app.aether.download.ui.worker.DownloadWorker
import app.aether.local.data.LocalMangaRepository
import app.aether.parsers.model.Manga
import app.aether.parsers.util.mapToSet
import app.aether.parsers.util.runCatchingCancellable
import java.util.UUID
import javax.inject.Inject

/**
 * Verifies the download records against what is actually stored on disk.
 *
 * A download can report success and still leave nothing behind (or only a part of the
 * chapters) when the process was killed, storage ran out or a page failed and the task
 * stayed paused. This walks every finished / errored download and checks that the
 * chapters it was supposed to fetch are really readable from local storage.
 */
class DownloadSelfCheck @Inject constructor(
	private val scheduler: DownloadWorker.Scheduler,
	private val mangaDataRepository: MangaDataRepository,
	private val localMangaRepository: LocalMangaRepository,
) {

	data class Failure(
		val workId: UUID,
		val manga: Manga,
		val missingChapters: Int,
		val reason: Reason,
	)

	enum class Reason { NOTHING_ON_DISK, INCOMPLETE, FAILED }

	suspend operator fun invoke(): List<Failure> = coroutineScope {
		scheduler.getWorks()
			.filter { it.state.isFinished || DownloadState.getError(it.progress) != null }
			.map { work -> async(Dispatchers.Default) { inspect(work) } }
			.awaitAll()
			.filterNotNull()
	}

	private suspend fun inspect(work: WorkInfo): Failure? {
		if (work.state == WorkInfo.State.CANCELLED) {
			return null // cancelled on purpose, nothing to repair
		}
		val task = scheduler.getTask(work.id) ?: return null
		if (task.mangaId == 0L) {
			return null
		}
		val manga = mangaDataRepository.findMangaById(task.mangaId, withChapters = true) ?: return null
		val local = runCatchingCancellable {
			localMangaRepository.findSavedManga(manga, withDetails = true, accountId = task.accountId)
		}.getOrNull()
		if (local == null) {
			return Failure(
				workId = work.id,
				manga = manga,
				missingChapters = 0,
				reason = if (work.state == WorkInfo.State.FAILED) Reason.FAILED else Reason.NOTHING_ON_DISK,
			)
		}
		val expected = task.chaptersIds?.toSet() ?: manga.chapters?.mapToSet { it.id }.orEmpty()
		val actual = local.manga.chapters?.mapToSet { it.id }.orEmpty()
		val missing = expected - actual
		if (missing.isEmpty()) {
			return null
		}
		return Failure(
			workId = work.id,
			manga = manga,
			missingChapters = missing.size,
			reason = Reason.INCOMPLETE,
		)
	}
}
