package app.aether.favourites.domain

import app.aether.account.data.AccountSession
import dagger.Reusable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.toManga
import app.aether.core.db.entity.toMangaTags
import app.aether.favourites.data.FavouriteManga
import app.aether.list.domain.ListFilterOption
import app.aether.list.domain.ListSortOrder
import app.aether.local.data.index.LocalMangaIndex
import app.aether.local.domain.LocalObserveMapper
import app.aether.parsers.model.Manga
import javax.inject.Inject

@Reusable
class LocalFavoritesObserver @Inject constructor(
	localMangaIndex: LocalMangaIndex,
	private val db: MangaDatabase,
	private val accountSession: AccountSession,
) : LocalObserveMapper<FavouriteManga, Manga>(localMangaIndex) {

	fun observeAll(
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	): Flow<List<Manga>> = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getFavouritesDao().observeAll(order, filterOptions, limit, accountId).mapToLocal()
	}

	/** Every favourite, downloaded or not; downloaded ones switch to their local instance. */
	fun observeAllPreferLocal(
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	): Flow<List<Manga>> = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getFavouritesDao().observeAll(order, filterOptions, limit, accountId).mapPreferLocal()
	}

	fun observeAllPreferLocal(
		categoryId: Long,
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	): Flow<List<Manga>> = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getFavouritesDao().observeAll(categoryId, order, filterOptions, limit, accountId).mapPreferLocal()
	}

	fun observeAll(
		categoryId: Long,
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	): Flow<List<Manga>> = accountSession.activeIdFlow.flatMapLatest { accountId ->
		db.getFavouritesDao().observeAll(categoryId, order, filterOptions, limit, accountId).mapToLocal()
	}

	override fun toManga(e: FavouriteManga) = e.manga.toManga(e.tags.toMangaTags(), null)

	override fun toResult(e: FavouriteManga, manga: Manga) = manga
}
