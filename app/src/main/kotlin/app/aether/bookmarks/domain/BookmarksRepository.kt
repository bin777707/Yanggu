package app.aether.bookmarks.domain

import android.database.SQLException
import androidx.room.withTransaction
import dagger.Reusable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import app.aether.account.data.AccountSession
import app.aether.bookmarks.data.BookmarkEntity
import app.aether.bookmarks.data.toBookmark
import app.aether.bookmarks.data.toBookmarks
import app.aether.bookmarks.data.toEntity
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.toEntities
import app.aether.core.db.entity.toEntity
import app.aether.core.db.entity.toManga
import app.aether.core.ui.util.ReversibleHandle
import app.aether.core.util.ext.mapItems
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.parsers.model.Manga
import javax.inject.Inject

@Reusable
class BookmarksRepository @Inject constructor(
	private val db: MangaDatabase,
	private val accountSession: AccountSession,
) {

	fun observeBookmark(manga: Manga, chapterId: Long, page: Int): Flow<Bookmark?> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getBookmarksDao().observe(manga.id, chapterId, page, accountId).map { it?.toBookmark(manga) }
		}
	}

	fun observeBookmarks(manga: Manga): Flow<List<Bookmark>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getBookmarksDao().observe(manga.id, accountId).mapItems { it.toBookmark(manga) }
		}
	}

	fun observeBookmarks(): Flow<Map<Manga, List<Bookmark>>> {
		return accountSession.activeIdFlow.flatMapLatest { accountId ->
			db.getBookmarksDao().observe(accountId).map { map ->
				val res = LinkedHashMap<Manga, List<Bookmark>>(map.size)
				for ((k, v) in map) {
					val manga = k.toManga()
					res[manga] = v.toBookmarks(manga)
				}
				res
			}
		}
	}

	suspend fun addBookmark(bookmark: Bookmark) {
		db.withTransaction {
			val tags = bookmark.manga.tags.toEntities()
			db.getTagsDao().upsert(tags)
			db.getMangaDao().upsert(bookmark.manga.toEntity(), tags)
			db.getBookmarksDao().insert(bookmark.toEntity().copy(accountId = accountSession.activeId))
		}
	}

	suspend fun updateBookmark(bookmark: Bookmark, imageUrl: String) {
		val entity = bookmark.toEntity().copy(
			imageUrl = imageUrl,
			accountId = accountSession.activeId,
		)
		db.getBookmarksDao().upsert(listOf(entity))
	}

	suspend fun removeBookmark(mangaId: Long, chapterId: Long, page: Int) {
		check(db.getBookmarksDao().delete(mangaId, chapterId, page, accountSession.activeId) != 0) {
			"Bookmark not found"
		}
	}

	suspend fun removeBookmark(bookmark: Bookmark) {
		removeBookmark(bookmark.manga.id, bookmark.chapterId, bookmark.page)
	}

	suspend fun removeBookmarks(ids: Set<Long>): ReversibleHandle {
		val entities = ArrayList<BookmarkEntity>(ids.size)
		db.withTransaction {
			val dao = db.getBookmarksDao()
			for (pageId in ids) {
				val e = dao.find(pageId, accountSession.activeId)
				if (e != null) {
					entities.add(e)
				}
				dao.delete(pageId, accountSession.activeId)
			}
		}
		return BookmarksRestorer(entities)
	}

	private inner class BookmarksRestorer(
		private val entities: Collection<BookmarkEntity>,
	) : ReversibleHandle {

		override suspend fun reverse() {
			db.withTransaction {
				for (e in entities) {
					try {
						db.getBookmarksDao().insert(e)
					} catch (e: SQLException) {
						e.printStackTraceDebug()
					}
				}
			}
		}
	}
}
