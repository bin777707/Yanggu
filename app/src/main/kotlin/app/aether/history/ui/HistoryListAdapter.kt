package app.aether.history.ui

import android.content.Context
import app.aether.core.ui.list.fastscroll.FastScroller
import app.aether.list.ui.adapter.MangaListAdapter
import app.aether.list.ui.adapter.MangaListListener
import app.aether.list.ui.size.ItemSizeResolver

class HistoryListAdapter(
	listener: MangaListListener,
	sizeResolver: ItemSizeResolver,
) : MangaListAdapter(listener, sizeResolver), FastScroller.SectionIndexer {

	override fun getSectionText(context: Context, position: Int): CharSequence? {
		return findHeader(position)?.getText(context)
	}
}
