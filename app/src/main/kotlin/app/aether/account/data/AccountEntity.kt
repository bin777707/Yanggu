package app.aether.account.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * The local account. Only one row exists in this round (id = [AccountEntity.LOCAL_ACCOUNT_ID]);
 * local reading statistics are bound to it through `stats.account_id`.
 */
@Entity(tableName = "accounts")
data class AccountEntity(
	@PrimaryKey(autoGenerate = false)
	@ColumnInfo(name = "id") val id: Long,
	@ColumnInfo(name = "nickname") val nickname: String,
	@ColumnInfo(name = "avatar_path") val avatarPath: String?,
	@ColumnInfo(name = "password_hash") val passwordHash: String?,
	@ColumnInfo(name = "social_links") val socialLinks: String,
	@ColumnInfo(name = "created_at") val createdAt: Long,
) {

	companion object {

		const val LOCAL_ACCOUNT_ID = 1L
	}
}
