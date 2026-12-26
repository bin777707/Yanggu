package app.aether.core.db.dao

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow
import app.aether.core.db.entity.MangaPrefsEntity

@Dao
abstract class PreferencesDao {

	@Query("SELECT * FROM preferences WHERE manga_id = :mangaId AND account_id = :accountId")
	abstract suspend fun find(mangaId: Long, accountId: Long): MangaPrefsEntity?

	@Query("SELECT * FROM preferences WHERE manga_id = :mangaId AND account_id = :accountId")
	abstract fun observe(mangaId: Long, accountId: Long): Flow<MangaPrefsEntity?>

	@Query("SELECT * FROM preferences WHERE account_id = :accountId AND (title_override IS NOT NULL OR cover_override IS NOT NULL OR content_rating_override IS NOT NULL)")
	abstract suspend fun getOverrides(accountId: Long): List<MangaPrefsEntity>

	@Query("SELECT * FROM preferences WHERE account_id = :accountId")
	abstract suspend fun getAll(accountId: Long): List<MangaPrefsEntity>

	@Query("UPDATE preferences SET cf_brightness = 0, cf_contrast = 0, cf_invert = 0, cf_grayscale = 0 WHERE account_id = :accountId")
	abstract suspend fun resetColorFilters(accountId: Long)

	@Query("DELETE FROM preferences WHERE account_id = :accountId")
	abstract suspend fun deleteAllForAccount(accountId: Long)

	@Query("DELETE FROM preferences")
	abstract suspend fun deleteAllRows()

	@Upsert
	abstract suspend fun upsert(pref: MangaPrefsEntity)
}
