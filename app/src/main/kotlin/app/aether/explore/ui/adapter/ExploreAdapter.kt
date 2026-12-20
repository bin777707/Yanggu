package app.aether.explore.ui.adapter

import app.aether.core.prefs.TachiyomiSourceFamily
import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.explore.ui.model.MangaSourceItem
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.emptyHintAD
import app.aether.list.ui.adapter.listHeaderAD
import app.aether.list.ui.adapter.loadingStateAD
import app.aether.list.ui.model.ListModel
import app.aether.parsers.model.Manga

class ExploreAdapter(
	listener: ExploreListEventListener,
	clickListener: OnListItemClickListener<MangaSourceItem>,
	mangaClickListener: OnListItemClickListener<Manga>,
	familySelectListener: (TachiyomiSourceFamily) -> Unit = {},
) : BaseListAdapter<ListModel>() {

	init {
		addDelegate(ListItemType.EXPLORE_BUTTONS, exploreButtonsAD(listener))
		addDelegate(
			ListItemType.EXPLORE_SUGGESTION,
			exploreRecommendationItemAD(mangaClickListener),
		)
		addDelegate(ListItemType.EXPLORE_SOURCE_FAMILY, sourceFamilyToggleAD(familySelectListener))
		addDelegate(ListItemType.HEADER, listHeaderAD(listener))
		addDelegate(ListItemType.EXPLORE_SOURCE_LIST, exploreSourceListItemAD(clickListener))
		addDelegate(ListItemType.EXPLORE_SOURCE_GRID, exploreSourceGridItemAD(clickListener))
		addDelegate(ListItemType.HINT_EMPTY, emptyHintAD(listener))
		addDelegate(ListItemType.STATE_LOADING, loadingStateAD())
	}
}
