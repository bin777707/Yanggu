package app.aether.account.data

import androidx.room.withTransaction
import app.aether.bookmarks.data.BookmarkEntity
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.MangaPrefsEntity
import app.aether.core.db.entity.MangaSourceEntity
import app.aether.explore.data.MangaSourcesRepository
import app.aether.favourites.data.FavouriteCategoryEntity
import app.aether.favourites.data.FavouriteEntity
import app.aether.history.data.HistoryEntity
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Moves the active account's user data in and out of the shared tables on switch.
 *
 * The shared tables keep only the active account's rows (their primary keys are manga
 * based), so switching is: snapshot outgoing rows into the account's encrypted
 * `account.bin`, hard-delete them from the shared tables, then restore the incoming
 * account's snapshot. Cache tables (tracks, track_logs, local_index, suggestions) are
 * cleared and rebuilt from the restored rows.
 */
@Singleton
class AccountDataSwitcher @Inject constructor(
	private val db: MangaDatabase,
	private val vault: AccountVault,
	private val sourcesRepository: MangaSourcesRepository,
) {

	/** Snapshots [accountId]'s rows into its encrypted file, then clears the shared tables. */
	suspend fun snapshotAndClear(accountId: Long, password: String?, requirePassword: Boolean = false): Boolean {
		val snapshot = readAccountSnapshot(accountId)
		if (!vault.write(accountId, password, snapshot, requirePassword)) return false
		clearSharedTables(accountId)
		return true
	}

	/** Writes [accountId]'s current rows into its encrypted file without clearing the tables. */
	suspend fun snapshotOnly(accountId: Long, password: String?, requirePassword: Boolean = false): Boolean {
		val snapshot = readAccountSnapshot(accountId)
		return vault.write(accountId, password, snapshot, requirePassword)
	}

	/** Restores [accountId]'s encrypted snapshot into the shared tables. */
	suspend fun restoreAccount(accountId: Long, password: String?): Boolean {
		val snapshot = vault.read(accountId, password) ?: return false
		db.withTransaction {
			clearSharedTables(accountId)
			// Restore manga first so the foreign keys on history/favourites/bookmarks resolve.
			for (m in snapshot.manga) {
				val tags = m.tags.map { it.toEntity() }
				db.getTagsDao().upsert(tags)
				db.getMangaDao().upsert(m.toEntity(), tags)
			}
			for (e in snapshot.history) {
				db.getHistoryDao().insert(
					HistoryEntity(
						mangaId = e.mangaId,
						createdAt = e.createdAt,
						updatedAt = e.updatedAt,
						chapterId = e.chapterId,
						page = e.page,
						scroll = e.scroll,
						percent = e.percent,
						deletedAt = 0L,
						chaptersCount = e.chaptersCount,
						accountId = accountId,
					),
				)
			}
			for (e in snapshot.categories) {
				db.getFavouriteCategoriesDao().upsert(
					FavouriteCategoryEntity(
						categoryId = e.categoryId,
						createdAt = e.createdAt,
						sortKey = e.sortKey,
						title = e.title,
						order = e.order,
						track = e.track,
						isVisibleInLibrary = e.isVisibleInLibrary,
						deletedAt = 0L,
						accountId = accountId,
					),
				)
			}
			for (e in snapshot.favourites) {
				db.getFavouritesDao().upsert(
					FavouriteEntity(
						mangaId = e.mangaId,
						categoryId = e.categoryId,
						sortKey = e.sortKey,
						isPinned = e.pinned,
						createdAt = e.createdAt,
						deletedAt = 0L,
						accountId = accountId,
					),
				)
			}
			for (e in snapshot.bookmarks) {
				db.getBookmarksDao().insert(
					BookmarkEntity(
						mangaId = e.mangaId,
						pageId = e.pageId,
						chapterId = e.chapterId,
						page = e.page,
						scroll = e.scroll,
						imageUrl = e.imageUrl,
						createdAt = e.createdAt,
						percent = e.percent,
						accountId = accountId,
					),
				)
			}
			// Overwrite the default catalog rows seeded by clearSharedTables with this
			// account's saved order/pinning/enabled state (upsert so account rows win).
			db.getSourcesDao().upsertAll(snapshot.sources.map { s ->
				MangaSourceEntity(
					source = s.source,
					isEnabled = s.isEnabled,
					sortKey = s.sortKey,
					addedIn = s.addedIn,
					lastUsedAt = s.lastUsedAt,
					isPinned = s.isPinned,
					cfState = s.cfState,
				)
			})
			for (e in snapshot.preferences) {
				db.getPreferencesDao().upsert(
					MangaPrefsEntity(
						mangaId = e.mangaId,
						mode = e.mode,
						cfBrightness = e.cfBrightness,
						cfContrast = e.cfContrast,
						cfInvert = e.cfInvert,
						cfGrayscale = e.cfGrayscale,
						cfBookEffect = e.cfBookEffect,
						titleOverride = e.titleOverride,
						coverUrlOverride = e.coverUrlOverride,
						contentRatingOverride = e.contentRatingOverride,
						accountId = accountId,
					),
				)
			}
			for (e in snapshot.tracks) {
				db.getTracksDao().upsert(
					app.aether.tracker.data.TrackEntity(
						mangaId = e.mangaId,
						lastChapterId = e.lastChapterId,
						newChapters = e.newChapters,
						lastCheckTime = e.lastCheckTime,
						lastChapterDate = e.lastChapterDate,
						lastResult = e.lastResult,
						lastError = e.lastError,
						accountId = accountId,
					),
				)
			}
			for (e in snapshot.trackLogs) {
				db.getTrackLogsDao().insert(
					app.aether.tracker.data.TrackLogEntity(
						mangaId = e.mangaId,
						chapters = e.chapters,
						createdAt = e.createdAt,
						isUnread = e.isUnread,
						accountId = accountId,
					),
				)
			}
			for (e in snapshot.localIndex) {
				db.getLocalMangaIndexDao().upsert(
					app.aether.local.data.index.LocalMangaIndexEntity(
						mangaId = e.mangaId,
						path = e.path,
						accountId = accountId,
					),
				)
			}
		}
		return true
	}

	/**
	 * Hard-deletes all per-account rows from the shared tables. The shared tables hold only
	 * the active account's rows (their primary keys are manga based), so a full wipe is what
	 * guarantees nothing from the previous account can leak into the next one.
	 */
	suspend fun clearSharedTables(accountId: Long) {
		db.withTransaction {
			db.getHistoryDao().deleteAll()
			db.getFavouritesDao().deleteAllRows()
			db.getFavouriteCategoriesDao().deleteAllRows()
			db.getBookmarksDao().deleteAllRows()
			db.getPreferencesDao().deleteAllRows()
			db.getTracksDao().clearAll()
			db.getTrackLogsDao().clearAll()
			db.getLocalMangaIndexDao().clearAll()
			db.getSuggestionDao().deleteAll()
			// The sources table is shared too: order/pinning/enabled are per-account state.
			// Wipe it so nothing of the outgoing account survives, then re-seed the built-in
			// catalog — an incoming account with a snapshot overwrites these defaults with
			// its own rows, a fresh one keeps them instead of an empty list.
			db.getSourcesDao().deleteAllRows()
			sourcesRepository.seedCatalogDefaults()
		}
	}

	private suspend fun readAccountSnapshot(accountId: Long): AccountVault.Snapshot {
		val history = db.getHistoryDao().findAllEntities(accountId).map {
			AccountVault.HistoryEntry(
				mangaId = it.mangaId,
				createdAt = it.createdAt,
				updatedAt = it.updatedAt,
				chapterId = it.chapterId,
				page = it.page,
				scroll = it.scroll,
				percent = it.percent,
				chaptersCount = it.chaptersCount,
			)
		}
		val favourites = db.getFavouritesDao().findAllEntities(accountId).map {
			AccountVault.FavouriteEntry(
				mangaId = it.mangaId,
				categoryId = it.categoryId,
				sortKey = it.sortKey,
				pinned = it.isPinned,
				createdAt = it.createdAt,
			)
		}
		val bookmarks = db.getBookmarksDao().findAllEntities(accountId).map {
			AccountVault.BookmarkEntry(
				mangaId = it.mangaId,
				pageId = it.pageId,
				chapterId = it.chapterId,
				page = it.page,
				scroll = it.scroll,
				imageUrl = it.imageUrl,
				createdAt = it.createdAt,
				percent = it.percent,
			)
		}
		val categories = db.getFavouriteCategoriesDao().findAll(accountId).map {
			AccountVault.CategoryEntry(
				categoryId = it.categoryId,
				createdAt = it.createdAt,
				sortKey = it.sortKey,
				title = it.title,
				order = it.order,
				track = it.track,
				isVisibleInLibrary = it.isVisibleInLibrary,
			)
		}
		val preferences = db.getPreferencesDao().getAll(accountId).map {
			AccountVault.PreferenceEntry(
				mangaId = it.mangaId,
				mode = it.mode,
				cfBrightness = it.cfBrightness,
				cfContrast = it.cfContrast,
				cfInvert = it.cfInvert,
				cfGrayscale = it.cfGrayscale,
				cfBookEffect = it.cfBookEffect,
				titleOverride = it.titleOverride,
				coverUrlOverride = it.coverUrlOverride,
				contentRatingOverride = it.contentRatingOverride,
			)
		}
		val mangaIds = buildSet {
			history.forEach { add(it.mangaId) }
			favourites.forEach { add(it.mangaId) }
			bookmarks.forEach { add(it.mangaId) }
			preferences.forEach { add(it.mangaId) }
			db.getTracksDao().findAllEntities(accountId).forEach { add(it.mangaId) }
			db.getLocalMangaIndexDao().findAllEntities(accountId).forEach { add(it.mangaId) }
		}
		val manga = mangaIds.mapNotNull { id ->
			db.getMangaDao().find(id)?.let { app.aether.backups.data.model.MangaBackup(it) }
		}
		val tracks = db.getTracksDao().findAllEntities(accountId).map {
			AccountVault.TrackEntry(
				mangaId = it.mangaId,
				lastChapterId = it.lastChapterId,
				newChapters = it.newChapters,
				lastCheckTime = it.lastCheckTime,
				lastChapterDate = it.lastChapterDate,
				lastResult = it.lastResult,
				lastError = it.lastError,
			)
		}
		val trackLogs = db.getTrackLogsDao().findAllEntities(accountId).map {
			AccountVault.TrackLogEntry(
				mangaId = it.mangaId,
				chapters = it.chapters,
				createdAt = it.createdAt,
				isUnread = it.isUnread,
			)
		}
		val localIndex = db.getLocalMangaIndexDao().findAllEntities(accountId).map {
			AccountVault.LocalIndexEntry(mangaId = it.mangaId, path = it.path)
		}
		val sources = db.getSourcesDao().findAllRaw().map {
			AccountVault.SourceEntry(
				source = it.source,
				isEnabled = it.isEnabled,
				sortKey = it.sortKey,
				addedIn = it.addedIn,
				lastUsedAt = it.lastUsedAt,
				isPinned = it.isPinned,
				cfState = it.cfState,
			)
		}
		return AccountVault.Snapshot(
			history = history,
			favourites = favourites,
			bookmarks = bookmarks,
			categories = categories,
			preferences = preferences,
			tracks = tracks,
			trackLogs = trackLogs,
			localIndex = localIndex,
			manga = manga,
			sources = sources,
		)
	}
}
