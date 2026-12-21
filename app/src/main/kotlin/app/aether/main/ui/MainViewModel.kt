package app.aether.main.ui

import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.plus
import app.aether.core.exceptions.EmptyHistoryException
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.observeAsFlow
import app.aether.core.prefs.observeAsStateFlow
import app.aether.core.ui.BaseViewModel
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import app.aether.explore.data.MangaSourcesRepository
import app.aether.history.data.HistoryRepository
import app.aether.main.domain.ReadingResumeEnabledUseCase
import app.aether.account.data.AccountEntity
import app.aether.account.data.AccountRepository
import app.aether.parsers.model.Manga
import app.aether.tracker.domain.TrackingRepository
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.File
import javax.inject.Inject

@HiltViewModel
class MainViewModel @Inject constructor(
	private val historyRepository: HistoryRepository,
	trackingRepository: TrackingRepository,
	private val settings: AppSettings,
	readingResumeEnabledUseCase: ReadingResumeEnabledUseCase,
	private val sourcesRepository: MangaSourcesRepository,
	private val accountRepository: AccountRepository,
) : BaseViewModel() {

	/** The active local account, shown in the toolbar avatar panel. */
	val account = MutableStateFlow<AccountEntity?>(null)
	private var avatarFingerprint: String? = null

	init {
		reloadAccount()
	}

	fun reloadAccount() {
		launchJob {
			val latest = accountRepository.getAccount()
			val avatar = latest.avatarPath?.let { path ->
				File(path).takeIf { it.isFile }?.let { "${it.lastModified()}:${it.length()}" }
			}
			// The avatar is replaced at the same path, so AccountEntity equality alone
			// cannot invalidate StateFlow or rebind the toolbar image.
			if (account.value == latest && avatar != avatarFingerprint) account.value = null
			avatarFingerprint = avatar
			account.value = latest
		}
	}

	fun accountName(entity: AccountEntity): String = accountRepository.displayName(entity)

	val onOpenReader = MutableEventFlow<Manga>()
	val onFirstStart = MutableEventFlow<Unit>()

	val isResumeEnabled = readingResumeEnabledUseCase()
		.withErrorHandling()
		.stateIn(
			scope = viewModelScope + Dispatchers.Default,
			started = SharingStarted.WhileSubscribed(5000),
			initialValue = false,
		)

	val feedCounter = trackingRepository.observeUnreadUpdatesCount()
		.withErrorHandling()
		.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Lazily, 0)

	val isBottomNavPinned = settings.observeAsFlow(
		AppSettings.KEY_NAV_PINNED,
	) {
		isNavBarPinned
	}.flowOn(Dispatchers.Default)

	val isIncognitoModeEnabled = settings.observeAsStateFlow(
		scope = viewModelScope + Dispatchers.Default,
		key = AppSettings.KEY_INCOGNITO_MODE,
		valueProducer = { isIncognitoModeEnabled },
	)

	init {
		launchJob(Dispatchers.Default) {
			if (sourcesRepository.isSetupRequired()) {
				onFirstStart.call(Unit)
			}
		}
	}

	fun openLastReader() {
		launchLoadingJob(Dispatchers.Default) {
			val manga = historyRepository.getLastOrNull() ?: throw EmptyHistoryException()
			onOpenReader.call(manga)
		}
	}

	fun setIncognitoMode(isEnabled: Boolean) {
		settings.isIncognitoModeEnabled = isEnabled
	}
}
