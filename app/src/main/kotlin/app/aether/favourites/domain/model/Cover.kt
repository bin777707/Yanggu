package app.aether.favourites.domain.model

import app.aether.core.model.MangaSource

data class Cover(
	val url: String?,
	val source: String,
	/** Id of the manga this cover belongs to, 0 when the source row did not provide it. */
	val mangaId: Long = 0L,
) {
	val mangaSource by lazy { MangaSource(source) }
}
