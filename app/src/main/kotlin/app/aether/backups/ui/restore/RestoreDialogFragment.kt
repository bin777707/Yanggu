package app.aether.backups.ui.restore

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Toast
import androidx.core.view.isGone
import androidx.core.view.isVisible
import androidx.fragment.app.viewModels
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import javax.inject.Inject
import app.aether.account.data.AccountRepository
import app.aether.account.ui.requireAccountPassword
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.flow.combine
import app.aether.R
import app.aether.core.nav.router
import app.aether.core.ui.AlertDialogFragment
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.util.ext.getDisplayMessage
import app.aether.core.util.ext.observe
import app.aether.core.util.ext.observeEvent
import app.aether.core.util.ext.textAndVisible
import app.aether.databinding.DialogRestoreBinding
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Date

@AndroidEntryPoint
class RestoreDialogFragment : AlertDialogFragment<DialogRestoreBinding>(), OnListItemClickListener<BackupSectionModel>,
	View.OnClickListener {

	private val viewModel: RestoreViewModel by viewModels()

	@Inject
	lateinit var accountRepository: AccountRepository

	override fun onCreateViewBinding(
		inflater: LayoutInflater,
		container: ViewGroup?,
	) = DialogRestoreBinding.inflate(inflater, container, false)

	override fun onViewBindingCreated(binding: DialogRestoreBinding, savedInstanceState: Bundle?) {
		super.onViewBindingCreated(binding, savedInstanceState)
		val adapter = BackupSectionsAdapter(this)
		binding.recyclerView.adapter = adapter
		binding.buttonCancel.setOnClickListener(this)
		binding.buttonRestore.setOnClickListener(this)
		viewModel.availableEntries.observe(viewLifecycleOwner, adapter)
		viewModel.onError.observeEvent(viewLifecycleOwner, this::onError)
		combine(
			viewModel.isLoading,
			viewModel.availableEntries,
			viewModel.backupDate,
			::Triple,
		).observe(viewLifecycleOwner, this::onLoadingChanged)
	}

	override fun onBuildDialog(builder: MaterialAlertDialogBuilder): MaterialAlertDialogBuilder {
		return super.onBuildDialog(builder)
			.setTitle(R.string.restore_backup)
			.setCancelable(false)
	}

	override fun onClick(v: View) {
		when (v.id) {
			R.id.button_cancel -> dismiss()
			R.id.button_restore -> lifecycleScope.launch {
				// A backup that carries an encrypted account.bin must be unlocked with the
				// password it was encrypted with, not the current account's password.
				if (viewModel.hasProtectedVault()) {
					requireAccountPassword(
						verify = { viewModel.verifyBackupPassword(it) },
						onVerified = { startRestoreAndClose(v.context, it) },
					)
				} else if (accountRepository.hasPassword()) {
					// Restore is gated by the local account password when one is set.
					requireAccountPassword(
						verify = { accountRepository.verifyPassword(it) },
						onVerified = { startRestoreAndClose(v.context, it) },
					)
				} else {
					startRestoreAndClose(v.context, null)
				}
			}
		}
	}

	private fun startRestoreAndClose(context: android.content.Context, vaultPassword: String?) {
		if (startRestoreService(vaultPassword)) {
			Toast.makeText(context, R.string.backup_restored_background, Toast.LENGTH_SHORT).show()
			router.closeWelcomeSheet()
			dismiss()
		} else {
			Toast.makeText(context, R.string.operation_not_supported, Toast.LENGTH_SHORT).show()
		}
	}

	override fun onItemClick(item: BackupSectionModel, view: View) {
		viewModel.onItemClick(item)
	}

	private fun onLoadingChanged(value: Triple<Boolean, List<BackupSectionModel>, Date?>) {
		val (isLoading, entries, backupDate) = value
		val hasEntries = entries.isNotEmpty()
		with(requireViewBinding()) {
			progressBar.isVisible = isLoading
			recyclerView.isGone = isLoading
			textViewSubtitle.textAndVisible =
				when {
					!isLoading -> backupDate?.formatBackupDate()
					hasEntries -> getString(R.string.processing_)
					else -> getString(R.string.loading_)
				}
			buttonRestore.isEnabled = !isLoading && entries.any { it.isChecked }
		}
	}

	private fun startRestoreService(vaultPassword: String? = null): Boolean {
		return RestoreService.start(
			context ?: return false,
			viewModel.uri ?: return false,
			viewModel.getCheckedSections(),
			vaultPassword,
		)
	}

	private fun Date.formatBackupDate(): String {
		return getString(
			R.string.backup_date_,
			SimpleDateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(this),
		)
	}

	private fun onError(e: Throwable) {
		MaterialAlertDialogBuilder(context ?: return)
			.setNegativeButton(R.string.close, null)
			.setTitle(R.string.error)
			.setMessage(e.getDisplayMessage(resources))
			.show()
		dismiss()
	}
}
