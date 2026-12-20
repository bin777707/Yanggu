package app.aether.favourites.ui.categories.select.adapter

import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.favourites.ui.categories.select.model.MangaCategoryItem
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.emptyStateListAD
import app.aether.list.ui.adapter.loadingStateAD
import app.aether.list.ui.model.ListModel

class MangaCategoriesAdapter(
	clickListener: OnListItemClickListener<MangaCategoryItem>,
) : BaseListAdapter<ListModel>() {

	init {
		addDelegate(ListItemType.NAV_ITEM, mangaCategoryAD(clickListener))
		addDelegate(ListItemType.STATE_LOADING, loadingStateAD())
		addDelegate(ListItemType.STATE_EMPTY, emptyStateListAD(null))
	}
}
