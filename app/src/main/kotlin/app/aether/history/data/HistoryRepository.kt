package app.aether.history.data

import androidx.room.withTransaction
import dagger.Reusable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.toEntity
import app.aether.core.db.entity.toManga
import app.aether.core.db.entity.toMangaList
import app.aether.core.db.entity.toMangaTags
import app.aether.core.db.entity.toMangaTagsList
import app.aether.core.model.MangaHistory
import app.aether.core.model.isLocal
import app.aether.core.model.isNsfw
import app.aether.core.model.toMangaSources
import app.aether.account.data.AccountSession
import app.aether.core.parser.MangaDataRepository
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.ProgressIndicatorMode
import app.aether.core.ui.util.ReversibleHandle
import app.aether.history.domain.model.MangaWithHistory
import app.aether.list.domain.ListFilterOption
import app.aether.list.domain.ListSortOrder
import app.aether.list.domain.ReadingProgress
import app.aether.local.data.index.LocalMangaIndex
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaSource
import app.aether.parsers.model.MangaTag
import app.aether.parsers.util.findById
import app.aether.parsers.util.levenshteinDistance
import app.aether.search.domain.SearchKind
import app.aether.tracker.domain.CheckNewChaptersUseCase
import javax.inject.Inject
import javax.inject.Provider

@Reusable
class HistoryRepository @Inject constructor(
	private val db: MangaDatabase,
	private val settings: AppSettings,
	private val mangaRepository: MangaDataRepository,
	private val localObserver: HistoryLocalObserver,
	private val newChaptersUseCaseProvider: Provider<CheckNewChaptersUseCase>,
	private val accountSession: AccountSession,
	private val localMangaIndex: LocalMangaIndex,
) {

	suspend fun getList(offset: Int, limit: Int): List<Manga> {
		val entities = db.getHistoryDao().findAll(accountSession.activeId, offset, limit)
		return entities.map { it.toManga() }.preferLocalVariants()
	}

	suspend fun search(query: String, kind: SearchKind, limit: Int): List<Manga> {
		val dao = db.getHistoryDao()
		val q = "%$query%"
		val entities = when (kind) {
			SearchKind.SIMPLE,
			SearchKind.TITLE -> dao.searchByTitle(accountSession.activeId, q, limit).sortedBy { it.manga.title.levenshteinDistance(query) }

			SearchKind.AUTHOR -> dao.searchByAuthor(accountSession.activeId, q, limit)
			SearchKind.TAG -> dao.searchByTag(accountSession.activeId, q, limit)
		}
		return entities.toMangaList().preferLocalVariants()
	}

	suspend fun getLastOrNull(): Manga? {
		val entity = db.getHistoryDao().findAll(accountSession.activeId, 0, 1).firstOrNull() ?: return null
		return entity.toManga().let { it.preferLocalVariant() }
	}

	fun observeLast(): Flow<Manga?> {
		return localObserver.observeLast().map { it.firstOrNull()?.manga }
	}

	fun observeAll(): Flow<List<Manga>> {
		return localObserver.observeAll().map { list -> list.map { it.manga } }
	}

	fun observeAll(limit: Int): Flow<List<Manga>> {
		return localObserver.observeAll(limit).map { list -> list.map { it.manga } }
	}

	fun observeAllWithHistory(
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	): Flow<List<MangaWithHistory>> {
		if (ListFilterOption.Downloaded in filterOptions) {
			return localObserver.observeAll(order, filterOptions, limit)
		}
		return localObserver.observeAllPreferLocal(order, filterOptions, limit)
	}

	fun observeOne(id: Long): Flow<MangaHistory?> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getHistoryDao().observe(id, accountId).map {
				it?.toMangaHistory()
			}
		}
	}

	suspend fun addOrUpdate(manga: Manga, chapterId: Long, page: Int, scroll: Int, percent: Float, force: Boolean) {
		if (!force && shouldSkip(manga)) {
			return
		}
		assert(manga.chapters != null)
		db.withTransaction {
			mangaRepository.storeManga(manga, replaceExisting = true)
			val branch = manga.chapters?.findById(chapterId)?.branch
			db.getHistoryDao().upsert(
				HistoryEntity(
					mangaId = manga.id,
					createdAt = System.currentTimeMillis(),
					updatedAt = System.currentTimeMillis(),
					chapterId = chapterId,
					page = page,
					scroll = scroll.toFloat(), // we migrate to int, but decide to not update database
					percent = percent,
					chaptersCount = manga.chapters?.count { it.branch == branch } ?: 0,
					deletedAt = 0L,
					accountId = accountSession.activeId,
				),
			)
			newChaptersUseCaseProvider.get()(manga, chapterId)
		}
	}

	suspend fun getOne(manga: Manga): MangaHistory? {
		return db.getHistoryDao().find(manga.id, accountSession.activeId)?.recoverIfNeeded(manga)?.toMangaHistory()
	}

	suspend fun getProgress(mangaId: Long, mode: ProgressIndicatorMode): ReadingProgress? {
		val entity = db.getHistoryDao().find(mangaId, accountSession.activeId) ?: return null
		val fixedPercent = if (ReadingProgress.isCompleted(entity.percent)) 1f else entity.percent
		return ReadingProgress(
			percent = fixedPercent,
			totalChapters = entity.chaptersCount,
			mode = mode,
		).takeIf { it.isValid() }
	}

	suspend fun clear() {
		db.getHistoryDao().clear(accountSession.activeId)
	}

	suspend fun delete(manga: Manga) = db.withTransaction {
		db.getHistoryDao().delete(manga.id, accountSession.activeId)
		mangaRepository.gcChaptersCache()
	}

	suspend fun deleteAfter(minDate: Long) = db.withTransaction {
		db.getHistoryDao().deleteAfter(minDate, accountSession.activeId)
		mangaRepository.gcChaptersCache()
	}

	suspend fun deleteNotFavorite() = db.withTransaction {
		db.getHistoryDao().deleteNotFavorite(accountSession.activeId)
		mangaRepository.gcChaptersCache()
	}

	suspend fun delete(ids: Collection<Long>): ReversibleHandle {
		db.withTransaction {
			for (id in ids) {
				db.getHistoryDao().delete(id, accountSession.activeId)
			}
			mangaRepository.gcChaptersCache()
		}
		return ReversibleHandle {
			recover(ids)
		}
	}

	/**
	 * Try to replace one manga with another one
	 * Useful for replacing saved manga on deleting it with remote source
	 */
	suspend fun deleteOrSwap(manga: Manga, alternative: Manga?) {
		if (alternative == null || db.getMangaDao().update(alternative.toEntity()) <= 0) {
			delete(manga)
		}
	}

	suspend fun getPopularTags(limit: Int): List<MangaTag> {
		return db.getHistoryDao().findPopularTags(accountSession.activeId, limit).toMangaTagsList()
	}

	suspend fun getPopularSources(limit: Int): List<MangaSource> {
		return db.getHistoryDao().findPopularSources(accountSession.activeId, limit).toMangaSources()
	}

	fun shouldSkip(manga: Manga): Boolean = settings.isIncognitoModeEnabled(manga.isNsfw())

	fun observeShouldSkip(manga: Manga): Flow<Boolean> {
		return settings.observe(AppSettings.KEY_INCOGNITO_MODE, AppSettings.KEY_INCOGNITO_NSFW)
			.map { shouldSkip(manga) }
			.distinctUntilChanged()
	}

	private suspend fun recover(ids: Collection<Long>) {
		db.withTransaction {
			for (id in ids) {
				db.getHistoryDao().recover(id, accountSession.activeId)
			}
		}
	}

	private suspend fun HistoryEntity.recoverIfNeeded(manga: Manga): HistoryEntity {
		val chapters = manga.chapters
		if (manga.isLocal || chapters.isNullOrEmpty() || chapters.findById(chapterId) != null) {
			return this
		}
		val newChapterId = chapters.getOrNull(
			(chapters.size * percent).toInt(),
		)?.id ?: return this
		val newEntity = copy(chapterId = newChapterId)
		db.getHistoryDao().update(newEntity)
		return newEntity
	}

	private fun HistoryWithManga.toManga() = manga.toManga(tags.toMangaTags(), null)

	/** Local-first variant used by non-UI consumers (shortcuts, last-read rows). */
	private suspend fun Manga.preferLocalVariant(): Manga =
		if (isLocal) this else localMangaIndex.get(id, withDetails = false)?.manga ?: this

	private suspend fun List<Manga>.preferLocalVariants(): List<Manga> = coroutineScope {
		val io = Dispatchers.IO.limitedParallelism(6)
		map { manga -> async(io) { manga.preferLocalVariant() } }.awaitAll()
	}
}
