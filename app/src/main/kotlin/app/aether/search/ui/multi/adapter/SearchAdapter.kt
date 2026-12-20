package app.aether.search.ui.multi.adapter

import android.content.Context
import androidx.recyclerview.widget.RecyclerView.RecycledViewPool
import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.ui.list.fastscroll.FastScroller
import app.aether.list.ui.MangaSelectionDecoration
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.MangaListListener
import app.aether.list.ui.adapter.buttonFooterAD
import app.aether.list.ui.adapter.emptyStateListAD
import app.aether.list.ui.adapter.errorStateListAD
import app.aether.list.ui.adapter.loadingFooterAD
import app.aether.list.ui.adapter.loadingStateAD
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.size.ItemSizeResolver
import app.aether.search.ui.multi.SearchResultsListModel

class SearchAdapter(
	listener: MangaListListener,
	itemClickListener: OnListItemClickListener<SearchResultsListModel>,
	sizeResolver: ItemSizeResolver,
	selectionDecoration: MangaSelectionDecoration,
) : BaseListAdapter<ListModel>(), FastScroller.SectionIndexer {

	init {
		val pool = RecycledViewPool()
		addDelegate(
			ListItemType.MANGA_NESTED_GROUP,
			searchResultsAD(
				sharedPool = pool,
				sizeResolver = sizeResolver,
				selectionDecoration = selectionDecoration,
				listener = listener,
				itemClickListener = itemClickListener,
			),
		)
		addDelegate(ListItemType.STATE_LOADING, loadingStateAD())
		addDelegate(ListItemType.FOOTER_LOADING, loadingFooterAD())
		addDelegate(ListItemType.STATE_EMPTY, emptyStateListAD(listener))
		addDelegate(ListItemType.STATE_ERROR, errorStateListAD(listener))
		addDelegate(ListItemType.FOOTER_BUTTON, buttonFooterAD(listener))
	}

	override fun getSectionText(context: Context, position: Int): CharSequence? {
		return (items.getOrNull(position) as? SearchResultsListModel)?.getTitle(context)
	}
}
