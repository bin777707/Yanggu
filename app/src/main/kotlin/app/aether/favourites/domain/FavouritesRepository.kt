package app.aether.favourites.domain

import androidx.room.withTransaction
import dagger.Reusable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.onStart
import app.aether.account.data.AccountSession
import app.aether.core.db.MangaDatabase
import app.aether.core.db.TABLE_FAVOURITES
import app.aether.core.db.TABLE_FAVOURITE_CATEGORIES
import app.aether.core.db.entity.toEntities
import app.aether.core.db.entity.toEntity
import app.aether.core.db.entity.toMangaList
import app.aether.core.model.FavouriteCategory
import app.aether.core.model.isLocal
import app.aether.core.model.toMangaSources
import app.aether.core.ui.util.ReversibleHandle
import app.aether.core.util.ext.mapItems
import app.aether.favourites.data.FavouriteCategoryEntity
import app.aether.favourites.data.FavouriteEntity
import app.aether.favourites.data.toFavouriteCategory
import app.aether.favourites.data.toMangaList
import app.aether.favourites.domain.model.Cover
import app.aether.list.domain.ListFilterOption
import app.aether.list.domain.ListSortOrder
import app.aether.local.data.index.LocalMangaIndex
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaSource
import app.aether.parsers.util.ifNullOrEmpty
import app.aether.parsers.util.levenshteinDistance
import app.aether.search.domain.SearchKind
import javax.inject.Inject

@Reusable
class FavouritesRepository @Inject constructor(
	private val db: MangaDatabase,
	private val localObserver: LocalFavoritesObserver,
	private val accountSession: AccountSession,
	private val localMangaIndex: LocalMangaIndex,
) {

	suspend fun getAllManga(): List<Manga> {
		val entities = db.getFavouritesDao().findAll(accountSession.activeId)
		return entities.toMangaList().preferLocalVariants()
	}

	suspend fun getLastManga(limit: Int): List<Manga> {
		val entities = db.getFavouritesDao().findLast(accountSession.activeId, limit)
		return entities.toMangaList().preferLocalVariants()
	}

	suspend fun search(query: String, kind: SearchKind, limit: Int): List<Manga> {
		val dao = db.getFavouritesDao()
		val q = "%$query%"
		val entities = when (kind) {
			SearchKind.SIMPLE,
			SearchKind.TITLE -> dao.searchByTitle(accountSession.activeId, q, limit).sortedBy { it.manga.title.levenshteinDistance(query) }

			SearchKind.AUTHOR -> dao.searchByAuthor(accountSession.activeId, q, limit)
			SearchKind.TAG -> dao.searchByTag(accountSession.activeId, q, limit)
		}
		return entities.toMangaList().preferLocalVariants()
	}

	fun observeAll(order: ListSortOrder, filterOptions: Set<ListFilterOption>, limit: Int): Flow<List<Manga>> {
		if (ListFilterOption.Downloaded in filterOptions) {
			return localObserver.observeAll(order, filterOptions, limit)
		}
		return localObserver.observeAllPreferLocal(order, filterOptions, limit)
	}

	suspend fun getManga(categoryId: Long): List<Manga> {
		val entities = db.getFavouritesDao().findAll(accountSession.activeId, categoryId)
		return entities.toMangaList().preferLocalVariants()
	}

	fun observeAll(
		categoryId: Long,
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	): Flow<List<Manga>> {
		if (ListFilterOption.Downloaded in filterOptions) {
			return localObserver.observeAll(categoryId, order, filterOptions, limit)
		}
		return localObserver.observeAllPreferLocal(categoryId, order, filterOptions, limit)
	}

	fun observeAll(categoryId: Long, filterOptions: Set<ListFilterOption>, limit: Int): Flow<List<Manga>> {
		return observeOrder(categoryId)
			.flatMapLatest { order -> observeAll(categoryId, order, filterOptions, limit) }
	}

	fun observeMangaCount(): Flow<Int> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getFavouritesDao().observeMangaCount(accountId)
		}.distinctUntilChanged()
	}

	fun observeCategories(): Flow<List<FavouriteCategory>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getFavouriteCategoriesDao().observeAll(accountId).mapItems {
				it.toFavouriteCategory()
			}
		}.distinctUntilChanged()
	}

	fun observeCategoriesForLibrary(): Flow<List<FavouriteCategory>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getFavouriteCategoriesDao().observeAllVisible(accountId).mapItems {
				it.toFavouriteCategory()
			}
		}.distinctUntilChanged()
	}

	fun observeCategoriesWithCovers(): Flow<Map<FavouriteCategory, List<Cover>>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.invalidationTracker.createFlow(
				TABLE_FAVOURITES,
				TABLE_FAVOURITE_CATEGORIES,
			).mapLatest {
				// Collect the raw rows inside one read-only transaction, then resolve local
				// covers outside it: preferLocalCovers() reads local files and may trigger a
				// full index rebuild, which must not extend the transaction or nest one.
				val raw = db.withTransaction {
					val categories = db.getFavouriteCategoriesDao().findAll(accountId)
					val res = LinkedHashMap<FavouriteCategory, List<Cover>>(categories.size)
					for (entity in categories) {
						val cat = entity.toFavouriteCategory()
						res[cat] = db.getFavouritesDao().findCovers(
							categoryId = cat.id,
							order = cat.order,
							accountId = accountId,
						)
					}
					res
				}
				LinkedHashMap<FavouriteCategory, List<Cover>>(raw.size).also { out ->
					for ((cat, covers) in raw) out[cat] = covers.preferLocalCovers()
				}
			}
		}.distinctUntilChanged()
	}

	suspend fun getAllFavoritesCovers(order: ListSortOrder, limit: Int): List<Cover> {
		return db.getFavouritesDao().findCovers(order, limit, accountSession.activeId)
			.preferLocalCovers()
	}

	fun observeCategory(id: Long): Flow<FavouriteCategory?> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getFavouriteCategoriesDao().observe(id, accountId)
				.map { it?.toFavouriteCategory() }
		}
	}

	fun observeCategoriesIds(mangaId: Long): Flow<Set<Long>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getFavouritesDao().observeIds(mangaId, accountId).map { it.toSet() }
		}
	}

	fun observeCategories(mangaId: Long): Flow<Set<FavouriteCategory>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getFavouritesDao().observeCategories(mangaId, accountId).map {
				it.mapTo(LinkedHashSet(it.size)) { x -> x.toFavouriteCategory() }
			}
		}
	}

	suspend fun getCategory(id: Long): FavouriteCategory {
		return db.getFavouriteCategoriesDao().find(id.toInt(), accountSession.activeId).toFavouriteCategory()
	}

	suspend fun isFavorite(mangaId: Long): Boolean {
		return db.getFavouritesDao().findCategoriesCount(mangaId, accountSession.activeId) != 0
	}

	suspend fun getCategoriesIds(mangaId: Long): Set<Long> {
		return db.getFavouritesDao().findCategoriesIds(mangaId, accountSession.activeId).toSet()
	}

	suspend fun findPopularSources(categoryId: Long, limit: Int): List<MangaSource> {
		return db.getFavouritesDao().run {
			if (categoryId == 0L) {
				findPopularSources(accountSession.activeId, limit)
			} else {
				findPopularSources(accountSession.activeId, categoryId, limit)
			}
		}.toMangaSources()
	}

	suspend fun createCategory(
		title: String,
		sortOrder: ListSortOrder,
		isTrackerEnabled: Boolean,
		isVisibleOnShelf: Boolean,
	): FavouriteCategory {
		val entity = FavouriteCategoryEntity(
			title = title,
			createdAt = System.currentTimeMillis(),
			sortKey = db.getFavouriteCategoriesDao().getNextSortKey(accountSession.activeId),
			categoryId = 0,
			order = sortOrder.name,
			track = isTrackerEnabled,
			deletedAt = 0L,
			isVisibleInLibrary = isVisibleOnShelf,
			accountId = accountSession.activeId,
		)
		val id = db.getFavouriteCategoriesDao().insert(entity)
		val category = entity.toFavouriteCategory(id)
		return category
	}

	suspend fun updateCategory(
		id: Long,
		title: String,
		sortOrder: ListSortOrder,
		isTrackerEnabled: Boolean,
		isVisibleOnShelf: Boolean,
	) {
		db.getFavouriteCategoriesDao().update(id, accountSession.activeId, title, sortOrder.name, isTrackerEnabled, isVisibleOnShelf)
	}

	suspend fun updateCategory(id: Long, isVisibleInLibrary: Boolean) {
		db.getFavouriteCategoriesDao().updateVisibility(id, accountSession.activeId, isVisibleInLibrary)
	}

	suspend fun updateCategoryTracking(id: Long, isTrackingEnabled: Boolean) {
		db.getFavouriteCategoriesDao().updateTracking(id, accountSession.activeId, isTrackingEnabled)
	}

	suspend fun removeCategories(ids: Collection<Long>) {
		db.withTransaction {
			for (id in ids) {
				db.getFavouritesDao().deleteAll(id, accountSession.activeId)
				db.getFavouriteCategoriesDao().delete(id, accountSession.activeId)
			}
			db.getChaptersDao().gc()
		}
	}

	suspend fun setCategoryOrder(id: Long, order: ListSortOrder) {
		db.getFavouriteCategoriesDao().updateOrder(id, accountSession.activeId, order.name)
	}

	suspend fun reorderCategories(orderedIds: List<Long>) {
		val dao = db.getFavouriteCategoriesDao()
		db.withTransaction {
			for ((i, id) in orderedIds.withIndex()) {
				dao.updateSortKey(id, accountSession.activeId, i)
			}
		}
	}

	suspend fun addToCategory(categoryId: Long, mangas: Collection<Manga>) {
		db.withTransaction {
			for (manga in mangas) {
				val tags = manga.tags.toEntities()
				db.getTagsDao().upsert(tags)
				db.getMangaDao().upsert(manga.toEntity(), tags)
				val entity = FavouriteEntity(
					mangaId = manga.id,
					categoryId = categoryId,
					createdAt = System.currentTimeMillis(),
					sortKey = 0,
					deletedAt = 0L,
					isPinned = false,
					accountId = accountSession.activeId,
				)
				db.getFavouritesDao().insert(entity)
			}
		}
	}

	suspend fun removeFromFavourites(ids: Collection<Long>): ReversibleHandle {
		db.withTransaction {
			for (id in ids) {
				db.getFavouritesDao().delete(mangaId = id, accountId = accountSession.activeId)
			}
			db.getChaptersDao().gc()
		}
		return ReversibleHandle { recoverToFavourites(ids) }
	}

	suspend fun removeFromCategory(categoryId: Long, ids: Collection<Long>): ReversibleHandle {
		db.withTransaction {
			for (id in ids) {
				db.getFavouritesDao().delete(categoryId = categoryId, mangaId = id, accountId = accountSession.activeId)
			}
			db.getChaptersDao().gc()
		}
		return ReversibleHandle { recoverToCategory(categoryId, ids) }
	}

	private fun observeOrder(categoryId: Long): Flow<ListSortOrder> {
		return db.getFavouriteCategoriesDao().observe(categoryId, accountSession.activeId)
			.filterNotNull()
			.map { x -> ListSortOrder(x.order, ListSortOrder.NEWEST) }
			.distinctUntilChanged()
	}

	suspend fun getMostUpdatedCategories(limit: Int): List<FavouriteCategory> {
		return db.getFavouriteCategoriesDao().getMostUpdatedCategories(accountSession.activeId, limit).map {
			it.toFavouriteCategory()
		}
	}

	/**
	 * Local-first mapping: downloaded favourites are exposed as their local instance (local
	 * cover URL and LOCAL source), everything else keeps its remote instance. Nothing is
	 * dropped, so an unfiltered list still shows books that were never downloaded.
	 */
	private suspend fun List<Manga>.preferLocalVariants(): List<Manga> = coroutineScope {
		val io = Dispatchers.IO.limitedParallelism(6)
		map { manga ->
			async(io) {
				if (manga.isLocal) manga else localMangaIndex.get(manga.id, withDetails = false)?.manga ?: manga
			}
		}.awaitAll()
	}

	/**
	 * Category covers follow the same rule: a downloaded favourite is represented by the cover
	 * stored inside its local copy, so the shelf renders offline.
	 */
	private suspend fun List<Cover>.preferLocalCovers(): List<Cover> = coroutineScope {
		val io = Dispatchers.IO.limitedParallelism(6)
		map { cover ->
			async(io) {
				val local = cover.mangaId
					.takeIf { it != 0L }
					?.let { localMangaIndex.get(it, withDetails = false) }
				if (local == null) {
					cover
				} else {
					val url = local.manga.coverUrl.ifNullOrEmpty { local.manga.largeCoverUrl }
					if (url.isNullOrEmpty()) {
						cover
					} else {
						Cover(url = url, source = local.manga.source.name, mangaId = cover.mangaId)
					}
				}
			}
		}.awaitAll()
	}

	private suspend fun recoverToFavourites(ids: Collection<Long>) {
		db.withTransaction {
			for (id in ids) {
				db.getFavouritesDao().recover(mangaId = id, accountId = accountSession.activeId)
			}
		}
	}

	private suspend fun recoverToCategory(categoryId: Long, ids: Collection<Long>) {
		db.withTransaction {
			for (id in ids) {
				db.getFavouritesDao().recover(mangaId = id, categoryId = categoryId, accountId = accountSession.activeId)
			}
		}
	}
}
