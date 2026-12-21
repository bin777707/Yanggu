package app.aether.core.parser.favicon

import android.graphics.Color
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.LayerDrawable
import android.net.Uri
import android.os.Build
import coil3.ColorImage
import coil3.ImageLoader
import coil3.asImage
import coil3.decode.DataSource
import coil3.decode.ImageSource
import coil3.fetch.FetchResult
import coil3.fetch.Fetcher
import coil3.fetch.ImageFetchResult
import coil3.fetch.SourceFetchResult
import coil3.request.Options
import coil3.size.pxOrElse
import coil3.toAndroidUri
import coil3.toBitmap
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.runInterruptible
import okio.FileSystem
import okio.IOException
import okio.Path.Companion.toOkioPath
import app.aether.R
import app.aether.compat.tachiyomi.TachiyomiExtensionLoader
import app.aether.compat.tachiyomi.TachiyomiExtensionRegistry
import app.aether.compat.tachiyomi.TachiyomiMangaRepository
import app.aether.compat.tachiyomi.TachiyomiMangaSource
import app.aether.compat.tachiyomi.model.LoadedExtension
import app.aether.core.exceptions.CloudFlareProtectedException
import app.aether.core.model.MangaSource
import app.aether.core.parser.EmptyMangaRepository
import app.aether.core.parser.MangaRepository
import app.aether.core.parser.ParserMangaRepository
import app.aether.core.parser.external.ExternalMangaRepository
import app.aether.core.util.MimeTypes
import app.aether.core.util.ext.fetch
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.core.util.ext.toMimeTypeOrNull
import app.aether.local.data.FaviconCache
import app.aether.local.data.LocalMangaRepository
import app.aether.local.data.LocalStorageCache
import app.aether.parsers.util.runCatchingCancellable
import java.io.File
import javax.inject.Inject
import coil3.Uri as CoilUri

class FaviconFetcher(
	private val uri: Uri,
	private val options: Options,
	private val imageLoader: ImageLoader,
	private val mangaRepositoryFactory: MangaRepository.Factory,
	private val localStorageCache: LocalStorageCache,
) : Fetcher {

	override suspend fun fetch(): FetchResult? {
		val mangaSource = MangaSource(uri.schemeSpecificPart)

		return when (val repo = mangaRepositoryFactory.create(mangaSource)) {
			is ParserMangaRepository -> fetchParserFavicon(repo)
			is ExternalMangaRepository -> fetchPluginIcon(repo)
			is EmptyMangaRepository -> ImageFetchResult(
				image = ColorImage(Color.WHITE),
				isSampled = false,
				dataSource = DataSource.MEMORY,
			)

			is LocalMangaRepository -> imageLoader.fetch(R.drawable.ic_storage, options)

			// Tachiyomi extension sources: the icon is the extension APK's launcher icon.
			is TachiyomiMangaRepository -> fetchExtensionIcon(mangaSource)

			else -> throw IllegalArgumentException("Unsupported repo ${repo.javaClass.simpleName}")
		}
	}

    private suspend fun fetchExtensionIcon(source: app.aether.parsers.model.MangaSource): FetchResult {
        val pkg = (source as? TachiyomiMangaSource)?.pkg
            ?: throw IllegalArgumentException("Unsupported extension source ${source.name}")
        val pm = options.context.packageManager
        val icon = runInterruptible {
            // 1) System-installed copy of the extension APK, if present.
            runCatching { pm.getApplicationIcon(pkg) }.getOrNull()
                // 2) Private ".ext" install: read the launcher icon straight
                //    from the archive (extensions are never system packages,
                //    so step 1 alone always missed and showed a blank tile).
                ?: privateExtensionIcon(pkg)
        }
        if (icon == null) {
            // No icon available: fail the request so FaviconView renders its
            // letter fallback instead of a blank white square.
            throw NoSuchElementException("No icon for extension $pkg")
        }
        return ImageFetchResult(
            image = icon.nonAdaptive().asImage(),
            isSampled = false,
            dataSource = DataSource.DISK,
        )
    }

    private fun privateExtensionIcon(pkg: String): Drawable? {
        val context = options.context
        val apk = TachiyomiExtensionRegistry.extensions
            .filterIsInstance<LoadedExtension>()
            .firstOrNull { it.pkgName == pkg }
            ?.apkFile
            ?: File(TachiyomiExtensionLoader.getPrivateExtensionDir(context), "$pkg.ext")
                .takeIf { it.exists() }
            ?: return null
        if (!apk.exists()) return null
        val info = runCatching {
            context.packageManager.getPackageArchiveInfo(apk.absolutePath, 0)?.applicationInfo
        }.getOrNull() ?: return null
        // Android 13+ getPackageArchiveInfo leaves sourceDir null; point it at
        // the archive so loadIcon can read mipmap resources from it.
        if (info.sourceDir.isNullOrEmpty()) info.sourceDir = apk.absolutePath
        if (info.publicSourceDir.isNullOrEmpty()) info.publicSourceDir = apk.absolutePath
        return runCatching { info.loadIcon(context.packageManager) }.getOrNull()
    }

	private suspend fun fetchParserFavicon(repository: ParserMangaRepository): FetchResult {
		val sizePx = maxOf(
			options.size.width.pxOrElse { FALLBACK_SIZE },
			options.size.height.pxOrElse { FALLBACK_SIZE },
		)
		val cacheKey = options.diskCacheKey ?: "${repository.source.name}_$sizePx"
		if (options.diskCachePolicy.readEnabled) {
			localStorageCache[cacheKey]?.let { file ->
				return SourceFetchResult(
					source = ImageSource(file.toOkioPath(), FileSystem.SYSTEM),
					mimeType = MimeTypes.probeMimeType(file)?.toString(),
					dataSource = DataSource.DISK,
				)
			}
		}
		var favicons = repository.getFavicons()
		var lastError: Exception? = null
		while (favicons.isNotEmpty()) {
			currentCoroutineContext().ensureActive()
			val icon = favicons.find(sizePx) ?: throwNSEE(lastError)
			try {
				val result = imageLoader.fetch(icon.url, options)
				if (result != null) {
					return if (options.diskCachePolicy.writeEnabled) {
						writeToCache(cacheKey, result)
					} else {
						result
					}
				} else {
					favicons -= icon
				}
			} catch (e: CloudFlareProtectedException) {
				throw e
			} catch (e: IOException) {
				lastError = e
				favicons -= icon
			}
		}
		throwNSEE(lastError)
	}

	private suspend fun fetchPluginIcon(repository: ExternalMangaRepository): FetchResult {
		val source = repository.source
		val pm = options.context.packageManager
		val icon = runInterruptible {
			val provider = pm.resolveContentProvider(source.authority, 0)
			provider?.loadIcon(pm) ?: pm.getApplicationIcon(source.packageName)
		}
		return ImageFetchResult(
			image = icon.nonAdaptive().asImage(),
			isSampled = false,
			dataSource = DataSource.DISK,
		)
	}

	private suspend fun writeToCache(key: String, result: FetchResult): FetchResult = runCatchingCancellable {
		when (result) {
			is ImageFetchResult -> {
				if (result.dataSource == DataSource.NETWORK) {
					localStorageCache.set(key, result.image.toBitmap()).asFetchResult()
				} else {
					result
				}
			}

			is SourceFetchResult -> {
				if (result.dataSource == DataSource.NETWORK) {
					result.source.source().use {
						localStorageCache.set(key, it, result.mimeType?.toMimeTypeOrNull()).asFetchResult()
					}
				} else {
					result
				}
			}
		}
	}.onFailure {
		it.printStackTraceDebug()
	}.getOrDefault(result)

	private fun File.asFetchResult() = SourceFetchResult(
		source = ImageSource(toOkioPath(), FileSystem.SYSTEM),
		mimeType = MimeTypes.probeMimeType(this)?.toString(),
		dataSource = DataSource.DISK,
	)

	class Factory @Inject constructor(
		private val mangaRepositoryFactory: MangaRepository.Factory,
		@FaviconCache private val faviconCache: LocalStorageCache,
	) : Fetcher.Factory<CoilUri> {

		override fun create(
			data: CoilUri,
			options: Options,
			imageLoader: ImageLoader
		): Fetcher? = if (data.scheme == URI_SCHEME_FAVICON) {
			FaviconFetcher(data.toAndroidUri(), options, imageLoader, mangaRepositoryFactory, faviconCache)
		} else {
			null
		}
	}

	private companion object {

		const val FALLBACK_SIZE = 9999 // largest icon

		private fun throwNSEE(lastError: Exception?): Nothing {
			if (lastError != null) {
				throw lastError
			} else {
				throw NoSuchElementException("No favicons found")
			}
		}

		private fun Drawable.nonAdaptive() =
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && this is AdaptiveIconDrawable) {
				LayerDrawable(arrayOf(background, foreground))
			} else {
				this
			}

	}
}

