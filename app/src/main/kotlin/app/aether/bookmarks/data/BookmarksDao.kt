package app.aether.bookmarks.data

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.isActive
import app.aether.core.db.entity.MangaWithTags

@Dao
abstract class BookmarksDao {

	@Query("SELECT * FROM bookmarks WHERE page_id = :pageId AND account_id = :accountId")
	abstract suspend fun find(pageId: Long, accountId: Long): BookmarkEntity?

	@Transaction
	@Query(
		"SELECT * FROM manga JOIN bookmarks ON bookmarks.manga_id = manga.manga_id WHERE bookmarks.account_id = :accountId ORDER BY percent LIMIT :limit OFFSET :offset",
	)
	abstract suspend fun findAll(accountId: Long, offset: Int, limit: Int): Map<MangaWithTags, List<BookmarkEntity>>

	@Query("SELECT * FROM bookmarks WHERE manga_id = :mangaId AND chapter_id = :chapterId AND page = :page AND account_id = :accountId ORDER BY percent")
	abstract fun observe(mangaId: Long, chapterId: Long, page: Int, accountId: Long): Flow<BookmarkEntity?>

	@Query("SELECT * FROM bookmarks WHERE manga_id = :mangaId AND account_id = :accountId ORDER BY percent")
	abstract fun observe(mangaId: Long, accountId: Long): Flow<List<BookmarkEntity>>

	@Transaction
	@Query(
		"SELECT * FROM manga JOIN bookmarks ON bookmarks.manga_id = manga.manga_id WHERE bookmarks.account_id = :accountId ORDER BY percent",
	)
	abstract fun observe(accountId: Long): Flow<Map<MangaWithTags, List<BookmarkEntity>>>

	@Insert
	abstract suspend fun insert(entity: BookmarkEntity)

	@Delete
	abstract suspend fun delete(entity: BookmarkEntity)

	@Query("DELETE FROM bookmarks WHERE page_id = :pageId AND account_id = :accountId")
	abstract suspend fun delete(pageId: Long, accountId: Long): Int

	@Query("DELETE FROM bookmarks WHERE manga_id = :mangaId AND chapter_id = :chapterId AND page = :page AND account_id = :accountId")
	abstract suspend fun delete(mangaId: Long, chapterId: Long, page: Int, accountId: Long): Int

	@Upsert
	abstract suspend fun upsert(bookmarks: Collection<BookmarkEntity>)

	@Query("SELECT * FROM bookmarks WHERE account_id = :accountId")
	abstract suspend fun findAllEntities(accountId: Long): List<BookmarkEntity>

	@Query("DELETE FROM bookmarks WHERE account_id = :accountId")
	abstract suspend fun deleteAllForAccount(accountId: Long)

	@Query("DELETE FROM bookmarks")
	abstract suspend fun deleteAllRows()

	fun dump(accountId: Long): Flow<Pair<MangaWithTags, List<BookmarkEntity>>> = flow {
		val window = 4
		var offset = 0
		while (currentCoroutineContext().isActive) {
			val list = findAll(accountId, offset, window)
			if (list.isEmpty()) {
				break
			}
			offset += window
			list.forEach { emit(it.key to it.value) }
		}
	}
}
