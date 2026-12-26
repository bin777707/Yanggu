package app.aether.download.ui.list

import androidx.work.WorkInfo
import app.aether.list.ui.model.ListModel

/** A persisted sequential batch, split by source. Each book has equal weight. */
data class DownloadGroupModel(
	val id: String,
	val children: List<DownloadItemModel>,
	val isExpanded: Boolean,
	val isRevealed: Boolean = false,
) : ListModel {
	val completed: Int get() = children.count { it.workState == WorkInfo.State.SUCCEEDED }
	val canPauseAll: Boolean get() = children.any { it.canPause }
	val canResumeAll: Boolean get() = children.any { it.canResume }
	val canCancelAll: Boolean get() = children.any { !it.workState.isFinished }
	val failed: Int get() = children.count { it.workState == WorkInfo.State.FAILED || it.workState == WorkInfo.State.CANCELLED }
	val progress: Int get() = sequenceProgress(children.map {
		when (it.workState) {
			WorkInfo.State.SUCCEEDED -> 1f
			else -> it.percent.coerceIn(0f, 1f)
		}
	})

	override fun areItemsTheSame(other: ListModel) = other is DownloadGroupModel && other.id == id
}
