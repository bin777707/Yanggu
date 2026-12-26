package app.aether.account.data

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * PBKDF2-HMAC-SHA256 password hashing that works on every supported Android version
 * (javax.crypto's built-in PBKDF2WithHmacSHA256 needs API 26).
 *
 * Stored format: `v1:<iterations>:<saltHex>:<hashHex>`
 */
object AccountPasswordHasher {

	private const val VERSION = "v1"
	private const val ITERATIONS = 120_000
	private const val SALT_BYTES = 16
	private const val KEY_BYTES = 32
	private const val MAC_ALGORITHM = "HmacSHA256"

	fun hash(password: String): String {
		val salt = ByteArray(SALT_BYTES).also { SecureRandom().nextBytes(it) }
		val key = derive(password, salt, ITERATIONS)
		return listOf(VERSION, ITERATIONS.toString(), salt.toHex(), key.toHex()).joinToString(":")
	}

	fun verify(password: String, stored: String): Boolean {
		val parts = stored.split(':')
		if (parts.size != 4 || parts[0] != VERSION) return false
		val iterations = parts[1].toIntOrNull() ?: return false
		if (iterations < 1) return false
		val salt = parts[2].fromHex() ?: return false
		val expected = parts[3].fromHex() ?: return false
		val actual = derive(password, salt, iterations)
		return MessageDigest.isEqual(expected, actual)
	}

	private fun derive(password: String, salt: ByteArray, iterations: Int): ByteArray {
		val mac = Mac.getInstance(MAC_ALGORITHM)
		mac.init(SecretKeySpec(password.toByteArray(Charsets.UTF_8), MAC_ALGORITHM))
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
			repeat(iterations - 1) {
				u = mac.doFinal(u)
				for (j in t.indices) {
					t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
				}
			}
			t.copyInto(out, (block - 1) * hLen)
		}
		return out.copyOf(KEY_BYTES)
	}

	private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }

	private fun String.fromHex(): ByteArray? {
		if (length % 2 != 0) return null
		return try {
			ByteArray(length / 2) { i -> substring(i * 2, i * 2 + 2).toInt(16).toByte() }
		} catch (e: NumberFormatException) {
			null
		}
	}
}
