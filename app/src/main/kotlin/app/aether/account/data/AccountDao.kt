package app.aether.account.data

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert

@Dao
abstract class AccountDao {

	@Query("SELECT * FROM accounts WHERE id = :id LIMIT 1")
	abstract suspend fun find(id: Long): AccountEntity?

	@Query("SELECT * FROM accounts ORDER BY id")
	abstract suspend fun findAll(): List<AccountEntity>

	@Query("SELECT IFNULL(MAX(id), 0) FROM accounts")
	abstract suspend fun getMaxId(): Long

	@Query("DELETE FROM accounts WHERE id = :id")
	abstract suspend fun delete(id: Long)

	@Upsert
	abstract suspend fun upsert(entity: AccountEntity)
}
