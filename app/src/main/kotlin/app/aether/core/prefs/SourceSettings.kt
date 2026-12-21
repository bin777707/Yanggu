package app.aether.core.prefs

import android.content.Context
import android.content.SharedPreferences.OnSharedPreferenceChangeListener
import androidx.core.content.edit
import app.aether.core.util.ext.getEnumValue
import app.aether.core.util.ext.putEnumValue
import app.aether.core.util.ext.sanitizeHeaderValue
import app.aether.parsers.config.ConfigKey
import app.aether.parsers.config.MangaSourceConfig
import app.aether.parsers.model.MangaSource
import app.aether.parsers.model.SortOrder
import app.aether.parsers.util.ifNullOrEmpty
import app.aether.parsers.util.nullIfEmpty
import app.aether.settings.utils.validation.DomainValidator
import java.io.File

class SourceSettings(context: Context, source: MangaSource) : MangaSourceConfig {

    private val prefs = context.getSharedPreferences(
        source.name.replace(File.separatorChar, '$'),
        Context.MODE_PRIVATE,
    )

	var defaultSortOrder: SortOrder?
		get() = prefs.getEnumValue(KEY_SORT_ORDER, SortOrder::class.java)
		set(value) = prefs.edit { putEnumValue(KEY_SORT_ORDER, value) }

	val isSlowdownEnabled: Boolean
		get() = prefs.getBoolean(KEY_SLOWDOWN, false)

	/** Opt-in automatic retry of failed downloads from this source. */
	val isAutoRetryEnabled: Boolean
		get() = prefs.getBoolean(KEY_AUTO_RETRY, false)

	/** Base interval in minutes. The n-th retry waits n times this interval. */
	val autoRetryIntervalMinutes: Int
		get() = prefs.getString(KEY_AUTO_RETRY_INTERVAL, null)?.toIntOrNull()?.takeIf { it > 0 }
			?: DEFAULT_RETRY_INTERVAL_MINUTES

	/**
	 * Retry limit. Only "unlimited" (-1) is offered: the download keeps retrying until it is
	 * paused or cancelled. Values saved by older versions (1/3/5/10 retries) are treated the
	 * same way so that existing users get the new behaviour too.
	 */
	val autoRetryMaxRetries: Int
		get() = prefs.getString(KEY_AUTO_RETRY_MAX, null)?.toIntOrNull()?.takeIf { it < 0 }
			?: DEFAULT_RETRY_MAX

	val isCaptchaNotificationsDisabled: Boolean
		get() = prefs.getBoolean(KEY_NO_CAPTCHA, false)

	@Suppress("UNCHECKED_CAST")
	override fun <T> get(key: ConfigKey<T>): T {
		return when (key) {
			is ConfigKey.UserAgent -> prefs.getString(key.key, key.defaultValue)
				.ifNullOrEmpty { key.defaultValue }
				.sanitizeHeaderValue()

			is ConfigKey.Domain -> prefs.getString(key.key, key.defaultValue)
				?.trim()
				?.takeIf { DomainValidator.isValidDomain(it) }
				?: key.defaultValue

			is ConfigKey.ShowSuspiciousContent -> prefs.getBoolean(key.key, key.defaultValue)
			is ConfigKey.SplitByTranslations -> prefs.getBoolean(key.key, key.defaultValue)
			is ConfigKey.PreferredImageServer -> prefs.getString(key.key, key.defaultValue)?.nullIfEmpty()
		} as T
	}

	operator fun <T> set(key: ConfigKey<T>, value: T) = prefs.edit {
		when (key) {
			is ConfigKey.Domain -> putString(key.key, value as String?)
			is ConfigKey.ShowSuspiciousContent -> putBoolean(key.key, value as Boolean)
			is ConfigKey.UserAgent -> putString(key.key, (value as String?)?.sanitizeHeaderValue())
			is ConfigKey.SplitByTranslations -> putBoolean(key.key, value as Boolean)
			is ConfigKey.PreferredImageServer -> putString(key.key, value as String? ?: "")
		}
	}

	fun subscribe(listener: OnSharedPreferenceChangeListener) {
		prefs.registerOnSharedPreferenceChangeListener(listener)
	}

	fun unsubscribe(listener: OnSharedPreferenceChangeListener) {
		prefs.unregisterOnSharedPreferenceChangeListener(listener)
	}

	companion object {

		const val KEY_DOMAIN = "domain"
		const val KEY_NO_CAPTCHA = "no_captcha"
		const val KEY_SLOWDOWN = "slowdown"
		const val KEY_SORT_ORDER = "sort_order"
		const val KEY_AUTO_RETRY = "auto_retry"
		const val KEY_AUTO_RETRY_INTERVAL = "auto_retry_interval"
		const val KEY_AUTO_RETRY_MAX = "auto_retry_max"
		const val DEFAULT_RETRY_INTERVAL_MINUTES = 5
		/** Unlimited retries: the download keeps retrying until paused or cancelled. */
		const val DEFAULT_RETRY_MAX = -1
	}
}
