package app.aether.bookmarks.ui.adapter

import android.content.Context
import app.aether.bookmarks.domain.Bookmark
import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.ui.list.fastscroll.FastScroller
import app.aether.list.ui.adapter.ListHeaderClickListener
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.emptyStateListAD
import app.aether.list.ui.adapter.errorStateListAD
import app.aether.list.ui.adapter.listHeaderAD
import app.aether.list.ui.adapter.loadingFooterAD
import app.aether.list.ui.adapter.loadingStateAD
import app.aether.list.ui.model.ListModel

class BookmarksAdapter(
	clickListener: OnListItemClickListener<Bookmark>,
	headerClickListener: ListHeaderClickListener?,
) : BaseListAdapter<ListModel>(), FastScroller.SectionIndexer {

	init {
		addDelegate(ListItemType.PAGE_THUMB, bookmarkLargeAD(clickListener))
		addDelegate(ListItemType.HEADER, listHeaderAD(headerClickListener))
		addDelegate(ListItemType.STATE_ERROR, errorStateListAD(null))
		addDelegate(ListItemType.FOOTER_LOADING, loadingFooterAD())
		addDelegate(ListItemType.STATE_LOADING, loadingStateAD())
		addDelegate(ListItemType.STATE_EMPTY, emptyStateListAD(null))
	}

	override fun getSectionText(context: Context, position: Int): CharSequence? {
		return findHeader(position)?.getText(context)
	}
}
