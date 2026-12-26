package app.aether.desktop

import okhttp3.CookieJar
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Response
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.bitmap.Bitmap
import app.aether.parsers.bitmap.Rect
import app.aether.parsers.config.ConfigKey
import app.aether.parsers.config.MangaSourceConfig
import app.aether.parsers.model.MangaSource
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.util.concurrent.TimeUnit
import javax.imageio.ImageIO

/**
 * Desktop (Windows/JVM) counterpart of the Android
 * `MangaLoaderContextImpl` (app/.../core/parser/MangaLoaderContextImpl.kt).
 *
 * The parsers module is pure Kotlin/JVM and only asks its host for these
 * platform services, which is what makes a desktop build possible at all:
 *
 *  - HTTP client / cookies      -> OkHttp + a no-op cookie jar here.
 *                                  (Android uses a persistent MutableCookieJar;
 *                                  a persistent desktop jar is future work.)
 *  - evaluateJs                 -> null for now. Android evaluates JS in a
 *                                  WebView; there is no WebView on desktop.
 *                                  parsers' own tests already use the JVM
 *                                  QuickJS binding (io.webfolder:quickjs), so
 *                                  wiring a real JS engine here is the
 *                                  natural next step. Sources that need JS
 *                                  to build a request will fail until then.
 *  - getConfig                  -> every key returns its default value.
 *                                  (Android persists per-source settings;
 *                                  domain/user-agent defaults are enough for
 *                                  the prototype and for instantiation tests.)
 *  - createBitmap/redraw        -> java.awt BufferedImage + ImageIO.
 */
class DesktopMangaLoaderContext : MangaLoaderContext() {

	override val httpClient: OkHttpClient = OkHttpClient.Builder()
		.connectTimeout(15, TimeUnit.SECONDS)
		.readTimeout(30, TimeUnit.SECONDS)
		.build()

	override val cookieJar: CookieJar = CookieJar.NO_COOKIES

	@Deprecated("Provide a base url")
	override suspend fun evaluateJs(script: String): String? = evaluateJs("", script)

	override suspend fun evaluateJs(baseUrl: String, script: String): String? {
		// Prototype limitation, see class doc. Deliberately not throwing:
		// several parsers tolerate a null result and degrade gracefully.
		return null
	}

	override fun getConfig(source: MangaSource): MangaSourceConfig =
		object : MangaSourceConfig {
			@Suppress("UNCHECKED_CAST")
			override fun <T> get(key: ConfigKey<T>): T = key.defaultValue
		}

	override fun getDefaultUserAgent(): String =
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
			"(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

	override fun redrawImageResponse(
		response: Response,
		redraw: (image: Bitmap) -> Bitmap,
	): Response {
		val body = response.body ?: return response
		val bytes = body.bytes()
		val decoded = ImageIO.read(bytes.inputStream())
			?: return response.newBuilder()
				.body(Buffer().write(bytes).asResponseBody(body.contentType()))
				.build()
		val redrawn = redraw(DesktopBitmap(decoded)) as? DesktopBitmap
			?: throw IllegalStateException("redraw callback must return a DesktopBitmap")
		val out = ByteArrayOutputStream()
		check(ImageIO.write(redrawn.image, "jpeg", out)) { "No JPEG writer available" }
		return response.newBuilder()
			.body(Buffer().write(out.toByteArray()).asResponseBody("image/jpeg".toMediaType()))
			.build()
	}

	override fun createBitmap(width: Int, height: Int): Bitmap =
		DesktopBitmap(BufferedImage(width, height, BufferedImage.TYPE_INT_RGB))
}

class DesktopBitmap(
	val image: BufferedImage,
) : Bitmap {

	override val width: Int get() = image.width
	override val height: Int get() = image.height

	override fun drawBitmap(sourceBitmap: Bitmap, src: Rect, dst: Rect) {
		require(sourceBitmap is DesktopBitmap) { "sourceBitmap must be a DesktopBitmap" }
		val graphics = image.createGraphics()
		try {
			graphics.drawImage(
				sourceBitmap.image,
				dst.left, dst.top, dst.right, dst.bottom,
				src.left, src.top, src.right, src.bottom,
				null,
			)
		} finally {
			graphics.dispose()
		}
	}
}
