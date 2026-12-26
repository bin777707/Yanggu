package app.aether.account.data

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Per-account encrypted snapshot (`account.bin`).
 *
 * Envelope encryption: each account gets a random 32-byte data key (DEK). The snapshot is
 * encrypted with AES-256-GCM under the DEK. The DEK itself is wrapped either by a key
 * derived from the account password (PBKDF2-HMAC-SHA256) or, for accounts without a
 * password, by an app-private random fallback key. Changing the password only re-wraps the
 * DEK; the snapshot does not need to be decrypted again.
 *
 * Layout: `AETHERVAULT2` + flags(1) + salt(16) + wrapIv(12) + wrappedDek(32+16) + dataIv(12)
 *         + ciphertext(..+16)
 */
@Singleton
class AccountVault @Inject constructor(
	@ApplicationContext private val context: Context,
) {

	private val json = Json {
		encodeDefaults = true
		ignoreUnknownKeys = true
		allowSpecialFloatingPointValues = true
	}

	private val dir: File
		get() = File(context.filesDir, "account_vault").also { it.mkdirs() }

	private val dekCache = HashMap<Long, ByteArray>()
	private val passwordCache = HashMap<Long, String>()

	fun snapshotFile(accountId: Long): File = File(dir, "account_${accountId}.bin")

	private fun keyFile(accountId: Long): File = File(dir, "account_${accountId}.key")

	fun exists(accountId: Long): Boolean = snapshotFile(accountId).isFile

	fun isUnlocked(accountId: Long): Boolean = dekCache.containsKey(accountId)

	fun cachedPassword(accountId: Long): String? = passwordCache[accountId]

	fun rememberPassword(accountId: Long, password: String) {
		passwordCache[accountId] = password
	}

	@Serializable
	data class HistoryEntry(
		val mangaId: Long,
		val createdAt: Long,
		val updatedAt: Long,
		val chapterId: Long,
		val page: Int,
		val scroll: Float,
		val percent: Float,
		val chaptersCount: Int,
	)

	@Serializable
	data class FavouriteEntry(
		val mangaId: Long,
		val categoryId: Long,
		val sortKey: Int,
		val pinned: Boolean,
		val createdAt: Long,
	)

	@Serializable
	data class BookmarkEntry(
		val mangaId: Long,
		val pageId: Long,
		val chapterId: Long,
		val page: Int,
		val scroll: Int,
		val imageUrl: String,
		val createdAt: Long,
		val percent: Float,
	)

	@Serializable
	data class CategoryEntry(
		val categoryId: Int,
		val createdAt: Long,
		val sortKey: Int,
		val title: String,
		val order: String,
		val track: Boolean,
		val isVisibleInLibrary: Boolean,
	)

	@Serializable
	data class PreferenceEntry(
		val mangaId: Long,
		val mode: Int,
		val cfBrightness: Float,
		val cfContrast: Float,
		val cfInvert: Boolean,
		val cfGrayscale: Boolean,
		val cfBookEffect: Boolean,
		val titleOverride: String?,
		val coverUrlOverride: String?,
		val contentRatingOverride: String?,
	)

	@Serializable
	data class TrackEntry(
		val mangaId: Long,
		val lastChapterId: Long,
		val newChapters: Int,
		val lastCheckTime: Long,
		val lastChapterDate: Long,
		val lastResult: Int,
		val lastError: String?,
	)

	@Serializable
	data class TrackLogEntry(
		val mangaId: Long,
		val chapters: String,
		val createdAt: Long,
		val isUnread: Boolean,
	)

	@Serializable
	data class LocalIndexEntry(
		val mangaId: Long,
		val path: String,
	)

	@Serializable
	data class SourceEntry(
		val source: String,
		val isEnabled: Boolean,
		val sortKey: Int,
		val addedIn: Int,
		val lastUsedAt: Long,
		val isPinned: Boolean,
		val cfState: Int,
	)

	@Serializable
	data class Snapshot(
		val version: Int = 1,
		val history: List<HistoryEntry> = emptyList(),
		val favourites: List<FavouriteEntry> = emptyList(),
		val bookmarks: List<BookmarkEntry> = emptyList(),
		val categories: List<CategoryEntry> = emptyList(),
		val preferences: List<PreferenceEntry> = emptyList(),
		val tracks: List<TrackEntry> = emptyList(),
		val trackLogs: List<TrackLogEntry> = emptyList(),
		val localIndex: List<LocalIndexEntry> = emptyList(),
		val manga: List<app.aether.backups.data.model.MangaBackup> = emptyList(),
		// Older account.bin files predate this field: the default keeps them decoding, and
		// the sources table then falls back to the freshly seeded catalog on restore.
		val sources: List<SourceEntry> = emptyList(),
	)

	/**
	 * Encrypts [snapshot] for [accountId]. When [requirePassword] is true, [password] (or the
	 * cached password) must be present; the call refuses rather than silently downgrading the
	 * file to the app-private fallback key.
	 */
	fun write(accountId: Long, password: String?, snapshot: Snapshot, requirePassword: Boolean = false): Boolean {
		return try {
			val plain = json.encodeToString(Snapshot.serializer(), snapshot).toByteArray(Charsets.UTF_8)
			val effectivePassword = password?.takeIf { it.isNotEmpty() } ?: passwordCache[accountId]
			if (requirePassword && effectivePassword.isNullOrEmpty()) return false
			val file = snapshotFile(accountId)
			// Never silently downgrade a password-protected snapshot to the fallback key.
			if (file.isFile && readHeader(file)?.let { parseHeader(it)?.hasPassword } == true &&
				effectivePassword.isNullOrEmpty()
			) {
				return false
			}
			val dek = dekCache[accountId] ?: ByteArray(KEY_BYTES).also { SecureRandom().nextBytes(it) }
			val dataIv = ByteArray(IV_BYTES).also { SecureRandom().nextBytes(it) }

			val header: ByteArray = if (file.isFile && dekCache.containsKey(accountId)) {
				// Reuse the existing wrapped DEK header so the password protection is preserved.
				readHeader(file) ?: buildHeader(accountId, dek, effectivePassword)
			} else {
				buildHeader(accountId, dek, effectivePassword)
			}

			val dataCipher = Cipher.getInstance(TRANSFORMATION)
			dataCipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(dek, "AES"), GCMParameterSpec(TAG_BITS, dataIv))
			val encrypted = dataCipher.doFinal(plain)

			val out = file
			out.parentFile?.mkdirs()
			out.outputStream().use { stream ->
				stream.write(header)
				stream.write(dataIv)
				stream.write(encrypted)
			}
			dekCache[accountId] = dek
			if (!effectivePassword.isNullOrEmpty()) passwordCache[accountId] = effectivePassword
			true
		} catch (e: Exception) {
			false
		}
	}

	/**
	 * Decrypts and returns the snapshot. Returns null when missing or when [password] does
	 * not match the account's password (GCM authentication fails).
	 */
	fun read(accountId: Long, password: String?): Snapshot? {
		val file = snapshotFile(accountId)
		if (!file.isFile) return null
		return try {
			val bytes = file.readBytes()
			val headerSize = HEADER_SIZE
			if (bytes.size < headerSize + IV_BYTES) return null
			val header = bytes.copyOfRange(0, headerSize)
			val meta = parseHeader(header) ?: return null
			val effectivePassword = password?.takeIf { it.isNotEmpty() } ?: passwordCache[accountId]
			val wrapKey = when {
				meta.hasPassword && effectivePassword.isNullOrEmpty() -> return null
				meta.hasPassword -> derive(checkNotNull(effectivePassword), meta.salt)
				else -> fallbackKey(accountId)
			}
			val wrapCipher = Cipher.getInstance(TRANSFORMATION)
			wrapCipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(wrapKey, "AES"), GCMParameterSpec(TAG_BITS, meta.wrapIv))
			val dek = wrapCipher.doFinal(meta.wrappedDek)

			val dataIv = bytes.copyOfRange(headerSize, headerSize + IV_BYTES)
			val ciphertext = bytes.copyOfRange(headerSize + IV_BYTES, bytes.size)
			val dataCipher = Cipher.getInstance(TRANSFORMATION)
			dataCipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(dek, "AES"), GCMParameterSpec(TAG_BITS, dataIv))
			val plain = dataCipher.doFinal(ciphertext)
			dekCache[accountId] = dek
			if (meta.hasPassword && !effectivePassword.isNullOrEmpty()) passwordCache[accountId] = effectivePassword
			json.decodeFromString(Snapshot.serializer(), String(plain, Charsets.UTF_8))
		} catch (e: Exception) {
			null
		}
	}

	/** True when [password] can unlock the snapshot (or the snapshot does not exist). */
	fun verifyPassword(accountId: Long, password: String?): Boolean {
		val file = snapshotFile(accountId)
		if (!file.isFile) return true
		return read(accountId, password) != null
	}

	/**
	 * Re-wraps the DEK after a password change. [oldPassword] must match the current wrap
	 * key when the account already had a password. No-op when no snapshot exists yet.
	 */
	fun changePassword(accountId: Long, oldPassword: String?, newPassword: String?): Boolean {
		val file = snapshotFile(accountId)
		if (!file.isFile) return true
		val snapshot = read(accountId, oldPassword) ?: return false
		val dek = dekCache[accountId] ?: return false
		val plain = json.encodeToString(Snapshot.serializer(), snapshot).toByteArray(Charsets.UTF_8)
		return try {
			val dataIv = ByteArray(IV_BYTES).also { SecureRandom().nextBytes(it) }
			val header = buildHeader(accountId, dek, newPassword)
			val dataCipher = Cipher.getInstance(TRANSFORMATION)
			dataCipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(dek, "AES"), GCMParameterSpec(TAG_BITS, dataIv))
			val encrypted = dataCipher.doFinal(plain)
			file.outputStream().use { stream ->
				stream.write(header)
				stream.write(dataIv)
				stream.write(encrypted)
			}
			if (!newPassword.isNullOrEmpty()) {
				passwordCache[accountId] = newPassword
				// The password now wraps the DEK; drop the app-private fallback key.
				runCatching { keyFile(accountId).delete() }
			} else {
				passwordCache.remove(accountId)
			}
			true
		} catch (e: Exception) {
			false
		}
	}

	/**
	 * Verifies a raw snapshot (e.g. one read from a user backup) can be decrypted with
	 * [password], then writes it as this account's `account.bin`.
	 */
	fun importSnapshot(accountId: Long, bytes: ByteArray, password: String? = null): Boolean {
		val target = snapshotFile(accountId)
		val previous = if (target.isFile) target.readBytes() else null
		return try {
			target.parentFile?.mkdirs()
			target.writeBytes(bytes)
			// The backup's own wrapped DEK decides which password unlocks it. When the caller
			// supplied the original password, prove it now; otherwise the snapshot stays
			// protected by whatever password it was created with.
			if (!password.isNullOrEmpty() && read(accountId, password) == null) {
				if (previous != null) target.writeBytes(previous) else target.delete()
				return false
			}
			// Keep the verified password cached so the next switch can unwrap the snapshot;
			// drop only the DEK so the password is still required after a cold start.
			dekCache.remove(accountId)
			if (password.isNullOrEmpty()) passwordCache.remove(accountId)
			true
		} catch (e: Exception) {
			if (previous != null) runCatching { target.writeBytes(previous) }
			false
		}
	}

	/** Reads the flags byte of a snapshot to tell whether it is password protected. */
	fun isPasswordProtected(bytes: ByteArray): Boolean {
		if (bytes.size < HEADER_SIZE) return false
		if (!bytes.copyOfRange(0, MAGIC.size).contentEquals(MAGIC)) return false
		return (bytes[MAGIC.size].toInt() and 1) == 1
	}

	/**
	 * Verifies [password] against a raw snapshot without touching the account's own file.
	 * Used when restoring a backup: the password that unlocks the backup's original
	 * encryption must be supplied, not the current account password.
	 */
	fun verifySnapshotBytes(bytes: ByteArray, password: String?): Boolean {
		if (bytes.size < HEADER_SIZE + IV_BYTES) return false
		if (!bytes.copyOfRange(0, MAGIC.size).contentEquals(MAGIC)) return false
		return try {
			val header = bytes.copyOfRange(0, HEADER_SIZE)
			val meta = parseHeader(header) ?: return false
			if (!meta.hasPassword) return true
			if (password.isNullOrEmpty()) return false
			val wrapKey = derive(password, meta.salt)
			val wrapCipher = Cipher.getInstance(TRANSFORMATION)
			wrapCipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(wrapKey, "AES"), GCMParameterSpec(TAG_BITS, meta.wrapIv))
			val dek = wrapCipher.doFinal(meta.wrappedDek)
			val dataIv = bytes.copyOfRange(HEADER_SIZE, HEADER_SIZE + IV_BYTES)
			val ciphertext = bytes.copyOfRange(HEADER_SIZE + IV_BYTES, bytes.size)
			val dataCipher = Cipher.getInstance(TRANSFORMATION)
			dataCipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(dek, "AES"), GCMParameterSpec(TAG_BITS, dataIv))
			dataCipher.doFinal(ciphertext)
			true
		} catch (e: Exception) {
			false
		}
	}

	/** Removes the snapshot and its fallback key when an account is deleted. */
	fun delete(accountId: Long) {
		dekCache.remove(accountId)
		passwordCache.remove(accountId)
		runCatching { snapshotFile(accountId).delete() }
		runCatching { keyFile(accountId).delete() }
	}

	/** Drop the cached DEK so the next read requires the password again. */
	fun lock(accountId: Long) {
		dekCache.remove(accountId)
		passwordCache.remove(accountId)
	}

	private class HeaderMeta(
		val hasPassword: Boolean,
		val salt: ByteArray,
		val wrapIv: ByteArray,
		val wrappedDek: ByteArray,
	)

	private fun buildHeader(accountId: Long, dek: ByteArray, password: String?): ByteArray {
		val hasPassword = !password.isNullOrEmpty()
		val salt = ByteArray(SALT_BYTES).also { SecureRandom().nextBytes(it) }
		val wrapIv = ByteArray(IV_BYTES).also { SecureRandom().nextBytes(it) }
		val wrapKey = if (hasPassword) derive(password!!, salt) else fallbackKey(accountId)
		val wrapCipher = Cipher.getInstance(TRANSFORMATION)
		wrapCipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(wrapKey, "AES"), GCMParameterSpec(TAG_BITS, wrapIv))
		val wrappedDek = wrapCipher.doFinal(dek)
		val header = ByteArray(HEADER_SIZE)
		var offset = 0
		MAGIC.copyInto(header, offset).also { offset += MAGIC.size }
		header[offset] = if (hasPassword) 1 else 0
		offset += 1
		salt.copyInto(header, offset).also { offset += SALT_BYTES }
		wrapIv.copyInto(header, offset).also { offset += IV_BYTES }
		wrappedDek.copyInto(header, offset)
		return header
	}

	private fun readHeader(file: File): ByteArray? {
		if (file.length() < HEADER_SIZE + IV_BYTES) return null
		return try {
			file.inputStream().use { stream ->
				val header = ByteArray(HEADER_SIZE)
				var read = 0
				while (read < HEADER_SIZE) {
					val n = stream.read(header, read, HEADER_SIZE - read)
					if (n <= 0) return null
					read += n
				}
				if (parseHeader(header) == null) null else header
			}
		} catch (e: Exception) {
			null
		}
	}

	private fun parseHeader(header: ByteArray): HeaderMeta? {
		if (header.size != HEADER_SIZE) return null
		if (!header.copyOfRange(0, MAGIC.size).contentEquals(MAGIC)) return null
		var offset = MAGIC.size
		val flags = header[offset].toInt() and 0xFF
		offset += 1
		val salt = header.copyOfRange(offset, offset + SALT_BYTES).also { offset += SALT_BYTES }
		val wrapIv = header.copyOfRange(offset, offset + IV_BYTES).also { offset += IV_BYTES }
		val wrappedDek = header.copyOfRange(offset, offset + KEY_BYTES + TAG_BYTES)
		return HeaderMeta(flags and 1 == 1, salt, wrapIv, wrappedDek)
	}

	private fun fallbackKey(accountId: Long): ByteArray {
		val file = keyFile(accountId)
		if (file.isFile && file.length() == KEY_BYTES.toLong()) {
			return file.readBytes()
		}
		val key = ByteArray(KEY_BYTES).also { SecureRandom().nextBytes(it) }
		file.parentFile?.mkdirs()
		file.outputStream().use { it.write(key) }
		return key
	}

	private fun derive(password: String, salt: ByteArray): ByteArray {
		val mac = Mac.getInstance("HmacSHA256")
		mac.init(SecretKeySpec(password.toByteArray(Charsets.UTF_8), "HmacSHA256"))
		val hLen = mac.macLength
		val blocks = (KEY_BYTES + hLen - 1) / hLen
		val out = ByteArray(blocks * hLen)
		for (block in 1..blocks) {
			mac.update(salt)
			mac.update(
				byteArrayOf(
					(block ushr 24).toByte(),
					(block ushr 16).toByte(),
					(block ushr 8).toByte(),
					block.toByte(),
				),
			)
			var u = mac.doFinal()
			val t = u.copyOf()
			repeat(ITERATIONS - 1) {
				u = mac.doFinal(u)
				for (j in t.indices) {
					t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
				}
			}
			t.copyInto(out, (block - 1) * hLen)
		}
		return out.copyOf(KEY_BYTES)
	}

	companion object {

		private val MAGIC = "AETHERVAULT2".toByteArray(Charsets.US_ASCII)
		private const val SALT_BYTES = 16
		private const val IV_BYTES = 12
		private const val KEY_BYTES = 32
		private const val TAG_BITS = 128
		private const val TAG_BYTES = 16
		private const val ITERATIONS = 120_000
		private const val TRANSFORMATION = "AES/GCM/NoPadding"
		private const val HEADER_SIZE = 12 + 1 + 16 + 12 + 32 + 16
	}
}
