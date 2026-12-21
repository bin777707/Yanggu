package app.aether.download.ui.list

import androidx.recyclerview.widget.SimpleItemAnimator
import androidx.recyclerview.widget.ItemTouchHelper
import androidx.recyclerview.widget.RecyclerView
import android.os.Bundle
import android.view.Menu
import android.view.MenuInflater
import android.view.MenuItem
import android.view.View
import androidx.activity.viewModels
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import androidx.appcompat.view.ActionMode
import androidx.core.graphics.Insets
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import coil3.ImageLoader
import dagger.hilt.android.AndroidEntryPoint
import app.aether.R
import app.aether.core.nav.router
import com.google.android.material.snackbar.Snackbar
import app.aether.core.prefs.AppSettings
import app.aether.core.ui.dialog.buildAlertDialog
import app.aether.core.ui.BaseActivity
import app.aether.core.ui.list.ListSelectionController
import app.aether.core.ui.list.RecyclerScrollKeeper
import app.aether.core.ui.util.MenuInvalidator
import app.aether.core.ui.util.ReversibleActionObserver
import app.aether.core.util.ext.observe
import app.aether.core.util.ext.observeEvent
import app.aether.databinding.ActivityDownloadsBinding
import app.aether.download.ui.worker.DownloadWorker
import app.aether.download.domain.DownloadSelfCheck
import app.aether.download.ui.dialog.DownloadDialogFragment
import app.aether.list.ui.adapter.TypedListSpacingDecoration
import java.util.UUID
import javax.inject.Inject

@AndroidEntryPoint
class DownloadsActivity : BaseActivity<ActivityDownloadsBinding>(),
	DownloadItemListener,
	ListSelectionController.Callback {

	@Inject
	lateinit var coil: ImageLoader

	@Inject
	lateinit var scheduler: DownloadWorker.Scheduler

	@Inject
	lateinit var settings: AppSettings

	private var pendingFailedWorkIds: List<UUID> = emptyList()

	private val viewModel by viewModels<DownloadsViewModel>()
	private lateinit var selectionController: ListSelectionController

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		setContentView(ActivityDownloadsBinding.inflate(layoutInflater))
		setDisplayHomeAsUp(isEnabled = true, showUpAsClose = false)
		val selectionDecoration = DownloadsSelectionDecoration(this)
		val downloadsAdapter = DownloadsAdapter(this, this, viewModel::expandCollapseGroup, selectionDecoration, viewModel::revealGroup)
		val decoration = TypedListSpacingDecoration(this, false)
		selectionController = ListSelectionController(
			appCompatDelegate = delegate,
			decoration = selectionDecoration,
			registryOwner = this,
			callback = this,
		)
		(viewBinding.recyclerView.itemAnimator as? SimpleItemAnimator)?.supportsChangeAnimations = false
		with(viewBinding.recyclerView) {
			setHasFixedSize(false)
			addItemDecoration(decoration)
			adapter = downloadsAdapter
			selectionController.attachToRecyclerView(this)
			RecyclerScrollKeeper(this).attach()
			ItemTouchHelper(object : ItemTouchHelper.SimpleCallback(0, ItemTouchHelper.LEFT) {
				override fun onMove(rv: RecyclerView, vh: RecyclerView.ViewHolder, target: RecyclerView.ViewHolder) = false
				override fun getMovementFlags(rv: RecyclerView, vh: RecyclerView.ViewHolder): Int {
					val position = vh.bindingAdapterPosition
					val group = (rv.adapter as? DownloadsAdapter)?.items?.getOrNull(position) as? DownloadGroupModel
					if (group != null && !group.isExpanded) {
						return makeMovementFlags(0, ItemTouchHelper.LEFT)
					}
					return makeMovementFlags(0, 0)
				}
				override fun onSwiped(vh: RecyclerView.ViewHolder, direction: Int) {
					// ItemTouchHelper can invalidate the adapter position before this callback.
					val id = vh.itemView.tag as? String
						?: ((viewBinding.recyclerView.adapter as? DownloadsAdapter)?.items
							?.getOrNull(vh.bindingAdapterPosition) as? DownloadGroupModel)?.id
					if (id != null) viewModel.revealGroup(id)
					else if (vh.bindingAdapterPosition != RecyclerView.NO_POSITION) {
						viewBinding.recyclerView.adapter?.notifyItemChanged(vh.bindingAdapterPosition)
					}
				}
			}).attachToRecyclerView(this)
		}
		addMenuProvider(DownloadsMenuProvider(this, viewModel))
		viewModel.items.observe(this, downloadsAdapter)
		viewModel.onActionDone.observeEvent(this, ReversibleActionObserver(viewBinding.recyclerView))
		val menuInvalidator = MenuInvalidator(this)
		viewModel.hasActiveWorks.observe(this, menuInvalidator)
		viewModel.hasPausedWorks.observe(this, menuInvalidator)
		viewModel.hasCancellableWorks.observe(this, menuInvalidator)
		viewModel.onSelfCheckDone.observeEvent(this) { onSelfCheckDone(it) }
		viewModel.isSelfCheckRunning.observe(this) { isRunning ->
			if (isRunning) {
				Snackbar.make(
					viewBinding.recyclerView,
					R.string.download_self_check_running,
					Snackbar.LENGTH_SHORT,
				).show()
			}
		}
	}

	private fun onSelfCheckDone(failures: List<DownloadSelfCheck.Failure>) {
		if (failures.isEmpty()) {
			Snackbar.make(viewBinding.recyclerView, R.string.download_self_check_ok, Snackbar.LENGTH_LONG).show()
			return
		}
		if (settings.isAutoRedownloadFailedEnabled) {
			// Automatic mode: create the new downloads directly, no confirmation dialog.
			viewModel.redownloadFailed(failures)
			return
		}
		val message = failures.joinToString("\n") { failure ->
			val reason = when (failure.reason) {
				DownloadSelfCheck.Reason.NOTHING_ON_DISK -> getString(R.string.download_self_check_item_nothing)
				DownloadSelfCheck.Reason.INCOMPLETE -> getString(
					R.string.download_self_check_item_incomplete,
					failure.missingChapters,
				)

				DownloadSelfCheck.Reason.FAILED -> getString(R.string.download_self_check_item_failed)
			}
			"\u2022 ${failure.manga.title} \u2014 $reason"
		}
		buildAlertDialog(this, isCentered = true) {
			setTitle(R.string.download_self_check)
			setMessage(message)
			setNegativeButton(R.string.close, null)
			setPositiveButton(R.string.download_self_check_redownload) { _, _ -> redownload(failures) }
		}.show()
	}

	private fun redownload(failures: List<DownloadSelfCheck.Failure>) {
		pendingFailedWorkIds = failures.map { it.workId }
		// No snackbar host: the router would otherwise register its own result listener
		// for the same key and replace the one below.
		router.showDownloadDialog(failures.map { it.manga }, null)
		val ids = pendingFailedWorkIds
		supportFragmentManager.setFragmentResultListener(DownloadDialogFragment.RESULT_KEY, this) { _, _ ->
			supportFragmentManager.clearFragmentResultListener(DownloadDialogFragment.RESULT_KEY)
			viewModel.removeWorks(ids)
		}
	}

	override fun onApplyWindowInsets(v: View, insets: WindowInsetsCompat): WindowInsetsCompat {
		val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
		viewBinding.recyclerView.updatePadding(
			left = bars.left,
			right = bars.right,
			bottom = bars.bottom,
		)
		viewBinding.appbar.updatePadding(
			left = bars.left,
			right = bars.right,
			top = bars.top,
		)
		return WindowInsetsCompat.Builder(insets)
			.setInsets(WindowInsetsCompat.Type.systemBars(), Insets.NONE)
			.build()
	}

	override fun onItemClick(item: DownloadItemModel, view: View) {
		if (selectionController.onItemClick(item.id.mostSignificantBits)) {
			return
		}
		router.openDetails(item.manga ?: return)
	}

	override fun onItemLongClick(item: DownloadItemModel, view: View): Boolean {
		return selectionController.onItemLongClick(view, item.id.mostSignificantBits)
	}

	override fun onItemContextClick(item: DownloadItemModel, view: View): Boolean {
		return selectionController.onItemContextClick(view, item.id.mostSignificantBits)
	}

	override fun onExpandClick(item: DownloadItemModel) {
		if (!selectionController.onItemClick(item.id.mostSignificantBits)) {
			viewModel.expandCollapse(item)
		}
	}

	override fun onGroupPauseClick(group: DownloadGroupModel) {
		group.children.filter { it.canPause }.forEach { scheduler.pause(it.id) }
		viewModel.revealGroup(group.id)
	}

	override fun onGroupCancelClick(group: DownloadGroupModel) {
		lifecycleScope.launch {
			scheduler.cancel(group.children.filter { !it.workState.isFinished }.map { it.id })
		}
		viewModel.revealGroup(group.id)
	}

	override fun onCancelClick(item: DownloadItemModel) {
		viewModel.cancel(item.id)
	}

	override fun onPauseClick(item: DownloadItemModel) {
		scheduler.pause(item.id)
	}

	override fun onResumeClick(item: DownloadItemModel) {
		scheduler.resume(item.id)
	}

	override fun onSkipClick(item: DownloadItemModel) {
		scheduler.skip(item.id)
	}

	override fun onSkipAllClick(item: DownloadItemModel) {
		scheduler.skipAll(item.id)
	}

	override fun onSelectionChanged(controller: ListSelectionController, count: Int) {
		viewBinding.recyclerView.invalidateItemDecorations()
		for (index in 0 until viewBinding.recyclerView.childCount) {
			viewBinding.recyclerView.getChildAt(index)
				.findViewById<androidx.recyclerview.widget.RecyclerView>(R.id.recyclerView_tasks)
				?.invalidateItemDecorations()
		}
	}

	override fun onCreateActionMode(
		controller: ListSelectionController,
		menuInflater: MenuInflater,
		menu: Menu
	): Boolean {
		menuInflater.inflate(R.menu.mode_downloads, menu)
		return true
	}

	override fun onActionItemClicked(controller: ListSelectionController, mode: ActionMode?, item: MenuItem): Boolean {
		return when (item.itemId) {
			R.id.action_resume -> {
				viewModel.resume(controller.snapshot())
				mode?.finish()
				true
			}

			R.id.action_pause -> {
				viewModel.pause(controller.snapshot())
				mode?.finish()
				true
			}

			R.id.action_cancel -> {
				viewModel.cancel(controller.snapshot())
				mode?.finish()
				true
			}

			R.id.action_remove -> {
				viewModel.remove(controller.snapshot())
				mode?.finish()
				true
			}

			R.id.action_select_all -> {
				controller.addAll(viewModel.allIds())
				true
			}

			else -> false
		}
	}

	override fun onPrepareActionMode(controller: ListSelectionController, mode: ActionMode?, menu: Menu): Boolean {
		val snapshot = viewModel.snapshot(controller.peekCheckedIds())
		var canPause = true
		var canResume = true
		var canCancel = true
		var canRemove = true
		for (item in snapshot) {
			canPause = canPause and item.canPause
			canResume = canResume and item.canResume
			canCancel = canCancel and !item.workState.isFinished
			canRemove = canRemove and item.workState.isFinished
		}
		menu.findItem(R.id.action_pause)?.isVisible = canPause
		menu.findItem(R.id.action_resume)?.isVisible = canResume
		menu.findItem(R.id.action_cancel)?.isVisible = canCancel
		menu.findItem(R.id.action_remove)?.isVisible = canRemove
		return super.onPrepareActionMode(controller, mode, menu)
	}
}
