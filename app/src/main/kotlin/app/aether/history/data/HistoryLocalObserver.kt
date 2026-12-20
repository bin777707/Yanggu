package app.aether.history.data

import dagger.Reusable
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.toManga
import app.aether.core.db.entity.toMangaTags
import app.aether.history.domain.model.MangaWithHistory
import app.aether.list.domain.ListFilterOption
import app.aether.list.domain.ListSortOrder
import app.aether.local.data.index.LocalMangaIndex
import app.aether.local.domain.LocalObserveMapper
import app.aether.parsers.model.Manga
import javax.inject.Inject

@Reusable
class HistoryLocalObserver @Inject constructor(
	localMangaIndex: LocalMangaIndex,
	private val db: MangaDatabase,
) : LocalObserveMapper<HistoryWithManga, MangaWithHistory>(localMangaIndex) {

	fun observeAll(
		order: ListSortOrder,
		filterOptions: Set<ListFilterOption>,
		limit: Int
	) = db.getHistoryDao().observeAll(order, filterOptions, limit).mapToLocal()

	override fun toManga(e: HistoryWithManga) = e.manga.toManga(e.tags.toMangaTags(), null)

	override fun toResult(e: HistoryWithManga, manga: Manga) = MangaWithHistory(
		manga = manga,
		history = e.history.toMangaHistory(),
	)
}
