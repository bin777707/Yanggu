package app.aether.compat.tachiyomi

/*
 * Registry of installed Tachiyomi extensions and their sources. Initialized once at
 * app startup; exposes dynamic MangaSource entries that plug into Aether's
 * MangaRepository.Factory and MangaSourcesRepository.
 */

import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import app.aether.compat.tachiyomi.builtin.BaozimhBuiltin
import app.aether.compat.tachiyomi.builtin.BilibiliBuiltin
import app.aether.compat.tachiyomi.model.LoadedExtension
import app.aether.compat.tachiyomi.model.TachiyomiExtension
import eu.kanade.tachiyomi.AppInfo
import eu.kanade.tachiyomi.network.NetworkHelper
import eu.kanade.tachiyomi.network.TachiyomiHttp
import eu.kanade.tachiyomi.network.withTachiyomiHostInterceptors
import kotlinx.serialization.json.Json
import kotlinx.serialization.protobuf.ProtoBuf
import okhttp3.OkHttpClient
import uy.kohesive.injekt.Injekt
import uy.kohesive.injekt.api.addSingletonFactory
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.atomic.AtomicBoolean

object TachiyomiExtensionRegistry {

    private const val TAG = "TachiyomiSources"

    private val initialized = AtomicBoolean(false)
    private val lock = Any()

    private var extensionList: List<TachiyomiExtension> = emptyList()
    private var sourceMap: Map<String, Pair<TachiyomiMangaSource, eu.kanade.tachiyomi.source.Source>> = emptyMap()

    /** Last initialization failure (null = healthy); surfaced in the management UI. */
    @Volatile
    var initError: String? = null

    /** Version of the host-side Mihon compatibility layer (shown in settings). */
    const val COMPAT_VERSION = "1.0.0"

    /** Extensions-lib versions accepted by this loader. */
    const val SUPPORTED_LIB_RANGE = "1.3–1.6"

    private val sourcesState = MutableStateFlow<List<TachiyomiMangaSource>>(emptyList())

    /** Reactive view of [sources]; emits on every [reload]. */
    val sourcesFlow: StateFlow<List<TachiyomiMangaSource>> = sourcesState.asStateFlow()

    /**
     * Signature trust policy. M1 default: trust all signatures and record them.
     * A future UI should switch this to allowlist mode (see [trustedSignatures]).
     */
    @Volatile
    var trustAllSignatures: Boolean = true

    /** Signatures explicitly trusted by the user (SHA-256 hex). */
    @Volatile
    var trustedSignatures: Set<String> = emptySet()

    /**
     * Loads the runtime: wires Http stack + DI, then scans and instantiates all
     * private extensions. Idempotent; call [reload] to rescan after installs.
     */
    fun initialize(context: Context, httpClient: OkHttpClient, cloudflareClient: OkHttpClient = httpClient) {
        if (!initialized.compareAndSet(false, true)) return
        synchronized(lock) {
            // Extensions check the default client for these interceptors by
            // class name (KeiSource: Uncaught/UserAgent/Cloudflare) — see
            // eu.kanade.tachiyomi.network.HostInterceptors.kt.
            val hostClient = httpClient.withTachiyomiHostInterceptors()
            TachiyomiHttp.client = hostClient
            TachiyomiHttp.cloudflareClient =
                if (cloudflareClient === httpClient) hostClient
                else cloudflareClient.withTachiyomiHostInterceptors()
            val appContext = context.applicationContext
            this.appContext = appContext
            fillAppInfo(appContext)
            BilibiliBuiltin.install(appContext)
            BaozimhBuiltin.install(appContext)
            registerDi(appContext)
            reload(appContext)
        }
    }

    /** Rescan private extension dir; safe to call after install/uninstall. */
    fun reload(context: Context = appContextOrThrow()) {
        synchronized(lock) {
            val loaded = buildList {
                addAll(
                    TachiyomiExtensionLoader.loadPrivateExtensions(context) { _, signatures ->
                        trustAllSignatures || signatures.any { it in trustedSignatures }
                    },
                )
                // Host-shipped sources that need no APK (bilibili manga, baozimh, …).
                BilibiliBuiltin.createExtension()?.let { add(it) }
                BaozimhBuiltin.createExtension()?.let { add(it) }
            }
            extensionList = loaded
            val map = LinkedHashMap<String, Pair<TachiyomiMangaSource, eu.kanade.tachiyomi.source.Source>>()
            for (ext in loaded.filterIsInstance<LoadedExtension>()) {
                for (delegate in ext.sources) {
                    val source = TachiyomiMangaSource(
                        pkg = ext.pkgName,
                        sourceId = delegate.id,
                        sourceName = delegate.name,
                        locale = delegate.lang,
                        contentWarning = ext.contentWarning,
                    )
                    map[source.name] = source to delegate
                }
                if (ext.rejections.isNotEmpty()) {
                    Log.w(TAG, "${ext.pkgName}: partial load: ${ext.rejections}")
                }
            }
            sourceMap = map
            sourcesState.value = map.values.map { it.first }
            initError = null
            Log.i(TAG, "Loaded ${loaded.size} extension(s), ${map.size} source(s)")
        }
    }

    val extensions: List<TachiyomiExtension>
        get() = synchronized(lock) { extensionList }

    val sources: List<TachiyomiMangaSource>
        get() = synchronized(lock) { sourceMap.values.map { it.first } }

    fun delegateFor(source: TachiyomiMangaSource): eu.kanade.tachiyomi.source.Source? =
        synchronized(lock) { sourceMap[source.name]?.second }

    /**
     * Headers the extension requires for image/page requests (Referer, UA, …),
     * taken from its [eu.kanade.tachiyomi.source.online.HttpSource.headersBuilder].
     * The host image pipeline merges these into downloads, reader pages and covers.
     */
    fun headersFor(source: TachiyomiMangaSource): okhttp3.Headers? =
        (delegateFor(source) as? eu.kanade.tachiyomi.source.online.HttpSource)?.headers

    private fun registerDi(context: Context) {
        // Extensions resolve these via `by injectLazy()` / Injekt.get<T>().
        runCatching {
            Injekt.addSingletonFactory<Context> { context }
            // KeiYoushi code asks for android.app.Application specifically
            // (companion objects of source/interceptor classes); Injekt keys are
            // exact types, so the Context registration above does not satisfy it.
            Injekt.addSingletonFactory<Application> { context.applicationContext as Application }
            Injekt.addSingletonFactory { NetworkHelper(context) }
            // keiyoushi.utils.jsonInstance / protoInstance are `Injekt.get()` —
            // KeiSource extensions resolve them before every JSON request
            // (parseAs: HentaiHand lists, Danbooru chapter/post JSON, …).
            // Without these registrations each such request fails with
            // "No registered instance or factory for type …" and the whole
            // browse/detail load dies (r15: HentaiHand list, Danbooru detail).
            Injekt.addSingletonFactory<Json> {
                Json {
                    ignoreUnknownKeys = true
                    explicitNulls = false
                }
            }
            Injekt.addSingletonFactory<ProtoBuf> { ProtoBuf {} }
        }.onFailure {
            Log.w(TAG, "Injekt registration failed: $it")
        }
    }

    private fun fillAppInfo(context: Context) {
        runCatching {
            val pm = context.packageManager
            val pkg = pm.getPackageInfo(context.packageName, 0)
            AppInfo.versionName = pkg.versionName ?: "0.0.0"
            AppInfo.versionCode = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                pkg.longVersionCode.toInt()
            } else {
                @Suppress("DEPRECATION")
                pkg.versionCode
            }
            AppInfo.debug = (pm.getApplicationInfo(context.packageName, 0).flags and
                android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
        }
    }

    @Volatile
    private var appContext: Context? = null

    private fun appContextOrThrow(): Context =
        appContext ?: error("TachiyomiExtensionRegistry.initialize() not called")
}
