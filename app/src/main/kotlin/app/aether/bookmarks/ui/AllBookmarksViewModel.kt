package app.aether.bookmarks.ui

import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.plus
import app.aether.R
import app.aether.bookmarks.domain.Bookmark
import app.aether.bookmarks.domain.BookmarksRepository
import app.aether.bookmarks.domain.bookmarksWithLocalPages
import app.aether.core.ui.BaseViewModel
import app.aether.core.ui.util.ReversibleAction
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import app.aether.list.ui.model.EmptyState
import app.aether.list.ui.model.ListHeader
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.model.LoadingState
import app.aether.list.ui.model.toErrorState
import app.aether.local.data.LocalMangaRepository
import app.aether.parsers.model.Manga
import app.aether.reader.ui.PageSaveHelper
import javax.inject.Inject

@HiltViewModel
class AllBookmarksViewModel @Inject constructor(
	private val repository: BookmarksRepository,
	private val localMangaRepository: LocalMangaRepository,
) : BaseViewModel() {

	val onActionDone = MutableEventFlow<ReversibleAction>()

	val content: StateFlow<List<ListModel>> = repository.observeBookmarks()
		.map { map ->
			val local = map.mapValues { (manga, bookmarks) -> bookmarks.withLocalPages(manga) }
			if (local.isEmpty()) {
				listOf(
					EmptyState(
						textPrimary = R.string.no_bookmarks_yet,
						textSecondary = R.string.no_bookmarks_summary,
						actionStringRes = 0,
					),
				)
			} else {
				mapList(local)
			}
		}
		.catch { e -> emit(listOf(e.toErrorState(canRetry = false))) }
		.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Eagerly, listOf(LoadingState))

	fun removeBookmarks(ids: Set<Long>) {
		launchJob(Dispatchers.Default) {
			val handle = repository.removeBookmarks(ids)
			onActionDone.call(ReversibleAction(R.string.bookmarks_removed, handle))
		}
	}

	fun savePages(pageSaveHelper: PageSaveHelper, ids: Set<Long>) {
		launchLoadingJob(Dispatchers.Default) {
			val tasks = content.value.mapNotNull {
				if (it !is Bookmark || it.pageId !in ids) return@mapNotNull null
				PageSaveHelper.Task(
					manga = it.manga,
					chapterId = it.chapterId,
					pageNumber = it.page + 1,
					page = it.toMangaPage(),
				)
			}
			val dest = pageSaveHelper.save(tasks)
			val msg = if (dest.size == 1) R.string.page_saved else R.string.pages_saved
			onActionDone.call(ReversibleAction(msg, null))
		}
	}

	private fun mapList(data: Map<Manga, List<Bookmark>>): List<ListModel> {
		val result = ArrayList<ListModel>(data.values.sumOf { it.size + 1 })
		for ((manga, bookmarks) in data) {
			result.add(ListHeader(manga.title, R.string.more, manga))
			result.addAll(bookmarks)
		}
		return result
	}

	/**
	 * Bookmarks created while reading online keep a remote image URL. When that book is now
	 * stored locally, the local page of the same chapter/page replaces it in memory (the
	 * database row is untouched).
	 */
	private suspend fun List<Bookmark>.withLocalPages(manga: Manga): List<Bookmark> =
		bookmarksWithLocalPages(manga, this, localMangaRepository)
}
