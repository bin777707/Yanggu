package app.aether.core

import android.app.Application
import android.content.Intent
import android.os.Build
import androidx.annotation.WorkerThread
import androidx.appcompat.app.AppCompatDelegate
import androidx.hilt.work.HiltWorkerFactory
import androidx.room.InvalidationTracker
import androidx.work.Configuration
import dagger.hilt.android.HiltAndroidApp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.launch
import okhttp3.internal.platform.PlatformRegistry
import app.aether.core.network.MangaHttpClient
import org.conscrypt.Conscrypt
import app.aether.account.data.AccountSession
import app.aether.core.cache.CacheJanitor
import app.aether.core.db.MangaDatabase
import app.aether.core.prefs.AppSettings
import app.aether.core.ui.LauncherIconManager
import app.aether.core.ui.util.ActivityRecreationHandle
import app.aether.core.util.ext.processLifecycleScope
import app.aether.local.data.LocalStorageChanges
import app.aether.local.data.index.LocalMangaIndex
import app.aether.local.domain.model.LocalManga
import app.aether.settings.work.WorkScheduleManager
import java.security.Security
import javax.inject.Inject
import javax.inject.Provider

@HiltAndroidApp
open class BaseApp : Application(), Configuration.Provider {

	@Inject
	lateinit var databaseObserversProvider: Provider<Set<@JvmSuppressWildcards InvalidationTracker.Observer>>

	@Inject
	lateinit var activityLifecycleCallbacks: Set<@JvmSuppressWildcards ActivityLifecycleCallbacks>

	@Inject
	lateinit var database: Provider<MangaDatabase>

	@Inject
	lateinit var settings: AppSettings

	@Inject
	lateinit var workerFactory: HiltWorkerFactory

	@Inject
	lateinit var workScheduleManager: WorkScheduleManager

	@Inject
	lateinit var localMangaIndexProvider: Provider<LocalMangaIndex>

	@Inject
	lateinit var accountSession: AccountSession

	@Inject
	lateinit var activityRecreationHandle: ActivityRecreationHandle

	@Inject
	lateinit var cacheJanitor: CacheJanitor

	@Inject
	@LocalStorageChanges
	lateinit var localStorageChanges: MutableSharedFlow<LocalManga?>

	@Inject
	@MangaHttpClient
	lateinit var okHttpClient: Provider<okhttp3.OkHttpClient>

	override val workManagerConfiguration: Configuration
		get() = Configuration.Builder()
			.setWorkerFactory(workerFactory)
			.build()

	override fun onCreate() {
		super.onCreate()
		installExtensionAbiGuard()
		PlatformRegistry.applicationContext = this // TODO replace with OkHttp.initialize
		AppCompatDelegate.setDefaultNightMode(settings.theme)
		// Apply the theme's launcher icon once the user has ever chosen one; an untouched
		// install keeps the stock black-on-white icon from the manifest.
		if (settings.hasIconThemeChoice) {
			LauncherIconManager.sync(this)
		}
		// The colour scheme follows the profile: when a switch actually changes it,
		// rebuild every screen so the new scheme's overlay applies. The launcher icon
		// stays on the main profile and needs no rebuild.
		processLifecycleScope.launch {
			var previous = accountSession.activeId
			accountSession.activeIdFlow.collect { id ->
				if (id == previous) return@collect
				val schemeChanged =
					settings.colorSchemeFor(previous) != settings.colorSchemeFor(id)
				previous = id
				if (schemeChanged) {
					activityRecreationHandle.recreateAll()
				}
			}
		}
		// TLS 1.3 support for Android < 10
		if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
			Security.insertProviderAt(Conscrypt.newProvider(), 1)
		}
		setupActivityLifecycleCallbacks()
		// Reclaim disk cache that the size-bounded caches only trim lazily while
		// writing (see CacheJanitor): oversized thumbnail directories, orphaned
		// avatar crop temporaries and leftover reader pages all survive a restart
		// without this pass.
		processLifecycleScope.launch(Dispatchers.IO) {
			cacheJanitor.sweep()
		}
		processLifecycleScope.launch(Dispatchers.Default) {
			setupDatabaseObservers()
			localStorageChanges.collect(localMangaIndexProvider.get())
		}
		processLifecycleScope.launch(Dispatchers.IO) {
			// Load installed Tachiyomi extensions (book sources) from private storage.
			runCatching {
				// Extension requests solve Cloudflare challenges through the
				// interactive WebView activity while the request is retried.
				eu.kanade.tachiyomi.network.TachiyomiHttp.cloudflareSolver = { url, headers ->
					app.aether.browser.cloudflare.CloudFlareSolveBridge.solve(this@BaseApp, url, headers)
				}
				app.aether.compat.tachiyomi.TachiyomiExtensionRegistry.initialize(
					this@BaseApp,
					okHttpClient.get(),
				)
			}.onFailure {
				android.util.Log.e("TachiyomiSources", "Extension registry init failed", it)
				app.aether.compat.tachiyomi.TachiyomiExtensionRegistry.initError =
					it.message ?: it.javaClass.simpleName
			}
		}
		workScheduleManager.init()
	}

	/**
	 * Runtime-loaded Tachiyomi extensions can hit host-classpath gaps (missing
	 * classes, JNI failures) on background threads where nothing catches the
	 * resulting Error and the process would die. Surface those on a small error
	 * screen instead; every other crash still goes to the default handler.
	 */
	private fun installExtensionAbiGuard() {
		val defaultHandler = Thread.getDefaultUncaughtExceptionHandler()
		Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
			if (isRuntimeAbiGap(throwable)) {
				android.util.Log.e("Aether", "Suppressed extension runtime error", throwable)
				runCatching {
					android.os.Handler(android.os.Looper.getMainLooper()).post {
						startActivity(
							Intent(this, ExtensionErrorActivity::class.java)
								.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
								.putExtra(
									ExtensionErrorActivity.EXTRA_DETAIL,
									eu.kanade.tachiyomi.network.describe(throwable),
								),
						)
					}
				}
			} else {
				defaultHandler?.uncaughtException(thread, throwable)
			}
		}
	}

	private fun isRuntimeAbiGap(throwable: Throwable): Boolean {
		var e: Throwable? = throwable
		while (e != null) {
			if (e is LinkageError || e is ClassNotFoundException) return true
			e = e.cause
		}
		return false
	}

	@WorkerThread
	private fun setupDatabaseObservers() {
		val tracker = database.get().invalidationTracker
		databaseObserversProvider.get().forEach {
			tracker.addObserver(it)
		}
	}

	private fun setupActivityLifecycleCallbacks() {
		activityLifecycleCallbacks.forEach {
			registerActivityLifecycleCallbacks(it)
		}
	}
}
