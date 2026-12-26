package app.aether.search.ui

import android.app.SearchManager
import android.content.ContentResolver
import android.content.Context
import android.content.SearchRecentSuggestionsProvider
import android.net.Uri
import android.provider.SearchRecentSuggestions
import androidx.core.net.toUri
import app.aether.BuildConfig

class MangaSuggestionsProvider : SearchRecentSuggestionsProvider() {

	private var providerAuthority: String = AUTHORITY

	init {
		setupSuggestions(AUTHORITY, MODE)
	}

	override fun attachInfo(context: Context, info: android.content.pm.ProviderInfo?) {
		// Repacked builds may rewrite android:authorities while the dex keeps the BuildConfig
		// authority baked in. The installed ProviderInfo is the truth for this process, so
		// rebind the suggestion database to it before the framework reads anything.
		val installed = info?.authority?.substringBefore(';')
		if (!installed.isNullOrEmpty()) {
			providerAuthority = installed
			setupSuggestions(installed, MODE)
		}
		super.attachInfo(context, info)
	}

	companion object {

		private const val AUTHORITY_SUFFIX = ".MangaSuggestionsProvider"
		private const val AUTHORITY = "${BuildConfig.APPLICATION_ID}$AUTHORITY_SUFFIX"
		private const val MODE = DATABASE_MODE_QUERIES

		fun createSuggestions(context: Context): SearchRecentSuggestions {
			return SearchRecentSuggestions(context, resolveAuthority(context) ?: AUTHORITY, MODE)
		}

		/**
		 * Authority of the suggestions provider installed under THIS package. A repacked APK
		 * keeps the original applicationId in its dex while the manifest may declare a
		 * different authority, so prefer whichever candidate resolves to a provider we own
		 * (same UID, so exported=false stays queryable). Callers wrap their queries, so a
		 * miss degrades to an empty result instead of a visible error.
		 */
		fun resolveAuthority(context: Context): String? {
			val pm = context.packageManager
			val own = context.packageName
			val candidates = listOf(own + AUTHORITY_SUFFIX, AUTHORITY).distinct()
			candidates.forEach { authority ->
				val info = pm.resolveContentProvider(authority, 0) ?: return@forEach
				if (info.packageName == own) return authority
			}
			return candidates.firstOrNull { pm.resolveContentProvider(it, 0) != null }
		}

		fun queryUri(context: Context): Uri? = resolveAuthority(context)?.let { authority ->
			Uri.Builder()
				.scheme(ContentResolver.SCHEME_CONTENT)
				.authority(authority)
				.appendPath(SearchManager.SUGGEST_URI_PATH_QUERY)
				.build()
		}

		fun uri(context: Context): Uri? = resolveAuthority(context)?.let { authority ->
			"content://$authority/suggestions".toUri()
		}
	}
}
