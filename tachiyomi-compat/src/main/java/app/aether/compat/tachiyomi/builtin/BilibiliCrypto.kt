package app.aether.compat.tachiyomi.builtin

/*
 * Cryptography for the built-in bilibili manga sources: the reader's ECE key
 * form, the wasm ultra_sign request signature, the m2 fingerprint, the
 * bytesData response decryption and the cpx image decryption. Ported from the
 * open-source Keiyoushi extension (MIT) to stand alone in the host.
 */

import android.util.Base64
import okhttp3.Interceptor
import okhttp3.Response
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import okio.ByteString.Companion.decodeHex
import java.io.IOException
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECFieldFp
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.TimeZone
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlin.random.Random

// ---------------------------------------------------------------- ECE key form

private const val CURVE_NAME = "secp256r1"

object Ece {

    /** The raw uncompressed (`0x04 || X || Y`) form of a P-256 [publicKey]. */
    fun publicKeyToRaw(publicKey: ECPublicKey): ByteArray = byteArrayOf(4) +
        publicKey.w.affineX.toFixedBytes(32) +
        publicKey.w.affineY.toFixedBytes(32)

    /** Inverse of [publicKeyToRaw]; rejects off-curve points. */
    fun rawToPublicKey(raw: ByteArray): ECPublicKey {
        require(raw.size == 65 && raw[0] == 0x04.toByte()) { "Invalid P-256 raw public key" }

        val params = AlgorithmParameters.getInstance("EC").apply {
            init(ECGenParameterSpec(CURVE_NAME))
        }.getParameterSpec(ECParameterSpec::class.java)

        val x = BigInteger(1, raw.copyOfRange(1, 33))
        val y = BigInteger(1, raw.copyOfRange(33, 65))

        val p = (params.curve.field as ECFieldFp).p
        require(y * y % p == (x * x * x + params.curve.a * x + params.curve.b) % p) {
            "Invalid P-256 raw public key: point is not on the curve"
        }

        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), params)) as ECPublicKey
    }
}

private fun BigInteger.toFixedBytes(length: Int): ByteArray {
    val raw = toByteArray()
    return when {
        raw.size == length -> raw
        raw.size > length -> raw.copyOfRange(raw.size - length, raw.size)
        else -> ByteArray(length - raw.size) + raw
    }
}

// ------------------------------------------------------------- AES helpers

private fun aesCipher(transformation: String, key: ByteArray, iv: ByteArray, mode: Int): Cipher =
    Cipher.getInstance(transformation).apply {
        init(mode, SecretKeySpec(key, "AES"), IvParameterSpec(iv))
    }

private fun aesDecryptCbc(data: ByteArray, key: ByteArray): ByteArray =
    aesCipher("AES/CBC/PKCS5Padding", key, key.copyOf(16), Cipher.DECRYPT_MODE).doFinal(data)

// -------------------------------------------------------------- UltraSign

/**
 * The web reader's `ultra_sign` query parameter (wasm a5b84fd26eefaff32016).
 * Three hashes feed a 29-byte seed; two hashes of the seed give 48 characters,
 * and the 11 hex digits of the timestamp overwrite fixed positions in them.
 */
object UltraSign {

    fun sign(body: String, ts: Long): String {
        val queryHash = hash(SIGNED_QUERY + ts.toString(16))
        val bodyHash = hash(body + (ts ushr 7).toString(2))
        val maskedBodyHash = hash(maskBody(body.encodeToByteArray(), if (ts % 2 == 0L) ALPHABET_EVEN_TS else ALPHABET_ODD_TS))

        val seed = seed(ts, queryHash, bodyHash, maskedBodyHash)
        val first = hash(seed + queryHash.byteAt(7) + bodyHash.byteAt(29))
        val second = hash(seed + maskedBodyHash.byteAt(31))
        val sign = (first.take(24) + second.take(24)).toCharArray()

        val tsHex = ts.toString(16).padStart(TS_POSITIONS.size, '0')
        TS_POSITIONS.forEachIndexed { i, position -> sign[position] = tsHex[i] }
        return String(sign)
    }

    private fun seed(ts: Long, queryHash: String, bodyHash: String, maskedBodyHash: String): ByteArray {
        fun tsByte(shift: Int) = (ts ushr shift).toByte()
        return byteArrayOf(
            1, tsByte(23), 0, 0, 0, 2, bodyHash.byteAt(11), 0, 0, 5, 0, 0, tsByte(24), 7, tsByte(15), 7, 2,
            maskedBodyHash.byteAt(19), queryHash.byteAt(23), tsByte(8), 1, 1, 0, 6, 5, 0, 4, bodyHash.byteAt(7), tsByte(31),
        )
    }

    private fun String.byteAt(index: Int) = this[index].code.toByte()

    private fun hash(input: String) = hash(input.encodeToByteArray())

    /** A 128-bit Merkle-Damgård hash: MD-style padding, one ARX round per little-endian word. */
    private fun hash(input: ByteArray): String {
        var a = 0xDEADBEEF.toInt()
        var b = 0x12345678
        var c = 0xABCDEF01.toInt()
        var d = 0xFEEDCAFE.toInt()
        val padded = pad(input)
        for (offset in padded.indices step 4) {
            val word = padded.readIntLittleEndian(offset)
            val t1 = choose(b, a, d) + c + word
            val t2 = word + b + (t1 xor a xor d)
            val t3 = a + word + choose(t2, t1, d)
            d = (word + d + (t2 xor t1 xor t3)).rotateLeft(11)
            a = t3.rotateLeft(3)
            c = t1.rotateLeft(5)
            b = t2.rotateLeft(7)
        }
        return buildString {
            for (word in intArrayOf(c, b, a, d)) {
                for (shift in 28 downTo 0 step 4) append(HASH_ALPHABET[(word ushr shift) and 15])
            }
        }
    }

    private fun choose(selector: Int, x: Int, y: Int) = (selector and x) or (selector.inv() and y)

    private fun pad(input: ByteArray): ByteArray {
        val padded = input.copyOf(((input.size + 9) / 64 + 1) * 64)
        padded[input.size] = 0x80.toByte()
        val bits = input.size.toLong() * 8
        for (i in 0 until 8) padded[padded.size - 8 + i] = (bits ushr (8 * i)).toByte()
        return padded
    }

    private fun maskBody(body: ByteArray, alphabet: String): String {
        val padding = (3 - body.size % 3) % 3
        val stream = keystream(body.size)
        val bytes = ByteArray(body.size + padding)
        for (i in body.indices) bytes[i] = (body[i].toInt() xor stream[i].toInt()).toByte()
        return buildString {
            for (i in bytes.indices step 3) {
                val group = ((bytes[i].toInt() and 0xFF) shl 16) or ((bytes[i + 1].toInt() and 0xFF) shl 8) or (bytes[i + 2].toInt() and 0xFF)
                for (shift in 18 downTo 0 step 6) append(alphabet[(group ushr shift) and 63])
            }
            repeat(padding) { append('=') }
        }
    }

    // RC4 with two changes: the key schedule XORs S[i] with i after each swap,
    // and output reads S[S[i] + S[j] + 1].
    private fun keystream(length: Int): ByteArray {
        val s = IntArray(256) { it }
        var j = 0
        for (i in 0 until 256) {
            j = (j + RC4_KEY[i % RC4_KEY.size] + s[i]) and 255
            val swapped = s[j]
            s[j] = s[i]
            s[i] = swapped xor i
        }
        var i = 0
        j = 0
        return ByteArray(length) {
            i = (i + 1) and 255
            j = (j + s[i]) and 255
            val swapped = s[i]
            s[i] = s[j]
            s[j] = swapped
            s[(s[i] + s[j] + 1) and 255].toByte()
        }
    }

    private const val SIGNED_QUERY = "a810devicepcnov27platformweb"

    private val RC4_KEY = intArrayOf(1, 3, 7)
    private const val ALPHABET_EVEN_TS = "UalVqQk8T7+5oJxC6MzIniWDrc3XERGN/wdLyp90mf2tHuvsgeSjZbBF1KAOPhY4"
    private const val ALPHABET_ODD_TS = "zI3XZb8T7+5opF1KJxUaBqQk90mf6MlVCEceSjAOPhY42RGN/wdLytHuvsgniWDr"

    private val HASH_ALPHABET = "0123456789abcdef".map { "br5NH9CxpvJzmEt3OqoF7jgWMIZ2UnASfc8K6XaLYylT1eVBGh4sdQkDwRP0ui"[it.code % 62] }

    private val TS_POSITIONS = intArrayOf(41, 37, 23, 29, 13, 19, 5, 47, 7, 11, 17)
}

private fun ByteArray.readIntLittleEndian(offset: Int): Int =
    (this[offset].toInt() and 0xFF) or
        ((this[offset + 1].toInt() and 0xFF) shl 8) or
        ((this[offset + 2].toInt() and 0xFF) shl 16) or
        ((this[offset + 3].toInt() and 0xFF) shl 24)

// --------------------------------------------------------------- BytesData

/**
 * The `bytesData` field signed methods answer with: their JSON, AES-192-CBC
 * encrypted. The key comes from the buvid3 cookie and the request's id field
 * (`comic_id`, `ep_id`, `urls`); the IV is the key's first 16 bytes.
 */
object BytesData {

    fun decrypt(data: ByteArray, buvid3: String, idField: String): String =
        aesDecryptCbc(data, key(buvid3, idField)).decodeToString()

    private fun key(buvid3: String, idField: String): ByteArray {
        val buvid = buvid3.encodeToByteArray().filterIndexed { i, _ -> i % 2 == 0 }.take(18).toByteArray()
        val id = idField.encodeToByteArray().takeLast(3).toByteArray()
        val key = buvid + "web".encodeToByteArray() + id
        return key + ByteArray(24 - key.size) { '='.code.toByte() }
    }
}

// ------------------------------------------------------------------ M2

/**
 * The reader's fingerprint token (m2). User agent, languages and platform
 * follow the request's own headers; hardware fields are picked once per
 * install from common values for that kind of browser.
 */
object M2 {

    fun fingerprint(userAgent: String, acceptLanguage: String?, timeZone: String, seed: Long): String {
        val random = Random(seed)
        val isChrome = "Chrome/" in userAgent
        val isMobile = "Android" in userAgent || "Mobile" in userAgent
        val (width, height) = (if (isMobile) MOBILE_SCREENS else DESKTOP_SCREENS).random(random)
        val browserBars = if (isMobile) random.nextInt(110, 150) else random.nextInt(80, 130)
        val fields = listOf(
            userAgent,
            languages(acceptLanguage),
            "x${width}y${height}c24p24",
            if (isChrome) (if (isMobile) MOBILE_MEMORY else DESKTOP_MEMORY).random(random) else "#",
            if (isMobile) MOBILE_CORES.random(random) else DESKTOP_CORES.random(random),
            if (isChrome) "Google Inc." else "#",
            platform(userAgent, random),
            "#",
            "#",
            timeZone,
            if (random.nextInt(100) < if (isMobile) 80 else 20) "1" else "0",
            "false",
            "#",
            "${width}x${height - browserBars}",
            isMobile.toString(),
            "#",
            "#",
            "2",
            "0",
            "0",
            "0",
        )
        return buildString {
            append("""{"bilibili_0":1,""")
            append(""""bilibili_16":"Error|at g|at encodeM2Sync|at Object.generate",""")
            append("\"bilibili_17\":\"").append(fields.joinToString("|")).append("\",")
            append(""""bilibili_18":"C.de.1|C.ga.1|C.pa.1|C.ca.1|H.cm.1|H.tb.1|H.tL.1|H.tn.1|H.gt.1|O.tp.1|O.tb.1|O.cm.1|O.gt.1|O.de.1|O.ga.1|O.pa.1|O.ca.1|W.rs.1|W.gr.1|W.gn.1|W2.rs.1|W2.gr.1|W2.gn.1|U.cL.1|U.rL.1|w.Bb.1|H.ss.1|H.sg.1",""")
            append(""""bilibili_19":"r|v"}""")
        }
    }

    private fun languages(acceptLanguage: String?): String = acceptLanguage
        ?.split(',')
        ?.map { it.substringBefore(';').trim() }
        ?.filter { it.isNotEmpty() }
        ?.joinToString(",")
        ?.ifEmpty { null }
        ?: "en-US,en"

    private fun platform(userAgent: String, random: Random) = when {
        "Android" in userAgent -> listOf("Linux armv8l", "Linux aarch64").random(random)
        "Windows" in userAgent -> "Win32"
        "Macintosh" in userAgent -> "MacIntel"
        else -> "Linux x86_64"
    }

    /** Base64 over the reader's own alphabet, with 'z' for padding. */
    fun fromBase64(base64: String): String = buildString {
        for (c in base64) append(if (c == '=') 'z' else M2_ALPHABET[BASE64_ALPHABET.indexOf(c)])
    }

    private val MOBILE_SCREENS = listOf(412 to 915, 393 to 873, 360 to 800, 384 to 854, 412 to 892, 360 to 780, 393 to 852, 384 to 832)
    private val DESKTOP_SCREENS = listOf(1920 to 1080, 1536 to 864, 1366 to 768, 2560 to 1440, 1440 to 900, 1280 to 720, 1680 to 1050)

    private val MOBILE_MEMORY = listOf("4", "8", "8")
    private val DESKTOP_MEMORY = listOf("4", "8", "8", "8")
    private val MOBILE_CORES = listOf("8", "8", "8", "6")
    private val DESKTOP_CORES = listOf("4", "8", "8", "12", "16")

    private const val BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    private const val M2_ALPHABET = "ZBCDe0WGH1IJ9Kl3MNo2PQRstuVF+/=XY5Aab4cdEfghij6kLmnOpq7rSTU8vwxyz"
}

// ---------------------------------------------------------- ImageCipher/Interceptor

private val JPEG_SIGNATURE = "ffd8ff".decodeHex()

/**
 * Images ImageToken hands out with a `cpx` parameter: one mode byte, then the
 * image with 69 extra marker bytes inserted at positions seeded by the url's
 * `ts`. Markers 4..68 hold the server's P-256 public key. The head of the
 * image is AES encrypted with the ECDH secret of that key and the reader's
 * (m1), the IV taken from `cpx`; the rest is plain.
 */
object ImageCipher {

    fun decrypt(encrypted: Buffer, cpx: ByteArray, ts: Long, privateKey: PrivateKey): Buffer {
        val imageLength = (encrypted.size - 1 - MARKER_COUNT).toInt()
        if (imageLength <= MARKER_COUNT) throw IOException("Image too short to decrypt")
        val mode = MODES[encrypted[0].toInt()] ?: throw IOException("Unknown image mode ${encrypted[0]}")
        val markers = markerPositions(imageLength, ts - imageLength - MARKER_COUNT)

        val serverKey = ByteArray(SERVER_KEY_SIZE) { encrypted[1L + markers[SERVER_KEY_MARKER + it]] }
        val image = Buffer()
        var start = 0
        for (marker in markers) {
            encrypted.copyTo(image, 1L + start, (marker - start).toLong())
            start = marker + 1
        }
        encrypted.copyTo(image, 1L + start, encrypted.size - 1 - start)

        val iv = IvParameterSpec(cpx.copyOfRange(mode.ivOffset, mode.ivOffset + 16))
        val head = image.readByteArray(minOf(mode.encryptedLength, imageLength).toLong())
        val plainHead = Cipher.getInstance(mode.transformation).apply {
            init(Cipher.DECRYPT_MODE, SecretKeySpec(sharedSecret(serverKey, privateKey), "AES"), iv)
        }.doFinal(head)
        return Buffer().write(plainHead).apply { writeAll(image) }
    }

    /** 69 distinct positions below [range], ascending, from a 32-bit LCG. */
    private fun markerPositions(range: Int, seed: Long): IntArray {
        var state = seed and 0xFFFFFFFF
        val positions = LinkedHashSet<Int>()
        while (positions.size < MARKER_COUNT) {
            state = (state * 1664525 + 1013904223) and 0xFFFFFFFF
            positions += (state.toDouble() / 4294967296.0 * range).toInt()
        }
        return positions.toIntArray().apply { sort() }
    }

    private fun sharedSecret(serverKey: ByteArray, privateKey: PrivateKey): ByteArray =
        KeyAgreement.getInstance("ECDH").run {
            init(privateKey)
            doPhase(Ece.rawToPublicKey(serverKey), true)
            generateSecret()
        }

    private class Mode(val transformation: String, val ivOffset: Int, val encryptedLength: Int)

    private val MODES = mapOf(
        3 to Mode("AES/CTR/NoPadding", 25, 25600),
        6 to Mode("AES/CBC/PKCS5Padding", 33, 21520),
        7 to Mode("AES/CTR/NoPadding", 25, 25600),
        8 to Mode("AES/CTR/NoPadding", 31, 25600),
    )

    private const val MARKER_COUNT = 69
    private const val SERVER_KEY_MARKER = 4
    private const val SERVER_KEY_SIZE = 65
}

/**
 * The reader's shared P-256 key pair. ImageToken is issued for this public
 * key (m1), so the host-wide manga image client must decrypt with the very
 * same private key — one pair for every built-in bilibili source.
 */
object BilibiliImageCrypto {

    val keyPair by lazy {
        KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    }

    val m1: String by lazy {
        Base64.encodeToString(Ece.publicKeyToRaw(keyPair.public as ECPublicKey), Base64.NO_WRAP)
    }

    /** Drop into any OkHttp client that loads manga images; no-op without `cpx`. */
    val imageInterceptor: Interceptor by lazy { ImageInterceptor(keyPair.private) }
}

/** Decrypts the images ImageToken hands out with a `cpx` parameter. */
class ImageInterceptor(private val privateKey: PrivateKey) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val response = chain.proceed(chain.request())
        val url = response.request.url
        val cpx = url.queryParameter("cpx") ?: return response
        if (!response.isSuccessful) return response
        // Original quality can return a plain JPEG even when the URL contains cpx.
        if (response.body.source().rangeEquals(0, JPEG_SIGNATURE)) return response

        val ts = url.queryParameter("ts")?.toLong(16) ?: throw IOException("Image url without ts")
        val encrypted = Buffer()
        response.body.source().use { it.readAll(encrypted) }
        val image = try {
            ImageCipher.decrypt(encrypted, Base64.decode(cpx, Base64.DEFAULT), ts, privateKey)
        } catch (e: GeneralSecurityException) {
            throw IOException("Image decryption failed", e)
        } catch (e: IllegalArgumentException) {
            throw IOException("Image decryption failed", e)
        }
        return response.newBuilder().body(image.asResponseBody(contentLength = image.size)).build()
    }
}
