package app.aether.account.data

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.io.File
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton

/** Active profile plus the account-private manga root resolver. */
@Singleton
class AccountSession @Inject constructor(
	@ApplicationContext context: Context,
) {

	private val prefs = context.getSharedPreferences("account_session", Context.MODE_PRIVATE)
	private val activeState = MutableStateFlow(prefs.getLong(KEY_ACTIVE_ID, AccountEntity.LOCAL_ACCOUNT_ID))
	val activeIdFlow: StateFlow<Long> = activeState

	val activeId: Long
		get() = activeState.value

	val isDefaultAccount: Boolean
		get() = isDefaultAccount(activeId)

	fun isDefaultAccount(id: Long): Boolean = id == AccountEntity.LOCAL_ACCOUNT_ID

	fun setActiveId(id: Long) {
		prefs.edit().putLong(KEY_ACTIVE_ID, id).apply()
		activeState.value = id
	}

	/**
	 * Keep the current folder tied to the visible username. Old folder names are retained as
	 * migration-only aliases until their files have been moved into the renamed directory.
	 */
	@Synchronized
	fun ensureStorageFolderName(id: Long, nickname: String?) {
		val desired = makeFolderName(id, nickname)
		val current = prefs.getString(storageKey(id), null)
		if (current == desired) return
		val aliases = prefs.getStringSet(aliasesKey(id), emptySet()).orEmpty().toMutableSet()
		if (!current.isNullOrBlank() && current != desired) aliases += current
		prefs.edit()
			.putString(storageKey(id), desired)
			.putStringSet(aliasesKey(id), aliases)
			.apply()
	}

	/** The private directory for the active account beneath a selected manga storage root. */
	fun accountRoot(storageRoot: File, id: Long = activeId): File {
		val name = prefs.getString(storageKey(id), null) ?: makeFolderName(id, null)
		// Directory selectors can return this already-scoped path. Do not append it twice.
		if (storageRoot.name == name && storageRoot.parentFile?.name == ACCOUNT_DIR_NAME) return storageRoot
		return File(File(storageRoot, ACCOUNT_DIR_NAME), name)
	}

	/** Returns only this account's current private path and its own legacy paths. */
	fun accountRoots(storageRoots: Iterable<File>, id: Long = activeId): List<File> {
		val name = prefs.getString(storageKey(id), null) ?: makeFolderName(id, null)
		val aliases = prefs.getStringSet(aliasesKey(id), emptySet()).orEmpty()
		return storageRoots.flatMap { root ->
			val target = accountRoot(root, id)
			val accountContainer = target.parentFile ?: File(root, ACCOUNT_DIR_NAME)
			val baseRoot = if (target.absolutePath == root.absolutePath && root.parentFile?.name == ACCOUNT_DIR_NAME) {
				root.parentFile?.parentFile ?: root
			} else {
				root
			}
			buildList {
				add(target)
				aliases.forEach { add(File(accountContainer, it)) }
				// Read directories produced by older builds while they are migrated in place.
				add(File(File(baseRoot, LEGACY_ACCOUNT_DIR_NAME), name))
				add(File(File(baseRoot, LEGACY_ACCOUNT_DIR_NAME), id.toString()))
				if (id == AccountEntity.LOCAL_ACCOUNT_ID) {
					add(File(File(baseRoot, LEGACY_ACCOUNT_DIR_NAME), "account_$id"))
				}
			}
		}.distinctBy { it.absolutePath }
	}

	/** True for reserved account containers that must never be indexed as a manga. */
	fun isAccountsContainer(dir: File): Boolean = dir.isDirectory &&
		(dir.name == ACCOUNT_DIR_NAME || dir.name == LEGACY_ACCOUNT_DIR_NAME)

	/** Use after a successful folder migration to drop old nickname aliases. */
	@Synchronized
	fun clearStorageFolderAliases(id: Long) {
		prefs.edit().remove(aliasesKey(id)).apply()
	}

	private fun makeFolderName(id: Long, nickname: String?): String {
		val normalized = nickname.orEmpty()
			.lowercase(Locale.ROOT)
			.replace(Regex("[^\\p{L}\\p{N}._-]+"), "_")
			.trim('.', '_', '-')
			.take(MAX_FOLDER_LABEL)
		return "${normalized.ifBlank { "account" }}_$id"
	}

	private fun storageKey(id: Long) = "$KEY_STORAGE_FOLDER_PREFIX$id"
	private fun aliasesKey(id: Long) = "$KEY_STORAGE_ALIASES_PREFIX$id"

	companion object {
		const val ACCOUNT_DIR_NAME = "account"
		const val ACCOUNTS_DIR_NAME = "accounts"
		const val LEGACY_ACCOUNT_DIR_NAME = ACCOUNTS_DIR_NAME
		private const val KEY_ACTIVE_ID = "active_id"
		private const val KEY_STORAGE_FOLDER_PREFIX = "storage_folder_"
		private const val KEY_STORAGE_ALIASES_PREFIX = "storage_folder_aliases_"
		private const val MAX_FOLDER_LABEL = 48
	}
}
