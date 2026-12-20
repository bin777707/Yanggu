package app.aether.core.image

import android.net.Uri
import coil3.ImageLoader
import coil3.decode.DataSource
import coil3.decode.ImageSource
import coil3.fetch.Fetcher
import coil3.fetch.SourceFetchResult
import coil3.request.Options
import coil3.toAndroidUri
import kotlinx.coroutines.runInterruptible
import okio.Path.Companion.toPath
import app.aether.core.util.MimeTypes
import app.aether.core.util.ext.isZipUri
import coil3.Uri as CoilUri

class CbzFetcher(
	private val uri: Uri,
	private val options: Options,
) : Fetcher {

	override suspend fun fetch() = runInterruptible {
		val filePath = uri.schemeSpecificPart.toPath()
		val entryName = requireNotNull(uri.fragment)
		// Reuse an already opened archive: opening a ZipFileSystem indexes the whole
		// central directory, which is wasted work when it is repeated for every page.
		val fs = CbzArchiveCache.getFileSystem(filePath)
		SourceFetchResult(
			source = ImageSource(entryName.toPath(), fs),
			mimeType = MimeTypes.getMimeTypeFromExtension(entryName)?.toString(),
			dataSource = DataSource.DISK,
		)
	}

	class Factory : Fetcher.Factory<CoilUri> {

		override fun create(
			data: CoilUri,
			options: Options,
			imageLoader: ImageLoader
		): Fetcher? {
			val androidUri = data.toAndroidUri()
			return if (androidUri.isZipUri()) {
				CbzFetcher(androidUri, options)
			} else {
				null
			}
		}
	}
}
