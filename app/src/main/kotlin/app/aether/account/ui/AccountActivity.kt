package app.aether.account.ui

import android.content.ClipData
import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.annotation.StringRes
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isGone
import androidx.core.view.updatePadding
import com.google.android.material.snackbar.Snackbar
import com.google.android.material.textfield.TextInputEditText
import dagger.hilt.android.AndroidEntryPoint
import app.aether.R
import app.aether.account.data.AccountEntity
import app.aether.core.ui.BaseActivity
import app.aether.core.ui.dialog.buildAlertDialog
import app.aether.core.util.ext.consumeAllSystemBarsInsets
import app.aether.core.util.ext.observe
import app.aether.core.util.ext.observeEvent
import app.aether.core.util.ext.showOrHide
import app.aether.core.util.ext.systemBarsInsets
import app.aether.databinding.ActivityAccountBinding
import java.io.File

@AndroidEntryPoint
class AccountActivity : BaseActivity<ActivityAccountBinding>(), View.OnClickListener {

	private val viewModel: AccountViewModel by viewModels()
	private var boundAccountId: Long? = null
	private var pendingSwitcher = false

	companion object {

		const val EXTRA_SHOW_SWITCHER = "show_switcher"
	}

	private val cropAvatar = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
		if (result.resultCode != RESULT_OK) return@registerForActivityResult
		val data = result.data ?: return@registerForActivityResult
		val cacheRoot = runCatching { cacheDir.canonicalFile }.getOrNull()
		val temporaryCrop = data.getStringExtra(AvatarCropActivity.EXTRA_TEMPORARY_FILE)
			?.let { path -> runCatching { File(path).canonicalFile }.getOrNull() }
			?.takeIf { file ->
				file.parentFile == cacheRoot && file.name.startsWith("avatar_crop_") && file.extension == "jpg"
			}
		// Fallback handoff from the cropper: the JPEG itself, no file/provider involved.
		val cropJpeg = data.getByteArrayExtra(AvatarCropActivity.EXTRA_CROP_JPEG)
		if (cropJpeg != null) {
			viewModel.setAvatarFromCrop(cropJpeg, temporaryCrop)
			return@registerForActivityResult
		}
		val uri = data.data ?: return@registerForActivityResult
		viewModel.setAvatar(uri, temporaryCrop)
	}

	private val pickAvatar = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
		if (uri != null) {
			val cropIntent = Intent(this, AvatarCropActivity::class.java)
				.setDataAndType(uri, "image/*")
				.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
				.also { it.clipData = ClipData.newRawUri("avatar-source", uri) }
			cropAvatar.launch(cropIntent)
		}
	}

	override fun onCreate(savedInstanceState: Bundle?) {
		super.onCreate(savedInstanceState)
		setContentView(ActivityAccountBinding.inflate(layoutInflater))
		setDisplayHomeAsUp(isEnabled = true, showUpAsClose = false)

		viewBinding.buttonAvatarChange.setOnClickListener(this)
		viewBinding.buttonAvatarRemove.setOnClickListener(this)
		viewBinding.buttonSave.setOnClickListener(this)
		viewBinding.buttonPasswordRemove.setOnClickListener(this)
		// Rows are the touch targets; the text views inside them mirror the same click.
		viewBinding.rowPassword.setOnClickListener(this)
		viewBinding.buttonPassword.setOnClickListener(this)
		viewBinding.rowSwitch.setOnClickListener(this)
		viewBinding.buttonSwitch.setOnClickListener(this)
		viewBinding.rowDeleteAccount.setOnClickListener(this)
		viewBinding.buttonDeleteAccount.setOnClickListener(this)

		viewModel.isLoading.observe(this) {
			viewBinding.progressBar.showOrHide(it)
		}
		viewModel.account.observe(this) { account ->
			if (account != null) renderAccount(account)
		}
		pendingSwitcher = intent.getBooleanExtra(EXTRA_SHOW_SWITCHER, false)
		viewModel.accounts.observe(this) {
			if (pendingSwitcher && it.isNotEmpty()) {
				pendingSwitcher = false
				showAccountSwitcher()
			}
		}
		viewModel.messageEvent.observeEvent(this) { res ->
			Snackbar.make(viewBinding.root, res, Snackbar.LENGTH_SHORT).show()
		}
	}

	override fun onApplyWindowInsets(v: View, insets: WindowInsetsCompat): WindowInsetsCompat {
		val barsInsets = insets.systemBarsInsets
		viewBinding.appbar.updatePadding(
			left = barsInsets.left,
			right = barsInsets.right,
			top = barsInsets.top,
		)
		val padHorizontal = resources.getDimensionPixelSize(R.dimen.account_page_padding_horizontal)
		val padBottom = resources.getDimensionPixelSize(R.dimen.account_page_padding_bottom)
		viewBinding.layoutContent.updatePadding(
			left = barsInsets.left + padHorizontal,
			right = barsInsets.right + padHorizontal,
			bottom = barsInsets.bottom + padBottom,
		)
		return insets.consumeAllSystemBarsInsets()
	}

	override fun onClick(v: View) {
		when (v.id) {
			R.id.button_avatar_change -> pickAvatar.launch("image/*")
			R.id.button_avatar_remove -> viewModel.removeAvatar()
			R.id.button_save -> viewModel.saveProfile(
				nickname = viewBinding.editTextNickname.text?.toString().orEmpty(),
				socialLinks = viewBinding.editTextSocial.text?.toString().orEmpty(),
			)

			R.id.button_password, R.id.row_password -> changePassword()
			R.id.button_password_remove -> askPassword(R.string.account_password_current) { current ->
				viewModel.changePassword(current, null)
			}

			R.id.button_switch, R.id.row_switch -> showAccountSwitcher()
			R.id.button_delete_account, R.id.row_delete_account -> confirmDeleteAccount()
		}
	}

	private fun renderAccount(account: AccountEntity) {
		if (boundAccountId != account.id) {
			boundAccountId = account.id
			viewBinding.editTextNickname.setText(account.nickname)
			viewBinding.editTextSocial.setText(account.socialLinks)
		}
		AccountAvatar.bind(viewBinding.imageViewAvatar, account.avatarPath)
		viewBinding.buttonAvatarRemove.isGone = account.avatarPath == null
		val hasPassword = account.passwordHash != null
		viewBinding.textViewPasswordStatus.setText(
			if (hasPassword) R.string.account_password_set_status else R.string.account_password_not_set,
		)
		viewBinding.buttonPassword.setText(
			if (hasPassword) R.string.account_password_change else R.string.account_password_set,
		)
		viewBinding.buttonPasswordRemove.isGone = !hasPassword
	}

	private fun changePassword() {
		val account = viewModel.account.value
		if (account?.passwordHash != null) {
			askPassword(R.string.account_password_current) { current ->
				askNewPassword { newPassword -> viewModel.changePassword(current, newPassword) }
			}
		} else {
			askNewPassword { newPassword -> viewModel.changePassword(null, newPassword) }
		}
	}

	private fun askNewPassword(onResult: (String) -> Unit) {
		askPassword(R.string.account_password_new) { value ->
			if (value.isNotEmpty()) onResult(value)
		}
	}

	private fun askPassword(@StringRes title: Int, onResult: (String) -> Unit) {
		val view = layoutInflater.inflate(R.layout.dialog_password_input, null)
		val editText = view.findViewById<TextInputEditText>(R.id.editText_password)
		buildAlertDialog(this) {
			setTitle(title)
			setView(view)
			setNegativeButton(android.R.string.cancel, null)
			setPositiveButton(android.R.string.ok) { _, _ ->
				onResult(editText.text?.toString().orEmpty())
			}
		}.show()
	}

	private fun showAccountSwitcher() {
		val accounts = viewModel.accounts.value
		val names = accounts.map { viewModel.displayName(it) }.toTypedArray<CharSequence>() +
			getString(R.string.account_add)
		buildAlertDialog(this) {
			setTitle(R.string.account_switch)
			setItems(names) { _, which ->
				if (which == accounts.size) {
					askNickname { nickname ->
						viewModel.needsOutgoingPassword { needsOutgoing ->
							if (needsOutgoing) {
								askPassword(R.string.account_password_current) { outgoing ->
									viewModel.createAccount(nickname, outgoing)
								}
							} else {
								viewModel.createAccount(nickname)
							}
						}
					}
				} else {
					val target = accounts[which]
					if (target.id != viewModel.account.value?.id) {
						viewModel.needsOutgoingPassword { needsOutgoing ->
							when {
								target.passwordHash != null && needsOutgoing -> {
									askPassword(R.string.account_password_restore_title) { incoming ->
										askPassword(R.string.account_password_current) { outgoing ->
											viewModel.switchAccount(target.id, incoming, outgoing)
										}
									}
								}
								target.passwordHash != null -> {
									askPassword(R.string.account_password_current) { incoming ->
										viewModel.switchAccount(target.id, incoming, null)
									}
								}
								needsOutgoing -> {
									askPassword(R.string.account_password_current) { outgoing ->
										viewModel.switchAccount(target.id, null, outgoing)
									}
								}
								else -> viewModel.switchAccount(target.id, null)
							}
						}
					}
				}
			}
			setNegativeButton(android.R.string.cancel, null)
		}.show()
	}

	private fun askNickname(onResult: (String) -> Unit) {
		val editText = TextInputEditText(this).apply {
			hint = getString(R.string.account_nickname)
		}
		buildAlertDialog(this) {
			setTitle(R.string.account_new_title)
			setView(editText)
			setNegativeButton(android.R.string.cancel, null)
			setPositiveButton(android.R.string.ok) { _, _ ->
				onResult(editText.text?.toString().orEmpty().trim())
			}
		}.show()
	}

	private fun confirmDeleteAccount() {
		val account = viewModel.account.value ?: return
		buildAlertDialog(this) {
			setTitle(R.string.account_delete)
			setMessage(R.string.account_delete_confirm)
			setNegativeButton(android.R.string.cancel, null)
			setPositiveButton(R.string.delete) { _, _ ->
				if (account.passwordHash != null) {
					askPassword(R.string.account_password_current) { viewModel.deleteActiveAccount(it) }
				} else {
					viewModel.deleteActiveAccount(null)
				}
			}
		}.show()
	}

}
