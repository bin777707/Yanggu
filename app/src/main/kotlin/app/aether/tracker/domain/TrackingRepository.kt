package app.aether.tracker.domain

import androidx.annotation.VisibleForTesting
import androidx.room.withTransaction
import dagger.Reusable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.onStart
import app.aether.account.data.AccountSession
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.toManga
import app.aether.core.db.entity.toMangaTags
import app.aether.core.prefs.AppSettings
import app.aether.core.util.ext.mapItems
import app.aether.core.util.ext.toInstantOrNull
import app.aether.details.domain.ProgressUpdateUseCase
import app.aether.list.domain.ListFilterOption
import app.aether.parsers.model.Manga
import app.aether.parsers.util.ifZero
import app.aether.tracker.data.TrackEntity
import app.aether.tracker.data.TrackLogEntity
import app.aether.tracker.data.toTrackingLogItem
import app.aether.tracker.domain.model.MangaTracking
import app.aether.tracker.domain.model.MangaUpdates
import app.aether.tracker.domain.model.TrackingLogItem
import java.util.concurrent.atomic.AtomicBoolean
import javax.inject.Inject

private const val NO_ID = 0L
private const val MAX_LOG_SIZE = 120

@Reusable
class TrackingRepository @Inject constructor(
	private val db: MangaDatabase,
	private val settings: AppSettings,
	private val progressUpdateUseCase: ProgressUpdateUseCase,
	private val accountSession: AccountSession,
) {

	private var isGcCalled = AtomicBoolean(false)

	suspend fun getNewChaptersCount(mangaId: Long): Int {
		return db.getTracksDao().findNewChapters(mangaId, accountSession.activeId)
	}

	fun observeNewChaptersCount(mangaId: Long): Flow<Int> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getTracksDao().observeNewChapters(mangaId, accountId)
		}
	}

	@Deprecated("")
	fun observeUpdatedMangaCount(): Flow<Int> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getTracksDao().observeUpdateMangaCount(accountId)
		}.onStart { gcIfNotCalled() }
	}

	fun observeUnreadUpdatesCount(): Flow<Int> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getTrackLogsDao().observeUnreadCount(accountId)
		}
	}

	fun observeUpdatedManga(limit: Int, filterOptions: Set<ListFilterOption>): Flow<List<MangaTracking>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getTracksDao().observeUpdatedManga(limit, filterOptions, accountId)
				.mapItems {
					MangaTracking(
						manga = it.manga.toManga(it.tags.toMangaTags(), null),
						lastChapterId = it.track.lastChapterId,
						lastCheck = it.track.lastCheckTime.toInstantOrNull(),
						lastChapterDate = it.track.lastChapterDate.toInstantOrNull(),
						newChapters = it.track.newChapters,
					)
				}
		}.distinctUntilChanged()
			.onStart { gcIfNotCalled() }
	}

	suspend fun getTracks(offset: Int, limit: Int): List<MangaTracking> {
		return db.getTracksDao().findAll(accountId = accountSession.activeId, offset = offset, limit = limit).map {
			MangaTracking(
				manga = it.manga.toManga(emptySet(), null),
				lastChapterId = it.track.lastChapterId,
				lastCheck = it.track.lastCheckTime.toInstantOrNull(),
				lastChapterDate = it.track.lastChapterDate.toInstantOrNull(),
				newChapters = it.track.newChapters,
			)
		}
	}

	@Deprecated("")
	suspend fun getTrack(manga: Manga): MangaTracking {
		return getTrackOrNull(manga) ?: MangaTracking(
			manga = manga,
			lastChapterId = NO_ID,
			lastCheck = null,
			lastChapterDate = null,
			newChapters = 0,
		)
	}

	suspend fun getTrackOrNull(manga: Manga): MangaTracking? {
		val track = db.getTracksDao().find(manga.id, accountSession.activeId) ?: return null
		return MangaTracking(
			manga = manga,
			lastChapterId = track.lastChapterId,
			lastCheck = track.lastCheckTime.toInstantOrNull(),
			lastChapterDate = track.lastChapterDate.toInstantOrNull(),
			newChapters = track.newChapters,
		)
	}

	@VisibleForTesting
	suspend fun deleteTrack(mangaId: Long) {
		db.getTracksDao().delete(mangaId, accountSession.activeId)
	}

	fun observeTrackingLog(limit: Int, filterOptions: Set<ListFilterOption>): Flow<List<TrackingLogItem>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getTrackLogsDao().observeAll(limit, filterOptions, accountId)
				.mapItems { it.toTrackingLogItem() }
		}.onStart { gcIfNotCalled() }
	}

	suspend fun getLogsCount() = db.getTrackLogsDao().count(accountSession.activeId)

	suspend fun clearLogs() = db.getTrackLogsDao().clear(accountSession.activeId)

	suspend fun clearCounters() = db.getTracksDao().clearCounters(accountSession.activeId)

	suspend fun markAsRead(trackLogId: Long) = db.getTrackLogsDao().markAsRead(trackLogId, accountSession.activeId)

	suspend fun gc() = db.withTransaction {
		db.getTracksDao().gc(accountSession.activeId)
		db.getTrackLogsDao().run {
			gc(accountSession.activeId)
			trim(MAX_LOG_SIZE, accountSession.activeId)
		}
	}

	suspend fun saveUpdates(updates: MangaUpdates) {
		db.withTransaction {
			val track = getOrCreateTrack(updates.manga.id).mergeWith(updates)
			db.getTracksDao().upsert(track)
			if (updates is MangaUpdates.Success && updates.isValid && updates.newChapters.isNotEmpty()) {
				progressUpdateUseCase(updates.manga)
				val logEntity = TrackLogEntity(
					mangaId = updates.manga.id,
					chapters = updates.newChapters.joinToString("\n") { x -> x.name },
					createdAt = System.currentTimeMillis(),
					isUnread = true,
					accountId = accountSession.activeId,
				)
				db.getTrackLogsDao().insert(logEntity)
			}
		}
	}

	suspend fun clearUpdates(ids: Collection<Long>) {
		when {
			ids.isEmpty() -> return
			ids.size == 1 -> db.getTracksDao().clearCounter(ids.single(), accountSession.activeId)
			else -> db.withTransaction {
				for (id in ids) {
					db.getTracksDao().clearCounter(id, accountSession.activeId)
				}
			}
		}
	}

	suspend fun mergeWith(tracking: MangaTracking) {
		val entity = TrackEntity(
			mangaId = tracking.manga.id,
			lastChapterId = tracking.lastChapterId,
			newChapters = tracking.newChapters,
			lastCheckTime = tracking.lastCheck?.toEpochMilli() ?: 0L,
			lastChapterDate = tracking.lastChapterDate?.toEpochMilli() ?: 0L,
			lastResult = TrackEntity.RESULT_EXTERNAL_MODIFICATION,
			lastError = null,
			accountId = accountSession.activeId,
		)
		db.getTracksDao().upsert(entity)
	}

	suspend fun getCategoriesCount(): IntArray {
		val categories = db.getFavouriteCategoriesDao().findAll(accountSession.activeId)
		return intArrayOf(
			categories.count { it.track },
			categories.size,
		)
	}

	suspend fun updateTracks() = db.withTransaction {
		val dao = db.getTracksDao()
		val accountId = accountSession.activeId
		dao.gc(accountId)
		val ids = dao.findAllIds(accountId).toMutableSet()
		val size = ids.size
		// history
		if (AppSettings.TRACK_HISTORY in settings.trackSources) {
			val historyIds = db.getHistoryDao().findAllIds(accountId)
				for (mangaId in historyIds) {
					if (!ids.remove(mangaId)) {
						dao.upsert(TrackEntity.create(mangaId, accountId))
					}
				}
		}
		// favorites
		if (AppSettings.TRACK_FAVOURITES in settings.trackSources) {
			val favoritesIds = db.getFavouritesDao().findIdsWithTrack(accountId)
			for (mangaId in favoritesIds) {
				if (!ids.remove(mangaId)) {
					dao.upsert(TrackEntity.create(mangaId, accountId))
				}
			}
		}
		// remove unused
		for (mangaId in ids) {
			dao.delete(mangaId, accountId)
		}
		size - ids.size
	}

	private suspend fun getOrCreateTrack(mangaId: Long): TrackEntity {
		return db.getTracksDao().find(mangaId, accountSession.activeId)
			?: TrackEntity.create(mangaId, accountSession.activeId)
	}

	private fun TrackEntity.mergeWith(updates: MangaUpdates): TrackEntity {
		return when (updates) {
			is MangaUpdates.Failure -> TrackEntity(
				mangaId = mangaId,
				lastChapterId = lastChapterId,
				newChapters = newChapters,
				lastCheckTime = System.currentTimeMillis(),
				lastChapterDate = lastChapterDate,
				lastResult = TrackEntity.RESULT_FAILED,
				lastError = updates.error?.toString(),
				accountId = accountId,
			)

			is MangaUpdates.Success -> TrackEntity(
				mangaId = mangaId,
				lastChapterId = updates.manga.getChapters(updates.branch).lastOrNull()?.id ?: NO_ID,
				newChapters = if (updates.isValid) newChapters + updates.newChapters.size else 0,
				lastCheckTime = System.currentTimeMillis(),
				lastChapterDate = updates.lastChapterDate().ifZero { lastChapterDate },
				lastResult = if (updates.isNotEmpty()) TrackEntity.RESULT_HAS_UPDATE else TrackEntity.RESULT_NO_UPDATE,
				lastError = null,
				accountId = accountId,
			)
		}
	}

	private suspend fun gcIfNotCalled() {
		if (isGcCalled.compareAndSet(false, true)) {
			gc()
		}
	}
}
