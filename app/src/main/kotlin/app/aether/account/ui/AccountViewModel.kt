package app.aether.account.ui

import android.net.Uri
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import app.aether.R
import app.aether.account.data.AccountEntity
import app.aether.account.data.AccountRepository
import app.aether.core.ui.BaseViewModel
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import app.aether.core.util.ext.printStackTraceDebug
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
			} catch (e: CancellationException) {
				throw e
			} catch (e: Throwable) {
				// Never fail silently: the user must know the save did not go through.
				e.printStackTraceDebug()
				messageEvent.call(R.string.avatar_crop_failed)
			} finally {
				(temporaryCropFile ?: legacyTemporaryCrop)?.delete()
			}
			reload()
		}
	}

	/**
	 * Fallback save for croppers that hand over the JPEG bytes directly instead of a
	 * content URI; skips every file/provider step that can fail on some devices.
	 */
	fun setAvatarFromCrop(jpeg: ByteArray, temporaryCropFile: File? = null) {
		launchLoadingJob {
			try {
				repository.setAvatar(jpeg)
				accountState.value = null
			} catch (e: CancellationException) {
				throw e
			} catch (e: Throwable) {
				e.printStackTraceDebug()
				messageEvent.call(R.string.avatar_crop_failed)
			} finally {
				temporaryCropFile?.delete()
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
	fun createAccount(nickname: String, outgoingPassword: String? = null) {
		launchLoadingJob {
			repository.createAccount(nickname, outgoingPassword)
			messageEvent.call(R.string.account_switched)
			reload()
		}
	}
	fun needsOutgoingPassword(onResult: (Boolean) -> Unit) {
		launchJob {
			onResult(repository.needsOutgoingPassword())
		}
	}

	/** Switches to [id] after checking that account's password (and the current one when its vault is locked). */
	fun switchAccount(id: Long, password: String?, outgoingPassword: String? = null) {
		launchLoadingJob {
			if (!repository.verifyPasswordFor(id, password)) {
				messageEvent.call(R.string.account_password_wrong)
				return@launchLoadingJob
			}
			if (!repository.switchTo(id, outgoingPassword)) {
				messageEvent.call(R.string.account_password_wrong)
				return@launchLoadingJob
			}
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

	/** Reloads the account after a profile change. */
	fun refresh() = reload()
}
