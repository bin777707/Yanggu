package app.aether.details.ui.adapter

import android.content.Context
import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.ui.list.fastscroll.FastScroller
import app.aether.details.ui.model.ChapterListItem
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.listHeaderAD
import app.aether.list.ui.model.ListHeader
import app.aether.list.ui.model.ListModel

class ChaptersAdapter(
	onItemClickListener: OnListItemClickListener<ChapterListItem>,
) : BaseListAdapter<ListModel>(), FastScroller.SectionIndexer {

	private var hasVolumes = false

	init {
		addDelegate(ListItemType.HEADER, listHeaderAD(null))
		addDelegate(ListItemType.CHAPTER_LIST, chapterListItemAD(onItemClickListener))
		addDelegate(ListItemType.CHAPTER_GRID, chapterGridItemAD(onItemClickListener))
	}

	override suspend fun emit(value: List<ListModel>?) {
		super.emit(value)
		hasVolumes = value != null && value.any { it is ListHeader }
	}

	override fun getSectionText(context: Context, position: Int): CharSequence? {
		return if (hasVolumes) {
			findHeader(position)?.getText(context)
		} else {
			val chapter = (items.getOrNull(position) as? ChapterListItem)?.chapter ?: return null
			chapter.numberString()
		}
	}
}
