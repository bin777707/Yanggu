package app.aether.account.ui

import android.net.Uri
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import app.aether.R
import app.aether.account.data.AccountEntity
import app.aether.account.data.AccountRepository
import app.aether.core.ui.BaseViewModel
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import java.io.File
import javax.inject.Inject

@HiltViewModel
class AccountViewModel @Inject constructor(
	private val repository: AccountRepository,
) : BaseViewModel() {

	private val accountState = MutableStateFlow<AccountEntity?>(null)
	val account: StateFlow<AccountEntity?> = accountState.asStateFlow()

	private val accountsState = MutableStateFlow<List<AccountEntity>>(emptyList())
	val accounts: StateFlow<List<AccountEntity>> = accountsState.asStateFlow()

	/** String resource id of the message to show. */
	val messageEvent = MutableEventFlow<Int>()

	init {
		reload()
	}

	fun displayName(account: AccountEntity): String = repository.displayName(account)

	fun reload() {
		launchJob {
			accountsState.value = repository.getAccounts()
			accountState.value = repository.getAccount()
		}
	}

	fun saveProfile(nickname: String, socialLinks: String) {
		launchLoadingJob {
			repository.setNickname(nickname)
			repository.setSocialLinks(socialLinks.lines())
			messageEvent.call(R.string.account_saved)
			reload()
		}
	}

	fun setAvatar(uri: Uri, temporaryCropFile: File? = null) {
		launchLoadingJob {
			// Also clean up file:// crop results produced by older app versions.
			val legacyTemporaryCrop = uri.path?.let(::File)?.takeIf {
				uri.scheme == "file" && it.name.startsWith("avatar_crop_")
			}
			try {
				repository.setAvatar(uri)
				// Avatar files are replaced in place; the persisted path is unchanged, so
				// force a fresh bind after copying the new image bytes.
				accountState.value = null
			} finally {
				(temporaryCropFile ?: legacyTemporaryCrop)?.delete()
			}
			reload()
		}
	}

	fun removeAvatar() {
		launchLoadingJob {
			repository.clearAvatar()
			reload()
		}
	}

	fun changePassword(currentPassword: String?, newPassword: String?) {
		launchLoadingJob {
			val ok = repository.changePassword(currentPassword, newPassword)
			messageEvent.call(if (ok) R.string.account_password_updated else R.string.account_password_wrong)
			reload()
		}
	}

	/** Creates a new account and makes it active. */
	fun createAccount(nickname: String) {
		launchLoadingJob {
			repository.createAccount(nickname)
			messageEvent.call(R.string.account_switched)
			reload()
		}
	}

	/** Switches to [id] after checking that account's password. */
	fun switchAccount(id: Long, password: String?) {
		launchLoadingJob {
			if (!repository.verifyPasswordFor(id, password)) {
				messageEvent.call(R.string.account_password_wrong)
				return@launchLoadingJob
			}
			repository.switchTo(id)
			messageEvent.call(R.string.account_switched)
			reload()
		}
	}

	/** Deletes the active account after checking its password. */
	fun deleteActiveAccount(password: String?) {
		launchLoadingJob {
			val active = repository.getAccount()
			if (!repository.verifyPasswordFor(active.id, password)) {
				messageEvent.call(R.string.account_password_wrong)
				return@launchLoadingJob
			}
			if (repository.deleteAccount(active.id)) {
				messageEvent.call(R.string.account_deleted)
			} else {
				messageEvent.call(R.string.account_last_one)
			}
			reload()
		}
	}
}
