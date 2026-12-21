package app.aether.favourites.ui.categories.adapter

import app.aether.core.ui.ReorderableListAdapter
import app.aether.favourites.ui.categories.FavouriteCategoriesListListener
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.ListStateHolderListener
import app.aether.list.ui.adapter.emptyStateListAD
import app.aether.list.ui.adapter.loadingStateAD
import app.aether.list.ui.model.ListModel

class CategoriesAdapter(
	onItemClickListener: FavouriteCategoriesListListener,
	listListener: ListStateHolderListener,
) : ReorderableListAdapter<ListModel>() {

	init {
		addDelegate(ListItemType.CATEGORY_LARGE, categoryAD(onItemClickListener))
		addDelegate(ListItemType.NAV_ITEM, allCategoriesAD(onItemClickListener))
		addDelegate(ListItemType.STATE_EMPTY, emptyStateListAD(listListener))
		addDelegate(ListItemType.STATE_LOADING, loadingStateAD())
	}
}
