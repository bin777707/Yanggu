package app.aether.account.data

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Holds the active local account and resolves its private manga folder. The primary account
 * retains the legacy storage-root layout; other accounts use a stable, name-labelled folder
 * under `<storage root>/accounts/`. The generated folder name is persisted so nickname edits
 * cannot silently orphan existing downloads.
 */
@Singleton
class AccountSession @Inject constructor(
	@ApplicationContext context: Context,
) {

	private val prefs = context.getSharedPreferences("account_session", Context.MODE_PRIVATE)

	val activeId: Long
		get() = prefs.getLong(KEY_ACTIVE_ID, AccountEntity.LOCAL_ACCOUNT_ID)

	val isDefaultAccount: Boolean
		get() = activeId == AccountEntity.LOCAL_ACCOUNT_ID

	fun setActiveId(id: Long) {
		prefs.edit().putLong(KEY_ACTIVE_ID, id).apply()
	}

	/** Initialize a readable folder label once; it remains stable if the account is renamed. */
	fun ensureStorageFolderName(id: Long, nickname: String?) {
		if (id == AccountEntity.LOCAL_ACCOUNT_ID || prefs.contains(storageKey(id))) return
		val normalized = nickname.orEmpty()
			.lowercase(Locale.ROOT)
			.replace(Regex("[^\\p{L}\\p{N}._-]+"), "_")
			.trim('.', '_', '-')
			.take(MAX_FOLDER_LABEL)
		val label = normalized.ifBlank { "account" }
		prefs.edit().putString(storageKey(id), "${label}_$id").apply()
	}

	/** The directory this account writes to and reads from, under one storage root. */
	fun accountRoot(storageRoot: File): File {
		val id = activeId
		if (id == AccountEntity.LOCAL_ACCOUNT_ID) return storageRoot
		val folder = prefs.getString(storageKey(id), null) ?: "account_$id"
		return File(File(storageRoot, ACCOUNTS_DIR_NAME), folder)
	}

	/** Read both the new name-labelled folder and any numeric folder created by older builds. */
	fun accountRoots(storageRoots: Iterable<File>): List<File> {
		val id = activeId
		return storageRoots.flatMap { root ->
			if (id == AccountEntity.LOCAL_ACCOUNT_ID) {
				listOf(root)
			} else {
				listOf(accountRoot(root), File(File(root, ACCOUNTS_DIR_NAME), id.toString()))
			}
		}.distinctBy { it.absolutePath }
	}

	/** True when [dir] is the accounts container of some account under [storageRoot]. */
	fun isAccountsContainer(dir: File): Boolean = dir.name == ACCOUNTS_DIR_NAME && dir.isDirectory

	private fun storageKey(id: Long) = "$KEY_STORAGE_FOLDER_PREFIX$id"

	companion object {
		const val ACCOUNTS_DIR_NAME = "accounts"
		private const val KEY_ACTIVE_ID = "active_id"
		private const val KEY_STORAGE_FOLDER_PREFIX = "storage_folder_"
		private const val MAX_FOLDER_LABEL = 48
	}
}
