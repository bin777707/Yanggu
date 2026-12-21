package app.aether.download.ui.list

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.View
import androidx.appcompat.R as appcompatR
import androidx.recyclerview.widget.SimpleItemAnimator
import androidx.work.WorkInfo
import app.aether.core.util.ext.getThemeColor
import androidx.core.view.isVisible
import androidx.lifecycle.LifecycleOwner
import com.hannesdorfmann.adapterdelegates4.dsl.adapterDelegateViewBinding
import app.aether.R
import app.aether.core.model.getTitle
import app.aether.core.ui.BaseListAdapter
import app.aether.core.util.ext.setContentDescriptionAndTooltip
import app.aether.databinding.ItemDownloadGroupBinding
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.model.ListModel

fun downloadGroupAD(
	lifecycleOwner: LifecycleOwner,
	listener: DownloadItemListener,
	onGroupClick: (String) -> Unit,
	selectionDecoration: DownloadsSelectionDecoration,
	onRevealClick: (String) -> Unit,
) = adapterDelegateViewBinding<DownloadGroupModel, ListModel, ItemDownloadGroupBinding>(
	{ inflater, parent -> ItemDownloadGroupBinding.inflate(inflater, parent, false) },
) {
	val childrenAdapter = BaseListAdapter<ListModel>()
		.addDelegate(ListItemType.DOWNLOAD, downloadItemAD(lifecycleOwner, listener))
	binding.recyclerViewTasks.adapter = childrenAdapter
	binding.recyclerViewTasks.addItemDecoration(selectionDecoration)
	binding.recyclerViewTasks.isNestedScrollingEnabled = false
	(binding.recyclerViewTasks.itemAnimator as? SimpleItemAnimator)?.supportsChangeAnimations = false
	val density = context.resources.displayMetrics.density
	binding.textViewBadge.background = GradientDrawable().apply {
		cornerRadius = 6f * density
		setColor(context.getThemeColor(appcompatR.attr.colorPrimary, Color.BLACK))
	}
	binding.textViewBadge.setTextColor(context.getThemeColor(com.google.android.material.R.attr.colorOnPrimary, Color.WHITE))
	binding.groupHeader.setOnClickListener {
		if (item.isRevealed) onRevealClick(item.id) else onGroupClick(item.id)
	}
	binding.buttonExpand.setOnClickListener { onGroupClick(item.id) }
	binding.buttonPauseGroup.setOnClickListener { listener.onGroupPauseClick(item) }
	binding.buttonCancelGroup.setOnClickListener { listener.onGroupCancelClick(item) }
	bind {
		// Keep the group identity on the holder itself: ItemTouchHelper may report NO_POSITION
		// after its swipe animation, and a transient WeakHashMap can lose the target on rebinding.
		binding.root.tag = item.id
		val source = item.children.firstOrNull()?.manga?.source?.getTitle(context).orEmpty()
		binding.textViewTitle.text = context.getString(R.string.download_sequence_title, source)
		binding.textViewStatus.text = context.getString(
			R.string.download_sequence_status, item.completed, item.children.size, item.failed,
		)
		binding.progressBar.isIndeterminate = false
		binding.progressBar.max = 1000
		binding.progressBar.setProgressCompat(item.progress, false)
		binding.textViewPercent.text = context.getString(R.string.percent_string_pattern, (item.progress / 10f).toString())
		val isComplete = item.children.isNotEmpty() && item.children.all { it.workState == WorkInfo.State.SUCCEEDED }
		val isInProgress = item.children.any { it.workState == WorkInfo.State.RUNNING && !it.isPaused }
		binding.textViewBadge.setText(if (isComplete) R.string.download_complete_badge else R.string.download_in_progress)
		binding.textViewBadge.isVisible = isComplete || isInProgress
		binding.buttonExpand.isChecked = item.isExpanded
		binding.buttonExpand.setContentDescriptionAndTooltip(if (item.isExpanded) R.string.collapse else R.string.expand)
		binding.recyclerViewTasks.isVisible = item.isExpanded
		binding.actionsGroup.isVisible = item.isRevealed && !item.isExpanded
		binding.buttonPauseGroup.isVisible = item.canPauseAll
		binding.buttonCancelGroup.isVisible = item.canCancelAll
		binding.cardGroup.translationX = if (item.isRevealed && !item.isExpanded) -
			(144f * context.resources.displayMetrics.density) else 0f
		binding.stackBack.isVisible = !item.isExpanded && item.children.size > 1
		binding.stackBackSecond.isVisible = !item.isExpanded && item.children.size > 2
		childrenAdapter.items = if (item.isExpanded) item.children else emptyList()
	}
}
