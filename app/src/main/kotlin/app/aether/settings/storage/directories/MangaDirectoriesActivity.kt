package app.aether.settings.storage.directories

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.core.view.updateLayoutParams
import androidx.core.view.updatePadding
import com.google.android.material.snackbar.Snackbar
import com.hannesdorfmann.adapterdelegates4.AsyncListDifferDelegationAdapter
import dagger.hilt.android.AndroidEntryPoint
import app.aether.R
import app.aether.core.exceptions.resolve.SnackbarErrorObserver
import app.aether.core.os.OpenDocumentTreeHelper
import app.aether.core.ui.BaseActivity
import app.aether.core.ui.dialog.buildAlertDialog
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.ui.list.decor.SpacingItemDecoration
import app.aether.core.util.ext.consumeAllSystemBarsInsets
import app.aether.core.util.ext.observe
import app.aether.core.util.ext.observeEvent
import app.aether.core.util.ext.tryLaunch
import app.aether.databinding.ActivityMangaDirectoriesBinding
import app.aether.settings.storage.RequestStorageManagerPermissionContract
import java.io.File

@AndroidEntryPoint
class MangaDirectoriesActivity : BaseActivity<ActivityMangaDirectoriesBinding>(),
	OnListItemClickListener<DirectoryConfigModel>, View.OnClickListener {

	private val viewModel: MangaDirectoriesViewModel by viewModels()
	private var pendingMigrationAction: PendingMigrationAction? = null

	private val pickFileTreeLauncher = OpenDocumentTreeHelper(
		activityResultCaller = this,
		flags = Intent.FLAG_GRANT_READ_URI_PERMISSION
			or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
			or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION,
	) {
		if (it != null) viewModel.onCustomDirectoryPicked(it)
	}
	private val migrateTargetLauncher = OpenDocumentTreeHelper(
		activityResultCaller = this,
		flags = Intent.FLAG_GRANT_READ_URI_PERMISSION
			or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
			or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION,
	) {
		if (it != null) viewModel.onMigrationTargetPicked(it)
	}
	private val permissionRequestLauncher = registerForActivityResult(
		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
			RequestStorageManagerPermissionContract()
		} else {
			ActivityResultContracts.RequestPermission()
		},
	) {
		if (it) {
			viewModel.updateList()
			if (!pickFileTreeLauncher.tryLaunch(null)) {
				showOperationNotSupported()
			}
		}
	}
	private val migrationPermissionLauncher = registerForActivityResult(
		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
			RequestStorageManagerPermissionContract()
		} else {
			ActivityResultContracts.RequestPermission()
		},
	) {
		val action = pendingMigrationAction
		pendingMigrationAction = null
		if (it) {
			when (action) {
				PendingMigrationAction.DEFAULT -> viewModel.migrateLocalManga(defaultMigrationDir())
				PendingMigrationAction.PICK -> launchMigrationTargetPicker()
				null -> Unit
			}
		} else {
			Snackbar.make(
				viewBinding.recyclerView, R.string.missing_storage_permission, Snackbar.LENGTH_SHORT,
			).show()
		}
	}

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		setContentView(ActivityMangaDirectoriesBinding.inflate(layoutInflater))
		setDisplayHomeAsUp(isEnabled = true, showUpAsClose = false)
		val adapter = AsyncListDifferDelegationAdapter(DirectoryConfigDiffCallback(), directoryConfigAD(this))
        val spacing = resources.getDimensionPixelOffset(R.dimen.list_spacing_large)
        viewBinding.recyclerView.adapter = adapter
        viewBinding.recyclerView.addItemDecoration(SpacingItemDecoration(spacing, withBottomPadding = false))
		viewBinding.fabAdd.setOnClickListener(this)
		viewModel.items.observe(this) { adapter.items = it }
		viewModel.isLoading.observe(this) { viewBinding.progressBar.isVisible = it }
		viewModel.onError.observeEvent(
			this,
			SnackbarErrorObserver(viewBinding.root, null, exceptionResolver) {
				if (it) viewModel.updateList()
			},
		)
		viewModel.onScanCompleted.observeEvent(this) { count ->
			Snackbar.make(
				viewBinding.recyclerView,
				getString(R.string.local_manga_scan_completed, count),
				Snackbar.LENGTH_SHORT,
			).show()
		}
		viewModel.onMigrationCompleted.observeEvent(this) { result ->
			val text = when {
				result.moved == 0 && result.failed == 0 -> getString(R.string.local_manga_migration_nothing)
				result.failed > 0 -> getString(
					R.string.local_manga_migration_completed_with_errors,
					result.moved,
					result.failed,
				)

				else -> getString(R.string.local_manga_migration_completed, result.moved)
			}
			Snackbar.make(viewBinding.recyclerView, text, Snackbar.LENGTH_LONG).show()
		}
	}

	override fun onCreateOptionsMenu(menu: Menu?): Boolean {
		menuInflater.inflate(R.menu.opt_manga_directories, menu)
		return super.onCreateOptionsMenu(menu)
	}

	override fun onOptionsItemSelected(item: MenuItem): Boolean {
		return when (item.itemId) {
			R.id.action_scan -> {
				viewModel.scanLocalManga()
				true
			}

			R.id.action_migrate -> {
				showMigrationDialog()
				true
			}

			else -> super.onOptionsItemSelected(item)
		}
	}

	override fun onItemClick(item: DirectoryConfigModel, view: View) {
		viewModel.onRemoveClick(item.path)
	}

	override fun onClick(v: View?) {
		if (!permissionRequestLauncher.tryLaunch(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
			showOperationNotSupported()
		}
	}

	override fun onApplyWindowInsets(v: View, insets: WindowInsetsCompat): WindowInsetsCompat {
		val barsInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars())
		viewBinding.fabAdd.updateLayoutParams<ViewGroup.MarginLayoutParams> {
			rightMargin = topMargin + barsInsets.right
			leftMargin = topMargin + barsInsets.left
			bottomMargin = topMargin + barsInsets.bottom
		}
		viewBinding.appbar.updatePadding(
			left = barsInsets.left,
			right = barsInsets.right,
			top = barsInsets.top,
		)
		viewBinding.recyclerView.updatePadding(
			left = barsInsets.left,
			right = barsInsets.right,
			bottom = barsInsets.bottom,
		)
		return insets.consumeAllSystemBarsInsets()
	}

	private fun showMigrationDialog() {
		val defaultDisplay = "${Environment.DIRECTORY_DOCUMENTS}/${getString(R.string.app_name)}"
		buildAlertDialog(this, isCentered = true) {
			setTitle(R.string.local_manga_migration)
			setMessage(getString(R.string.local_manga_migration_message, defaultDisplay))
			setIcon(R.drawable.ic_move_horizontal)
			setNegativeButton(android.R.string.cancel, null)
			setNeutralButton(R.string.local_manga_migration_pick) { _, _ -> startMigrationCustom() }
			setPositiveButton(getString(R.string.local_manga_migration_to_default, defaultDisplay)) { _, _ ->
				startMigrationDefault()
			}
		}.show()
	}

	private fun startMigrationDefault() {
		if (viewModel.hasStorageAccess()) {
			viewModel.migrateLocalManga(defaultMigrationDir())
		} else {
			requestMigrationStorageAccess(PendingMigrationAction.DEFAULT)
		}
	}

	private fun startMigrationCustom() {
		if (viewModel.hasStorageAccess()) {
			launchMigrationTargetPicker()
		} else {
			requestMigrationStorageAccess(PendingMigrationAction.PICK)
		}
	}

	private fun requestMigrationStorageAccess(action: PendingMigrationAction) {
		pendingMigrationAction = action
		if (!migrationPermissionLauncher.tryLaunch(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
			pendingMigrationAction = null
			showOperationNotSupported()
		}
	}

	private fun launchMigrationTargetPicker() {
		if (!migrateTargetLauncher.tryLaunch(null)) {
			showOperationNotSupported()
		}
	}

	private fun defaultMigrationDir(): File {
		@Suppress("DEPRECATION")
		val documents = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
		return File(documents, getString(R.string.app_name))
	}

	private fun showOperationNotSupported() {
		Snackbar.make(
			viewBinding.recyclerView, R.string.operation_not_supported, Snackbar.LENGTH_SHORT,
		).show()
	}

	private enum class PendingMigrationAction {
		DEFAULT, PICK,
	}
}
