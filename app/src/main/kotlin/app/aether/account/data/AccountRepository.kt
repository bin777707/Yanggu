package app.aether.account.data

import android.content.Context
import android.net.Uri
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import app.aether.core.db.MangaDatabase
import app.aether.local.data.LocalStorageChanges
import app.aether.local.data.LocalStorageManager
import app.aether.local.domain.model.LocalManga
import kotlinx.coroutines.flow.MutableSharedFlow
import java.io.File
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Local accounts. Most methods act on the active account ([AccountSession.activeId]).
 * Deleting an account removes its row, its avatar and its reading statistics; its downloaded
 * files are kept on disk and are no longer listed for any account.
 */
@Singleton
class AccountRepository @Inject constructor(
	@ApplicationContext private val context: Context,
	private val database: MangaDatabase,
	private val session: AccountSession,
	private val storageManager: LocalStorageManager,
	@LocalStorageChanges private val localStorageChanges: MutableSharedFlow<LocalManga?>,
	private val vault: AccountVault,
	private val dataSwitcher: AccountDataSwitcher,
) {

	private val dao get() = database.getAccountDao()

	/** The active account, created with defaults on first use. */
	suspend fun getAccount(): AccountEntity = withContext(Dispatchers.IO) {
		findOrCreate(session.activeId).also { session.ensureStorageFolderName(it.id, displayName(it)) }
	}

	suspend fun getAccounts(): List<AccountEntity> = withContext(Dispatchers.IO) {
		findOrCreate(AccountEntity.LOCAL_ACCOUNT_ID)
		dao.findAll().also { accounts ->
			accounts.forEach { session.ensureStorageFolderName(it.id, displayName(it)) }
		}
	}

	suspend fun getAccountById(id: Long): AccountEntity? = withContext(Dispatchers.IO) {
		dao.find(id)
	}

	suspend fun hasPassword(): Boolean = getAccount().passwordHash != null

	/** Creates an account and makes it active. The caller is responsible for any password checks. */
	suspend fun createAccount(nickname: String, outgoingPassword: String? = null): AccountEntity = withContext(Dispatchers.IO) {
		val fromId = session.activeId
		val outgoing = findOrCreate(fromId)
		if (outgoing.passwordHash != null && vault.cachedPassword(fromId) == null) {
			if (outgoingPassword.isNullOrEmpty() || !AccountPasswordHasher.verify(outgoingPassword, outgoing.passwordHash)) {
				throw IOException("Wrong password for the current account")
			}
			vault.rememberPassword(fromId, outgoingPassword)
		}
		if (!dataSwitcher.snapshotAndClear(fromId, passwordFor(outgoing), outgoing.passwordHash != null)) {
			throw IOException("Could not save account data")
		}
		val id = maxOf(dao.getMaxId(), AccountEntity.LOCAL_ACCOUNT_ID) + 1
		val entity = AccountEntity(
			id = id,
			nickname = nickname.trim(),
			avatarPath = null,
			passwordHash = null,
			socialLinks = "",
			createdAt = System.currentTimeMillis(),
		)
		dao.upsert(entity)
		session.ensureStorageFolderName(id, displayName(entity))
		session.setActiveId(id)
		localStorageChanges.emit(null)
		entity
	}

	/**
	 * True when switching away from the active account requires its password: a
	 * password-protected account's data must be encrypted into its snapshot before the
	 * shared tables are cleared, and the password is not cached in this process.
	 */
	suspend fun needsOutgoingPassword(): Boolean {
		val account = dao.find(session.activeId) ?: return false
		return account.passwordHash != null && vault.cachedPassword(account.id) == null
	}

	/** Switches the active account. Verify the password with [verifyPasswordFor] first. */
	suspend fun switchTo(id: Long, outgoingPassword: String? = null): Boolean = withContext(Dispatchers.IO) {
		val fromId = session.activeId
		val account = findOrCreate(id)
		session.ensureStorageFolderName(id, displayName(account))

		if (fromId != id) {
			// 1. Snapshot the outgoing account into its encrypted account.bin, then clear
			// the shared tables so nothing from the previous account can leak into the new one.
			val outgoing = findOrCreate(fromId)
			if (outgoing.passwordHash != null && vault.cachedPassword(fromId) == null) {
				if (outgoingPassword.isNullOrEmpty() || !AccountPasswordHasher.verify(outgoingPassword, outgoing.passwordHash)) {
					return@withContext false
				}
				vault.rememberPassword(fromId, outgoingPassword)
			}
			if (!dataSwitcher.snapshotAndClear(fromId, passwordFor(outgoing), outgoing.passwordHash != null)) {
				return@withContext false
			}
			// 2. Restore the incoming account's snapshot (if it has one) and activate it.
			if (vault.exists(id) && !dataSwitcher.restoreAccount(id, passwordFor(account))) {
				return@withContext false
			}
		}
		session.setActiveId(id)
		localStorageChanges.emit(null)
		true
	}

	/**
	 * Returns a password usable for unwrapping the vault DEK: the cached password for
	 * password-protected accounts, or null for accounts without one.
	 */
	private fun passwordFor(account: AccountEntity): String? {
		if (account.passwordHash == null) return null
		return vault.cachedPassword(account.id)
	}

	suspend fun verifyPasswordFor(id: Long, password: String?): Boolean = withContext(Dispatchers.IO) {
		val account = findOrCreate(id)
		val stored = account.passwordHash
		if (stored == null) return@withContext true
		if (password == null || !AccountPasswordHasher.verify(password, stored)) return@withContext false
		// Keep the verified password so the encrypted snapshot can be unwrapped on switch.
		vault.rememberPassword(id, password)
		true
	}

	/**
	 * Deletes [id] together with its avatar and statistics. Downloaded files stay on disk.
	 * Returns false when it is the only account.
	 */
	suspend fun deleteAccount(id: Long): Boolean = withContext(Dispatchers.IO) {
		val all = dao.findAll()
		if (all.size <= 1 || all.none { it.id == id }) return@withContext false
		val active = session.activeId
		val next = all.first { it.id != id }
		// A deleted account's data is discarded. Clear the shared tables so no rows from it
		// remain, then drop its encrypted snapshot.
		if (active == id) {
			dataSwitcher.clearSharedTables(id)
		}
		database.getStatsDao().deleteForAccount(id)
		vault.delete(id)
		avatarFile(id).delete()
		dao.delete(id)
		removeEmptyAccountStorageFolders(id)
		if (active == id) {
			// The next account was verified by the caller only if it had a password. Restore
			// its snapshot when the password is cached (no-password accounts use the fallback
			// key); otherwise defer restoration until the next explicit switch.
			session.setActiveId(next.id)
			if (vault.exists(next.id) && passwordFor(next) != null) {
				dataSwitcher.restoreAccount(next.id, passwordFor(next))
			}
		}
		localStorageChanges.emit(null)
		true
	}

	/** Display name: the nickname, or a numbered default when it is empty. */
	fun displayName(account: AccountEntity): String = account.nickname.ifBlank {
		context.getString(app.aether.R.string.account_default_name, account.id)
	}

	suspend fun setNickname(nickname: String) = update { it.copy(nickname = nickname.trim()) }

	suspend fun setSocialLinks(links: List<String>) = update {
		it.copy(socialLinks = links.map { l -> l.trim() }.filter { l -> l.isNotEmpty() }.joinToString("\n"))
	}

	/** Copies the picked image into app storage so it survives the content provider going away. */
	suspend fun setAvatar(source: Uri) = withContext(Dispatchers.IO) {
		val account = getAccount()
		val target = avatarFile(account.id)
		val input = context.contentResolver.openInputStream(source)
			?: throw IOException("Cannot open avatar")
		input.use { i -> target.outputStream().use { o -> i.copyTo(o) } }
		dao.upsert(account.copy(avatarPath = target.absolutePath))
	}

	/** Writes a cropper-produced JPEG straight to the avatar file; no URI involved. */
	suspend fun setAvatar(jpeg: ByteArray) = withContext(Dispatchers.IO) {
		val account = getAccount()
		val target = avatarFile(account.id)
		target.writeBytes(jpeg)
		dao.upsert(account.copy(avatarPath = target.absolutePath))
	}

	suspend fun clearAvatar() = withContext(Dispatchers.IO) {
		val account = getAccount()
		avatarFile(account.id).delete()
		dao.upsert(account.copy(avatarPath = null))
	}

	/**
	 * Sets or changes the password of the active account. If a password already exists,
	 * [currentPassword] must match. Pass a null or empty [newPassword] to remove it.
	 */
	suspend fun changePassword(currentPassword: String?, newPassword: String?): Boolean {
		val account = getAccount()
		val stored = account.passwordHash
		if (stored != null && (currentPassword == null || !AccountPasswordHasher.verify(currentPassword, stored))) {
			return false
		}
		// Re-wrap the vault DEK with the new password before persisting the hash.
		if (vault.exists(account.id)) {
			if (!vault.changePassword(account.id, currentPassword, newPassword)) {
				return false
			}
		} else if (!newPassword.isNullOrEmpty()) {
			vault.rememberPassword(account.id, newPassword)
		}
		val newHash = newPassword?.takeIf { it.isNotEmpty() }?.let { AccountPasswordHasher.hash(it) }
		update { it.copy(passwordHash = newHash) }
		return true
	}

	/** True when the active account has no password, or [password] matches it and its vault. */
	suspend fun verifyPassword(password: String?): Boolean {
		if (!verifyPasswordFor(session.activeId, password)) return false
		return vault.verifyPassword(session.activeId, password)
	}

	private suspend fun findOrCreate(id: Long): AccountEntity = dao.find(id) ?: AccountEntity(
		id = id,
		nickname = "",
		avatarPath = null,
		passwordHash = null,
		socialLinks = "",
		createdAt = System.currentTimeMillis(),
	).also { dao.upsert(it) }

	private suspend fun update(block: (AccountEntity) -> AccountEntity) = withContext(Dispatchers.IO) {
		val updated = block(getAccount())
		dao.upsert(updated)
		session.ensureStorageFolderName(updated.id, displayName(updated))
		localStorageChanges.emit(null)
	}

	/** Remove only this account's empty storage roots; retained manga files are never deleted. */
	private suspend fun removeEmptyAccountStorageFolders(id: Long) {
		for (storageRoot in storageManager.getReadableDirs()) {
			if (!storageRoot.canWrite()) continue
			val accountDirs = session.accountRoots(listOf(storageRoot), id)
			val containers = accountDirs.mapNotNull { dir ->
				if (dir.parentFile?.name == AccountSession.ACCOUNT_DIR_NAME ||
					dir.parentFile?.name == AccountSession.LEGACY_ACCOUNT_DIR_NAME
				) dir.parentFile else null
			}.distinctBy { it.absolutePath }
			for (dir in accountDirs.distinctBy { it.absolutePath }) {
				if (dir.parentFile?.name !in setOf(AccountSession.ACCOUNT_DIR_NAME, AccountSession.LEGACY_ACCOUNT_DIR_NAME)) continue
				if (isEmptyAccountDirectory(dir)) runCatching { dir.deleteRecursively() }
			}
			for (container in containers) {
				if (isEmptyAccountDirectory(container)) runCatching { container.deleteRecursively() }
			}
		}
	}

	private fun isEmptyAccountDirectory(directory: File): Boolean {
		if (!directory.isDirectory) return false
		val children = directory.listFiles() ?: return false
		return children.all { it.name == ".nomedia" }
	}

	private fun avatarFile(id: Long): File {
		val dir = File(context.filesDir, "account")
		dir.mkdirs()
		return File(dir, "avatar_$id.jpg")
	}
}
