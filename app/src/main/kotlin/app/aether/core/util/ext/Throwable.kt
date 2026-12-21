package app.aether.core.util.ext

import android.content.ActivityNotFoundException
import android.content.res.Resources
import android.database.sqlite.SQLiteFullException
import androidx.annotation.DrawableRes
import coil3.network.HttpException
import com.davemorrissey.labs.subscaleview.decoder.ImageDecodeException
import kotlinx.coroutines.CancellationException
import okhttp3.Response
import okhttp3.internal.http2.StreamResetException
import okio.FileNotFoundException
import okio.IOException
import okio.ProtocolException
import org.jsoup.HttpStatusException
import app.aether.BuildConfig
import app.aether.R
import app.aether.core.exceptions.BadBackupFormatException
import app.aether.core.exceptions.CaughtException
import app.aether.core.exceptions.CloudFlareBlockedException
import app.aether.core.exceptions.CloudFlareProtectedException
import app.aether.core.exceptions.EmptyHistoryException
import app.aether.core.exceptions.EmptyMangaException
import app.aether.core.exceptions.IncompatiblePluginException
import app.aether.core.exceptions.InteractiveActionRequiredException
import app.aether.core.exceptions.LocalStorageBusyException
import app.aether.core.exceptions.NoDataReceivedException
import app.aether.core.exceptions.NonFileUriException
import app.aether.core.exceptions.ProxyConfigException
import app.aether.core.exceptions.UnsupportedFileException
import app.aether.core.exceptions.UnsupportedSourceException
import app.aether.core.exceptions.WrapperIOException
import app.aether.core.exceptions.WrongPasswordException
import app.aether.core.exceptions.resolve.ExceptionResolver
import app.aether.parsers.ErrorMessages.FILTER_BOTH_LOCALE_GENRES_NOT_SUPPORTED
import app.aether.parsers.ErrorMessages.FILTER_BOTH_STATES_GENRES_NOT_SUPPORTED
import app.aether.parsers.ErrorMessages.FILTER_MULTIPLE_GENRES_NOT_SUPPORTED
import app.aether.parsers.ErrorMessages.FILTER_MULTIPLE_STATES_NOT_SUPPORTED
import app.aether.parsers.ErrorMessages.SEARCH_NOT_SUPPORTED
import app.aether.parsers.exception.AuthRequiredException
import app.aether.parsers.exception.ContentUnavailableException
import app.aether.parsers.exception.NotFoundException
import app.aether.parsers.exception.ParseException
import app.aether.parsers.exception.TooManyRequestExceptions
import app.aether.parsers.util.ifNullOrEmpty
import java.io.File
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.NoRouteToHostException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.Locale
import java.util.zip.ZipException

private const val MSG_NO_SPACE_LEFT = "No space left on device"
private const val MSG_CONNECTION_RESET = "Connection reset"
private const val IMAGE_FORMAT_NOT_SUPPORTED = "Image format not supported"

private val FNFE_MESSAGE_REGEX = Regex("^(/[^\\s:]+)?.+?\\s([A-Z]{2,6})?\\s.+$")

fun Throwable.getDisplayMessage(resources: Resources): String {
	// A non-blank message of ≤3 characters is meaningless to the user — the
	// r15 build showed exactly this ("s0"/"r0", likely an obfuscated class
	// name leaked as the message). Surface the full cause chain instead so a
	// screenshot alone identifies the thrower.
	val raw = message
	if (raw != null && raw.isNotBlank() && raw.length <= 3) return toDiagnosticMessage()
	return getDisplayMessageOrNull(resources)
		?: resources.getString(R.string.error_occurred)
}

/** Fully-qualified class name + message for each link of the cause chain. */
private fun Throwable.toDiagnosticMessage(): String {
	val sb = StringBuilder()
	var current: Throwable? = this
	var depth = 0
	while (current != null && depth < 6) {
		if (depth > 0) sb.append(" <- ")
		sb.append(current.javaClass.name)
		val msg = current.message
		if (!msg.isNullOrBlank()) sb.append(": ").append(msg)
		val next = current.cause
		if (next === current) break
		current = next
		depth++
	}
	return sb.toString()
}

/**
 * A Cloudflare challenge raised by a third-party stack (the extension runtime
 * throws its own IOException with this exact message) instead of
 * [CloudFlareProtectedException]. Treat it identically in messaging and actions.
 */
fun Throwable.isForeignCloudflareProtection(): Boolean =
    this !is app.aether.core.exceptions.CloudFlareException &&
        this is IOException &&
        message == "Protected by CloudFlare"

private fun Throwable.getDisplayMessageOrNull(resources: Resources): String? = when {
    isForeignCloudflareProtection() -> resources.getString(R.string.captcha_required_message)
    else -> getDisplayMessageByType(resources)
}

private fun Throwable.getDisplayMessageByType(resources: Resources): String? = when (this) {
    is CancellationException -> cause?.getDisplayMessageOrNull(resources) ?: message
    is CaughtException -> cause.getDisplayMessageOrNull(resources)
    is WrapperIOException -> cause.getDisplayMessageOrNull(resources)
    is AuthRequiredException -> resources.getString(R.string.auth_required)
    is InteractiveActionRequiredException -> resources.getString(R.string.additional_action_required)
    is CloudFlareProtectedException -> resources.getString(R.string.captcha_required_message)
    is CloudFlareBlockedException -> resources.getString(R.string.blocked_by_server_message)
    is ActivityNotFoundException,
    is UnsupportedOperationException,
        -> resources.getString(R.string.operation_not_supported)

    is TooManyRequestExceptions -> {
        val delay = getRetryDelay()
        val formattedTime = if (delay > 0L && delay < Long.MAX_VALUE) {
            resources.formatDurationShort(delay)
        } else {
            null
        }
        if (formattedTime != null) {
            resources.getString(R.string.too_many_requests_message_retry, formattedTime)
        } else {
            resources.getString(R.string.too_many_requests_message)
        }
    }

    is ZipException -> resources.getString(R.string.error_corrupted_zip, this.message.orEmpty())
    is SQLiteFullException -> resources.getString(R.string.error_no_space_left)
    is UnsupportedFileException -> resources.getString(R.string.text_file_not_supported)
    is BadBackupFormatException -> resources.getString(R.string.unsupported_backup_message)
    is FileNotFoundException -> parseMessage(resources) ?: message
    is AccessDeniedException -> resources.getString(R.string.no_access_to_file)
    is LocalStorageBusyException -> resources.getString(R.string.local_manga_busy)
    is NonFileUriException -> resources.getString(R.string.error_non_file_uri)
    is EmptyHistoryException -> resources.getString(R.string.history_is_empty)
    is EmptyMangaException -> reason?.let { resources.getString(it.msgResId) } ?: cause?.getDisplayMessage(resources)
    is ProxyConfigException -> resources.getString(R.string.invalid_proxy_configuration)
    is ContentUnavailableException -> message

    is ParseException -> shortMessage
    is ConnectException,
    is UnknownHostException,
    is NoRouteToHostException,
    is SocketTimeoutException -> resources.getString(R.string.network_error)

    is ImageDecodeException -> {
        val type = format?.substringBefore('/')
        val formatString = format.ifNullOrEmpty { resources.getString(R.string.unknown).lowercase(Locale.getDefault()) }
        if (type.isNullOrEmpty() || type == "image") {
            resources.getString(R.string.error_image_format, formatString)
        } else {
            resources.getString(R.string.error_not_image, formatString)
        }
    }

    is NoDataReceivedException -> resources.getString(R.string.error_no_data_received)
    is IncompatiblePluginException -> {
        cause?.getDisplayMessageOrNull(resources)?.let {
            resources.getString(R.string.plugin_incompatible_with_cause, it)
        } ?: resources.getString(R.string.plugin_incompatible)
    }

    is WrongPasswordException -> resources.getString(R.string.wrong_password)
    is NotFoundException -> resources.getString(R.string.not_found_404)
    is UnsupportedSourceException -> resources.getString(R.string.unsupported_source)

    is HttpException -> getHttpDisplayMessage(response.code, resources)
    is HttpStatusException -> getHttpDisplayMessage(statusCode, resources)

    else -> mapDisplayMessage(message, resources) ?: message
}.takeUnless { it.isNullOrBlank() }

@DrawableRes
fun Throwable.getDisplayIcon(): Int = when {
    isForeignCloudflareProtection() -> R.drawable.ic_bot_large
    else -> getDisplayIconByType()
}

private fun Throwable.getDisplayIconByType(): Int = when (this) {
    is AuthRequiredException -> R.drawable.ic_auth_key_large
    is CloudFlareProtectedException -> R.drawable.ic_bot_large
    is UnknownHostException,
    is SocketTimeoutException,
    is ConnectException,
    is NoRouteToHostException,
    is ProtocolException -> R.drawable.ic_plug_large

    is CloudFlareBlockedException -> R.drawable.ic_denied_large

    is InteractiveActionRequiredException -> R.drawable.ic_interaction_large
    else -> R.drawable.ic_error_large
}

fun Throwable.getCauseUrl(): String? = when (this) {
    is ParseException -> url
    is NotFoundException -> url
    is TooManyRequestExceptions -> url
    is CaughtException -> cause.getCauseUrl()
    is WrapperIOException -> cause.getCauseUrl()
    is NoDataReceivedException -> url
    is CloudFlareBlockedException -> url
    is CloudFlareProtectedException -> url
    is InteractiveActionRequiredException -> url
    is HttpStatusException -> url
    is UnsupportedSourceException -> manga?.publicUrl?.takeIf { it.isHttpUrl() }
    is EmptyMangaException -> manga.publicUrl.takeIf { it.isHttpUrl() }
    is HttpException -> (response.delegate as? Response)?.request?.url?.toString()
    else -> null
}

private fun getHttpDisplayMessage(statusCode: Int, resources: Resources): String? = when (statusCode) {
    HttpURLConnection.HTTP_NOT_FOUND -> resources.getString(R.string.not_found_404)
    HttpURLConnection.HTTP_FORBIDDEN -> resources.getString(R.string.access_denied_403)
    HttpURLConnection.HTTP_GATEWAY_TIMEOUT -> resources.getString(R.string.network_unavailable)
    in 500..599 -> resources.getString(R.string.server_error, statusCode)
    else -> null
}

private fun mapDisplayMessage(msg: String?, resources: Resources): String? = when {
    msg.isNullOrEmpty() -> null
    msg.contains(MSG_NO_SPACE_LEFT) -> resources.getString(R.string.error_no_space_left)
    msg.contains(IMAGE_FORMAT_NOT_SUPPORTED) -> resources.getString(R.string.error_corrupted_file)
    msg == MSG_CONNECTION_RESET -> resources.getString(R.string.error_connection_reset)
    msg == FILTER_MULTIPLE_GENRES_NOT_SUPPORTED -> resources.getString(R.string.error_multiple_genres_not_supported)
    msg == FILTER_MULTIPLE_STATES_NOT_SUPPORTED -> resources.getString(R.string.error_multiple_states_not_supported)
    msg == SEARCH_NOT_SUPPORTED -> resources.getString(R.string.error_search_not_supported)
    msg == FILTER_BOTH_LOCALE_GENRES_NOT_SUPPORTED -> resources.getString(R.string.error_filter_locale_genre_not_supported)
    msg == FILTER_BOTH_STATES_GENRES_NOT_SUPPORTED -> resources.getString(R.string.error_filter_states_genre_not_supported)
    else -> null
}

fun Throwable.isReportable(): Boolean {
    if (this is Error) {
        return true
    }
    if (this is CaughtException) {
        return cause.isReportable()
    }
    if (this is WrapperIOException) {
        return cause.isReportable()
    }
    if (ExceptionResolver.canResolve(this)) {
        return false
    }
    if (this is ParseException
        || this.isNetworkError()
        || this is CloudFlareBlockedException
        || this is CloudFlareProtectedException
        || this is BadBackupFormatException
        || this is WrongPasswordException
        || this is TooManyRequestExceptions
        || this is HttpStatusException
    ) {
        return false
    }
    return true
}

fun Throwable.isNetworkError(): Boolean {
    return this is UnknownHostException
        || this is SocketTimeoutException
        || this is StreamResetException
        || this is SocketException
        || this is HttpException && response.code == HttpURLConnection.HTTP_GATEWAY_TIMEOUT
}

/**
 * Crash reporting has been removed. Errors are only printed in debug builds; nothing is sent anywhere.
 */
fun Throwable.report(silent: Boolean = false) {
    if (BuildConfig.DEBUG && !silent) {
        printStackTrace()
    }
}

fun Throwable.isWebViewUnavailable(): Boolean {
    val trace = stackTraceToString()
    return trace.contains("android.webkit.WebView.<init>")
}

@Suppress("FunctionName")
fun NoSpaceLeftException() = IOException(MSG_NO_SPACE_LEFT)

fun FileNotFoundException.getFile(): File? {
    val groups = FNFE_MESSAGE_REGEX.matchEntire(message ?: return null)?.groupValues ?: return null
    return groups.getOrNull(1)?.let { File(it) }
}

fun FileNotFoundException.parseMessage(resources: Resources): String? {
    /*
    Examples:
    /storage/0000-0000/Android/media/d1f08350-0c25-460b-8f50-008e49de3873.jpg.tmp: open failed: EROFS (Read-only file system)
     /storage/emulated/0/Android/data/app.aether/cache/pages/fe06e192fa371e55918980f7a24c91ea.jpg: open failed: ENOENT (No such file or directory)
     /storage/0000-0000/Android/data/app.aether/files/manga/e57d3af4-216e-48b2-8432-1541d58eea1e.tmp (I/O error)
     */
    val groups = FNFE_MESSAGE_REGEX.matchEntire(message ?: return null)?.groupValues ?: return null
    val path = groups.getOrNull(1)
    val error = groups.getOrNull(2)
    val baseMessageIs = when (error) {
        "EROFS" -> R.string.no_write_permission_to_file
        "ENOENT" -> R.string.file_not_found
        else -> return null
    }
    return if (path.isNullOrEmpty()) {
        resources.getString(baseMessageIs)
    } else {
        resources.getString(
            R.string.inline_preference_pattern,
            resources.getString(baseMessageIs),
            path,
        )
    }
}

