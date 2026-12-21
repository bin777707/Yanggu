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
	suspend fun createAccount(nickname: String): AccountEntity = withContext(Dispatchers.IO) {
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

	/** Switches the active account. Verify the password with [verifyPasswordFor] first. */
	suspend fun switchTo(id: Long) = withContext(Dispatchers.IO) {
		val account = findOrCreate(id)
		session.ensureStorageFolderName(id, displayName(account))
		session.setActiveId(id)
		localStorageChanges.emit(null)
	}

	suspend fun verifyPasswordFor(id: Long, password: String?): Boolean = withContext(Dispatchers.IO) {
		val stored = findOrCreate(id).passwordHash ?: return@withContext true
		password != null && AccountPasswordHasher.verify(password, stored)
	}

	/**
	 * Deletes [id] together with its avatar and statistics. Downloaded files stay on disk.
	 * Returns false when it is the only account.
	 */
	suspend fun deleteAccount(id: Long): Boolean = withContext(Dispatchers.IO) {
		val all = dao.findAll()
		if (all.size <= 1 || all.none { it.id == id }) return@withContext false
		database.getStatsDao().deleteForAccount(id)
		avatarFile(id).delete()
		dao.delete(id)
		removeEmptyAccountStorageFolders(id)
		if (session.activeId == id) {
			session.setActiveId(all.first { it.id != id }.id)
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
		val newHash = newPassword?.takeIf { it.isNotEmpty() }?.let { AccountPasswordHasher.hash(it) }
		update { it.copy(passwordHash = newHash) }
		return true
	}

	/** True when the active account has no password, or [password] matches it. */
	suspend fun verifyPassword(password: String?): Boolean = verifyPasswordFor(session.activeId, password)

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
