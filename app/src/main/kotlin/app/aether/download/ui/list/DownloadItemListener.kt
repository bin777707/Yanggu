package app.aether.download.ui.list

import app.aether.core.ui.list.OnListItemClickListener

interface DownloadItemListener : OnListItemClickListener<DownloadItemModel> {

	fun onCancelClick(item: DownloadItemModel)

	fun onPauseClick(item: DownloadItemModel)

	fun onResumeClick(item: DownloadItemModel)

	fun onSkipClick(item: DownloadItemModel)

	fun onSkipAllClick(item: DownloadItemModel)

	fun onExpandClick(item: DownloadItemModel)

	fun onGroupPauseClick(group: DownloadGroupModel)

	fun onGroupResumeClick(group: DownloadGroupModel)

	fun onGroupCancelClick(group: DownloadGroupModel)
}
