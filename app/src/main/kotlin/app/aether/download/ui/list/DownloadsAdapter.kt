package app.aether.download.ui.list

import androidx.lifecycle.LifecycleOwner
import app.aether.core.ui.BaseListAdapter
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.adapter.emptyStateListAD
import app.aether.list.ui.adapter.listHeaderAD
import app.aether.list.ui.adapter.loadingStateAD
import app.aether.list.ui.model.ListModel

class DownloadsAdapter(
	lifecycleOwner: LifecycleOwner,
	listener: DownloadItemListener,
	onGroupClick: (String) -> Unit,
	selectionDecoration: DownloadsSelectionDecoration,
	onGroupRevealClick: (String) -> Unit,
) : BaseListAdapter<ListModel>() {

	init {
		addDelegate(ListItemType.DOWNLOAD_GROUP, downloadGroupAD(lifecycleOwner, listener, onGroupClick, selectionDecoration, onGroupRevealClick))
		addDelegate(ListItemType.DOWNLOAD, downloadItemAD(lifecycleOwner, listener))
		addDelegate(ListItemType.STATE_LOADING, loadingStateAD())
		addDelegate(ListItemType.STATE_EMPTY, emptyStateListAD(null))
		addDelegate(ListItemType.HEADER, listHeaderAD(null))
	}
}
