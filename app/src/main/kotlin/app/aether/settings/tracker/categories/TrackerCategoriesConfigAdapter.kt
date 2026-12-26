package app.aether.settings.tracker.categories

import app.aether.core.model.FavouriteCategory
import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.OnListItemClickListener

class TrackerCategoriesConfigAdapter(
	listener: OnListItemClickListener<FavouriteCategory>,
) : BaseListAdapter<FavouriteCategory>() {

	init {
		delegatesManager.addDelegate(trackerCategoryAD(listener))
	}
}
