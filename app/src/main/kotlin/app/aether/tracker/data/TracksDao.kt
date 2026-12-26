package app.aether.tracker.data

import androidx.room.Dao
import androidx.room.Query
import androidx.room.RawQuery
import androidx.room.Transaction
import androidx.room.Upsert
import androidx.sqlite.db.SupportSQLiteQuery
import kotlinx.coroutines.flow.Flow
import app.aether.core.db.MangaQueryBuilder
import app.aether.list.domain.ListFilterOption

@Dao
abstract class TracksDao : MangaQueryBuilder.ConditionCallback {

	@Transaction
	@Query("SELECT * FROM tracks WHERE account_id = :accountId ORDER BY last_check_time ASC LIMIT :limit OFFSET :offset")
	abstract suspend fun findAll(accountId: Long, offset: Int, limit: Int): List<TrackWithManga>

	@Transaction
	@Query("SELECT * FROM tracks WHERE account_id = :accountId ORDER BY last_check_time DESC")
	abstract fun observeAll(accountId: Long): Flow<List<TrackWithManga>>

	@Query("SELECT manga_id FROM tracks WHERE account_id = :accountId")
	abstract suspend fun findAllIds(accountId: Long): LongArray

	@Query("SELECT * FROM tracks WHERE manga_id = :mangaId AND account_id = :accountId")
	abstract suspend fun find(mangaId: Long, accountId: Long): TrackEntity?

	@Query("SELECT IFNULL(chapters_new,0) FROM tracks WHERE manga_id = :mangaId AND account_id = :accountId")
	abstract suspend fun findNewChapters(mangaId: Long, accountId: Long): Int

	@Query("SELECT COUNT(*) FROM tracks WHERE account_id = :accountId")
	abstract suspend fun getTracksCount(accountId: Long): Int

	@Query("SELECT COUNT(*) FROM tracks WHERE chapters_new > 0 AND account_id = :accountId")
	abstract fun observeUpdateMangaCount(accountId: Long): Flow<Int>

	@Query("SELECT IFNULL(chapters_new, 0) FROM tracks WHERE manga_id = :mangaId AND account_id = :accountId")
	abstract fun observeNewChapters(mangaId: Long, accountId: Long): Flow<Int>

	@Transaction
	@Query("SELECT * FROM tracks WHERE chapters_new > 0 AND account_id = :accountId ORDER BY last_chapter_date DESC")
	abstract fun observeUpdatedManga(accountId: Long): Flow<List<MangaWithTrack>>

	fun observeUpdatedManga(
		limit: Int,
		filterOptions: Set<ListFilterOption>,
		accountId: Long,
	): Flow<List<MangaWithTrack>> = observeMangaImpl(
		MangaQueryBuilder("tracks", this)
			.where("chapters_new > 0 AND account_id = $accountId")
			.filters(filterOptions)
			.limit(limit)
			.orderBy("last_chapter_date DESC")
			.build(),
	)

	@Query("DELETE FROM tracks WHERE account_id = :accountId")
	abstract suspend fun clear(accountId: Long)

	@Query("DELETE FROM tracks")
	abstract suspend fun clearAll()

	@Query("SELECT * FROM tracks WHERE account_id = :accountId")
	abstract suspend fun findAllEntities(accountId: Long): List<TrackEntity>

	@Query("UPDATE tracks SET chapters_new = 0 WHERE account_id = :accountId")
	abstract suspend fun clearCounters(accountId: Long)

	@Query("UPDATE tracks SET chapters_new = 0 WHERE manga_id = :mangaId AND account_id = :accountId")
	abstract suspend fun clearCounter(mangaId: Long, accountId: Long)

	@Query("DELETE FROM tracks WHERE manga_id = :mangaId AND account_id = :accountId")
	abstract suspend fun delete(mangaId: Long, accountId: Long)

	@Query("DELETE FROM tracks WHERE account_id = :accountId AND manga_id NOT IN (SELECT manga_id FROM history WHERE history.deleted_at = 0 AND history.account_id = :accountId UNION SELECT manga_id FROM favourites WHERE favourites.deleted_at = 0 AND favourites.account_id = :accountId AND category_id IN (SELECT category_id FROM favourite_categories WHERE favourite_categories.deleted_at = 0 AND track = 1))")
	abstract suspend fun gc(accountId: Long)

	@Upsert
	abstract suspend fun upsert(entity: TrackEntity)

	@Transaction
	@RawQuery(observedEntities = [TrackEntity::class])
	protected abstract fun observeMangaImpl(query: SupportSQLiteQuery): Flow<List<MangaWithTrack>>

	override fun getCondition(option: ListFilterOption): String? = when (option) {
		ListFilterOption.Macro.FAVORITE -> "EXISTS(SELECT * FROM favourites WHERE favourites.manga_id = tracks.manga_id AND favourites.account_id = tracks.account_id)"
		is ListFilterOption.Favorite -> "EXISTS(SELECT * FROM favourites WHERE favourites.manga_id = tracks.manga_id AND favourites.account_id = tracks.account_id AND favourites.category_id = ${option.category.id})"
		is ListFilterOption.Tag -> "EXISTS(SELECT * FROM manga_tags WHERE manga_tags.manga_id = tracks.manga_id AND tag_id = ${option.tagId})"
		ListFilterOption.Macro.NSFW -> "(SELECT nsfw FROM manga WHERE manga.manga_id = tracks.manga_id) = 1"
		else -> null
	}
}
