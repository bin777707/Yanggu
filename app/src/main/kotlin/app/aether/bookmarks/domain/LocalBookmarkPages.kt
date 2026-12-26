package app.aether.bookmarks.domain

import app.aether.core.model.isLocal
import app.aether.local.data.LocalMangaRepository
import app.aether.parsers.model.Manga
import app.aether.parsers.util.runCatchingCancellable

private const val SCHEME_FILE = "file:"
private const val SCHEME_ZIP = "file+zip:"
private const val SCHEME_CONTENT = "content:"

private fun String.isLocalReadingUrl(): Boolean =
	startsWith(SCHEME_FILE, ignoreCase = true) ||
		startsWith(SCHEME_ZIP, ignoreCase = true) ||
		startsWith(SCHEME_CONTENT, ignoreCase = true)

/**
 * A bookmark created while reading online keeps the remote image URL. Once the book is stored
 * locally that URL is unreachable without a network, so it is replaced by the local page URL of
 * the same chapter/page.
 *
 * The database row is never modified here: this only fixes the in-memory model used for
 * thumbnails, page saving and opening the reader, so a local book never falls back online.
 */
suspend fun bookmarksWithLocalPages(
	manga: Manga,
	bookmarks: List<Bookmark>,
	repository: LocalMangaRepository,
): List<Bookmark> {
	if (!manga.isLocal || bookmarks.isEmpty()) {
		return bookmarks
	}
	val chapters = manga.chapters.orEmpty().associateBy { it.id }
	val pagesByChapter = HashMap<Long, List<String>>()
	return bookmarks.map { bookmark ->
		if (bookmark.imageUrl.isLocalReadingUrl()) {
			return@map bookmark
		}
		val chapter = chapters[bookmark.chapterId] ?: return@map bookmark
					val urls = pagesByChapter.getOrPut(chapter.id) {
					repository.runCatchingCancellable {
						repository.getPages(chapter).map { it.url }
					}.getOrDefault(emptyList())
					}
		bookmark.copy(imageUrl = urls.getOrNull(bookmark.page) ?: return@map bookmark)
	}
}
