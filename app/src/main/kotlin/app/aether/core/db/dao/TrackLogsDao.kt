package app.aether.core.db.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.RawQuery
import androidx.room.Transaction
import androidx.sqlite.db.SupportSQLiteQuery
import kotlinx.coroutines.flow.Flow
import app.aether.core.db.MangaQueryBuilder
import app.aether.list.domain.ListFilterOption
import app.aether.tracker.data.TrackLogEntity
import app.aether.tracker.data.TrackLogWithManga

@Dao
abstract class TrackLogsDao : MangaQueryBuilder.ConditionCallback {

	fun observeAll(
		limit: Int,
		filterOptions: Set<ListFilterOption>,
		accountId: Long,
	): Flow<List<TrackLogWithManga>> = observeAllImpl(
		MangaQueryBuilder("track_logs", this)
			.where("track_logs.account_id = $accountId")
			.filters(filterOptions)
			.limit(limit)
			.orderBy("created_at DESC")
			.build(),
	)

	@Query("SELECT COUNT(*) FROM track_logs WHERE unread = 1 AND account_id = :accountId")
	abstract fun observeUnreadCount(accountId: Long): Flow<Int>

	@Query("DELETE FROM track_logs WHERE account_id = :accountId")
	abstract suspend fun clear(accountId: Long)

	@Query("DELETE FROM track_logs")
	abstract suspend fun clearAll()

	@Query("SELECT * FROM track_logs WHERE account_id = :accountId")
	abstract suspend fun findAllEntities(accountId: Long): List<TrackLogEntity>

	@Query("UPDATE track_logs SET unread = 0 WHERE id = :id AND account_id = :accountId")
	abstract suspend fun markAsRead(id: Long, accountId: Long)

	@Insert(onConflict = OnConflictStrategy.REPLACE)
	abstract suspend fun insert(entity: TrackLogEntity): Long

	@Query("DELETE FROM track_logs WHERE account_id = :accountId AND manga_id NOT IN (SELECT manga_id FROM tracks WHERE tracks.account_id = :accountId)")
	abstract suspend fun gc(accountId: Long)

	@Query("DELETE FROM track_logs WHERE account_id = :accountId AND id IN (SELECT id FROM track_logs WHERE account_id = :accountId ORDER BY created_at DESC LIMIT 0 OFFSET :size)")
	abstract suspend fun trim(size: Int, accountId: Long)

	@Query("SELECT COUNT(*) FROM track_logs WHERE account_id = :accountId")
	abstract suspend fun count(accountId: Long): Int

	@Transaction
	@RawQuery(observedEntities = [TrackLogEntity::class])
	protected abstract fun observeAllImpl(query: SupportSQLiteQuery): Flow<List<TrackLogWithManga>>

	override fun getCondition(option: ListFilterOption): String? = when (option) {
		ListFilterOption.Macro.FAVORITE -> "EXISTS(SELECT * FROM favourites WHERE favourites.manga_id = track_logs.manga_id AND favourites.account_id = track_logs.account_id)"
		is ListFilterOption.Favorite -> "EXISTS(SELECT * FROM favourites WHERE favourites.manga_id = track_logs.manga_id AND favourites.account_id = track_logs.account_id AND favourites.category_id = ${option.category.id})"
		is ListFilterOption.Tag -> "EXISTS(SELECT * FROM manga_tags WHERE manga_tags.manga_id = track_logs.manga_id AND tag_id = ${option.tagId})"
		ListFilterOption.Macro.NSFW -> "(SELECT nsfw FROM manga WHERE manga.manga_id = track_logs.manga_id) = 1"
		else -> null
	}
}
