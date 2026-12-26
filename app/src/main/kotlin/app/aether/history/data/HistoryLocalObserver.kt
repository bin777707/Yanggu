package app.aether.history.data

import app.aether.account.data.AccountSession
import dagger.Reusable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.toManga
import app.aether.core.db.entity.toMangaTags
import app.aether.history.domain.model.MangaWithHistory
import app.aether.list.domain.ListFilterOption
import app.aether.list.domain.ListSortOrder
import app.aether.local.data.index.LocalMangaIndex
import app.aether.local.domain.LocalObserveMapper
import app.aether.parsers.model.Manga
import javax.inject.Inject

@Reusable
class HistoryLocalObserver @Inject constructor(
	localMangaIndex: LocalMangaIndex,
	private val db: MangaDatabase,
	private val accountSession: AccountSession,
) : LocalObserveMapper<HistoryWithManga, MangaWithHistory>(localMangaIndex) {

	fun observeAll(
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	) = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getHistoryDao().observeAll(order, filterOptions, limit, accountId).mapToLocal()
	}

	/** Every history entry; downloaded ones switch to their local instance. */
	fun observeAllPreferLocal(
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	) = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getHistoryDao().observeAll(order, filterOptions, limit, accountId).mapPreferLocal()
	}

	/** Last read history entry; a downloaded book resolves to its local instance. */
	fun observeLast(): Flow<List<MangaWithHistory>> = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getHistoryDao().observeAll(accountId, 1).mapPreferLocal()
	}

	/** Every history entry; downloaded ones switch to their local instance. */
	fun observeAll(): Flow<List<MangaWithHistory>> = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getHistoryDao().observeAll(accountId).mapPreferLocal()
	}

	/** First [limit] history entries; downloaded ones switch to their local instance. */
	fun observeAll(limit: Int): Flow<List<MangaWithHistory>> = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getHistoryDao().observeAll(accountId, limit).mapPreferLocal()
	}

	override fun toManga(e: HistoryWithManga) = e.manga.toManga(e.tags.toMangaTags(), null)

	override fun toResult(e: HistoryWithManga, manga: Manga) = MangaWithHistory(
		manga = manga,
		history = e.history.toMangaHistory(),
	)
}
