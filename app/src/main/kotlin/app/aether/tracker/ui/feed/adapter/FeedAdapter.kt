package app.aether.tracker.ui.feed.adapter

import android.content.Context
import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.ui.list.fastscroll.FastScroller
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.MangaListListener
import app.aether.list.ui.adapter.emptyStateListAD
import app.aether.list.ui.adapter.errorFooterAD
import app.aether.list.ui.adapter.errorStateListAD
import app.aether.list.ui.adapter.listHeaderAD
import app.aether.list.ui.adapter.loadingFooterAD
import app.aether.list.ui.adapter.loadingStateAD
import app.aether.list.ui.adapter.quickFilterAD
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.size.ItemSizeResolver
import app.aether.tracker.ui.feed.model.FeedItem

class FeedAdapter(
	listener: MangaListListener,
	sizeResolver: ItemSizeResolver,
	feedClickListener: OnListItemClickListener<FeedItem>,
) : BaseListAdapter<ListModel>(), FastScroller.SectionIndexer {

	init {
		addDelegate(ListItemType.FEED, feedItemAD(feedClickListener))
		addDelegate(
			ListItemType.MANGA_NESTED_GROUP,
			updatedMangaAD(
				sizeResolver = sizeResolver,
				listener = listener,
				headerClickListener = listener,
			),
		)
		addDelegate(ListItemType.FOOTER_LOADING, loadingFooterAD())
		addDelegate(ListItemType.STATE_LOADING, loadingStateAD())
		addDelegate(ListItemType.FOOTER_ERROR, errorFooterAD(listener))
		addDelegate(ListItemType.STATE_ERROR, errorStateListAD(listener))
		addDelegate(ListItemType.HEADER, listHeaderAD(listener))
		addDelegate(ListItemType.STATE_EMPTY, emptyStateListAD(listener))
		addDelegate(ListItemType.QUICK_FILTER, quickFilterAD(listener))
	}

	override fun getSectionText(context: Context, position: Int): CharSequence? {
		return findHeader(position)?.getText(context)
	}
}
