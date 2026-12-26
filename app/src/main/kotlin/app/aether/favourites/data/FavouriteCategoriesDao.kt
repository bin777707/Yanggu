package app.aether.favourites.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.RoomWarnings
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
abstract class FavouriteCategoriesDao {

	@Query("SELECT * FROM favourite_categories WHERE category_id = :id AND deleted_at = 0 AND account_id = :accountId")
	abstract suspend fun find(id: Int, accountId: Long): FavouriteCategoryEntity

	@Query("SELECT * FROM favourite_categories WHERE deleted_at = 0 AND account_id = :accountId ORDER BY sort_key")
	abstract suspend fun findAll(accountId: Long): List<FavouriteCategoryEntity>

	@Query("SELECT * FROM favourite_categories WHERE deleted_at = 0 AND account_id = :accountId ORDER BY sort_key")
	abstract fun observeAll(accountId: Long): Flow<List<FavouriteCategoryEntity>>

	@Query("SELECT * FROM favourite_categories WHERE deleted_at = 0 AND account_id = :accountId AND show_in_lib = 1 ORDER BY sort_key")
	abstract fun observeAllVisible(accountId: Long): Flow<List<FavouriteCategoryEntity>>

	@Query("SELECT * FROM favourite_categories WHERE category_id = :id AND deleted_at = 0 AND account_id = :accountId")
	abstract fun observe(id: Long, accountId: Long): Flow<FavouriteCategoryEntity?>

	@Insert(onConflict = OnConflictStrategy.ABORT)
	abstract suspend fun insert(category: FavouriteCategoryEntity): Long

	suspend fun delete(id: Long, accountId: Long) = setDeletedAt(id, accountId, System.currentTimeMillis())

	@Query("UPDATE favourite_categories SET title = :title, `order` = :order, `track` = :tracker, `show_in_lib` = :onShelf WHERE category_id = :id AND account_id = :accountId")
	abstract suspend fun update(id: Long, accountId: Long, title: String, order: String, tracker: Boolean, onShelf: Boolean)

	@Query("UPDATE favourite_categories SET `order` = :order WHERE category_id = :id AND account_id = :accountId")
	abstract suspend fun updateOrder(id: Long, accountId: Long, order: String)

	@Query("UPDATE favourite_categories SET `track` = :isEnabled WHERE category_id = :id AND account_id = :accountId")
	abstract suspend fun updateTracking(id: Long, accountId: Long, isEnabled: Boolean)

	@Query("UPDATE favourite_categories SET `show_in_lib` = :isEnabled WHERE category_id = :id AND account_id = :accountId")
	abstract suspend fun updateVisibility(id: Long, accountId: Long, isEnabled: Boolean)

	@Query("UPDATE favourite_categories SET sort_key = :sortKey WHERE category_id = :id AND account_id = :accountId")
	abstract suspend fun updateSortKey(id: Long, accountId: Long, sortKey: Int)

	@Query("DELETE FROM favourite_categories WHERE deleted_at != 0 AND deleted_at < :maxDeletionTime AND account_id = :accountId")
	abstract suspend fun gc(maxDeletionTime: Long, accountId: Long)

	@Query("DELETE FROM favourite_categories WHERE account_id = :accountId")
	abstract suspend fun deleteAllForAccount(accountId: Long)

	@Query("DELETE FROM favourite_categories")
	abstract suspend fun deleteAllRows()

	@Query("SELECT MAX(sort_key) FROM favourite_categories WHERE deleted_at = 0 AND account_id = :accountId")
	protected abstract suspend fun getMaxSortKey(accountId: Long): Int?

	@SuppressWarnings(RoomWarnings.QUERY_MISMATCH) // for the new_chapters column
	@Query("SELECT favourite_categories.*, (SELECT SUM(chapters_new) FROM tracks WHERE tracks.manga_id IN (SELECT manga_id FROM favourites WHERE favourites.category_id = favourite_categories.category_id AND favourites.account_id = favourite_categories.account_id) AND tracks.account_id = favourite_categories.account_id) AS new_chapters FROM favourite_categories WHERE track = 1 AND show_in_lib = 1 AND deleted_at = 0 AND account_id = :accountId AND new_chapters > 0 ORDER BY new_chapters DESC LIMIT :limit")
	abstract suspend fun getMostUpdatedCategories(accountId: Long, limit: Int): List<FavouriteCategoryEntity>

	suspend fun getNextSortKey(accountId: Long): Int {
		return (getMaxSortKey(accountId) ?: 0) + 1
	}

	@Upsert
	abstract suspend fun upsert(entity: FavouriteCategoryEntity)

	@Query("UPDATE favourite_categories SET deleted_at = :deletedAt WHERE category_id = :id AND account_id = :accountId")
	protected abstract suspend fun setDeletedAt(id: Long, accountId: Long, deletedAt: Long)
}
