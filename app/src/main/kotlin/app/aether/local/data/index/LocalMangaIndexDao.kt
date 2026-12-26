package app.aether.local.data.index

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert

@Dao
interface LocalMangaIndexDao {

	@Query("SELECT path FROM local_index WHERE manga_id = :mangaId AND account_id = :accountId")
	suspend fun findPath(mangaId: Long, accountId: Long): String?

	@Query("SELECT title FROM local_index LEFT JOIN manga_tags ON manga_tags.manga_id = local_index.manga_id LEFT JOIN tags ON tags.tag_id = manga_tags.tag_id WHERE local_index.account_id = :accountId AND title IS NOT NULL GROUP BY title")
	suspend fun findTags(accountId: Long): List<String>

	@Query("SELECT title FROM local_index LEFT JOIN manga_tags ON manga_tags.manga_id = local_index.manga_id LEFT JOIN tags ON tags.tag_id = manga_tags.tag_id WHERE local_index.account_id = :accountId AND (SELECT nsfw FROM manga WHERE manga.manga_id = local_index.manga_id) = :isNsfw AND title IS NOT NULL GROUP BY title")
	suspend fun findTags(isNsfw: Boolean, accountId: Long): List<String>

	@Upsert
	suspend fun upsert(entity: LocalMangaIndexEntity)

	@Query("DELETE FROM local_index WHERE manga_id = :mangaId AND account_id = :accountId")
	suspend fun delete(mangaId: Long, accountId: Long)

	@Query("DELETE FROM local_index WHERE account_id = :accountId")
	suspend fun clear(accountId: Long)

	@Query("DELETE FROM local_index")
	suspend fun clearAll()

	@Query("SELECT * FROM local_index WHERE account_id = :accountId")
	suspend fun findAllEntities(accountId: Long): List<LocalMangaIndexEntity>
}
