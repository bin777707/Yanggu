package app.aether.stats.ui

import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.take
import app.aether.R
import app.aether.account.data.AccountEntity
import app.aether.account.data.AccountRepository
import app.aether.account.data.AccountSession
import app.aether.core.model.FavouriteCategory
import app.aether.core.ui.BaseViewModel
import app.aether.core.ui.util.ReversibleAction
import app.aether.core.util.ext.MutableEventFlow
import app.aether.core.util.ext.call
import app.aether.favourites.domain.FavouritesRepository
import app.aether.stats.data.StatsRepository
import app.aether.stats.domain.StatsPeriod
import app.aether.stats.domain.StatsRecord
import javax.inject.Inject

@HiltViewModel
class StatsViewModel @Inject constructor(
	private val repository: StatsRepository,
	private val accountRepository: AccountRepository,
	private val accountSession: AccountSession,
	favouritesRepository: FavouritesRepository,
) : BaseViewModel() {

	val period = MutableStateFlow(StatsPeriod.WEEK)
	val onActionDone = MutableEventFlow<ReversibleAction>()
	val selectedCategories = MutableStateFlow<Set<Long>>(emptySet())
	val favoriteCategories = favouritesRepository.observeCategories()
		.take(1)

	/** Accounts shown in the account selector. */
	val accounts = MutableStateFlow<List<AccountEntity>>(emptyList())

	/** Selected account id, or null for the overview across all accounts. */
	val account = MutableStateFlow<Long?>(accountSession.activeId)

	// The default account is identified by its stable internal ID, not its editable nickname.
	// Other accounts need its password before switching the stats view to another profile.
	private var defaultAccountAccessGranted = isPrimaryAccount()

	val readingStats = MutableStateFlow<List<StatsRecord>>(emptyList())
	val dailyReading = MutableStateFlow<Map<Long, Long>>(emptyMap())

	init {
		launchJob {
			accounts.value = accountRepository.getAccounts()
		}
		launchJob(Dispatchers.Default) {
			combine(period, selectedCategories, account) { p, c, a -> Triple(p, c, a) }
				.collectLatest { (p, c, a) ->
					dailyReading.value = repository.getHeatmap(a)
					readingStats.value = withLoading {
						repository.getReadingStats(p, c, a)
					}
				}
		}
	}

	fun selectAccount(id: Long?) {
		if (canAccessAccount(id)) account.value = id
	}

	fun isPrimaryAccount(): Boolean = accountSession.activeId == AccountEntity.LOCAL_ACCOUNT_ID

	fun canAccessAccount(id: Long?): Boolean =
		isPrimaryAccount() || defaultAccountAccessGranted || id == accountSession.activeId

	/** Verifies the stable default account, independent of its display name, then unlocks stats. */
	suspend fun unlockDefaultAccountAccess(password: String): Boolean {
		val defaultAccount = accountRepository.getAccountById(AccountEntity.LOCAL_ACCOUNT_ID) ?: return false
		val valid = accountRepository.verifyPasswordFor(defaultAccount.id, password)
		if (valid) defaultAccountAccessGranted = true
		return valid
	}

	fun accountName(id: Long?): String? {
		if (id == null) return null
		val entity = accounts.value.firstOrNull { it.id == id } ?: return null
		return accountRepository.displayName(entity)
	}

	fun setCategoryChecked(category: FavouriteCategory, checked: Boolean) {
		val snapshot = selectedCategories.value.toMutableSet()
		if (checked) {
			snapshot.add(category.id)
		} else {
			snapshot.remove(category.id)
		}
		selectedCategories.value = snapshot
	}

	/** Clears the selected account's statistics, or all of them in the overview. */
	fun clearStats() {
		val target = account.value
		launchLoadingJob(Dispatchers.Default) {
			repository.clearStats(target)
			readingStats.value = emptyList()
			onActionDone.call(ReversibleAction(R.string.stats_cleared, null))
		}
	}
}
