package app.aether.account.data

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * A local profile. The stable ID [AccountEntity.LOCAL_ACCOUNT_ID] is reserved for the default
 * account; editable nicknames never change that identity or its account-wide privileges.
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
