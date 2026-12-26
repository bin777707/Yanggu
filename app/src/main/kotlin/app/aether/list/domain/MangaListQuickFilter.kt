package app.aether.list.domain

import androidx.collection.ArraySet
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import app.aether.account.data.AccountSession
import app.aether.core.model.toChipModel
import app.aether.core.prefs.AppSettings
import app.aether.list.ui.model.QuickFilter
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

abstract class MangaListQuickFilter(
	private val settings: AppSettings,
	private val accountSession: AccountSession,
) : QuickFilterListener {

	private val appliedByAccount = MutableStateFlow<Map<Long, Set<ListFilterOption>>>(emptyMap())
	private val availableFilterOptions = mutableMapOf<Long, List<ListFilterOption>>()
	private val availableFilterMutex = Mutex()

	val appliedOptions = accountSession.activeIdFlow.flatMapLatest { accountId ->
		appliedByAccount.map { it[accountId].orEmpty() }
	}

	private fun updateOptions(transform: (Set<ListFilterOption>) -> Set<ListFilterOption>) {
		val accountId = accountSession.activeId
		val current = appliedByAccount.value
		appliedByAccount.value = current + (accountId to transform(current[accountId].orEmpty()))
	}

	override fun setFilterOption(option: ListFilterOption, isApplied: Boolean) = updateOptions { selected ->
		ArraySet(selected).also { if (isApplied) it.addNoConflicts(option) else it.remove(option) }
	}

	override fun toggleFilterOption(option: ListFilterOption) = updateOptions { selected ->
		ArraySet(selected).also { if (option in it) it.remove(option) else it.addNoConflicts(option) }
	}

	override fun clearFilter() = updateOptions { emptySet() }

	suspend fun filterItem(selectedOptions: Set<ListFilterOption>): QuickFilter? {
		if (!settings.isQuickFilterEnabled) return null
		val accountId = accountSession.activeId
		val options = availableFilterMutex.withLock {
			availableFilterOptions.getOrPut(accountId) { getAvailableFilterOptions() }
		}
		val availableOptions = options.map { it.toChipModel(isChecked = it in selectedOptions) }
		return if (availableOptions.isNotEmpty()) QuickFilter(availableOptions) else null
	}

	protected abstract suspend fun getAvailableFilterOptions(): List<ListFilterOption>

	private fun ArraySet<ListFilterOption>.addNoConflicts(option: ListFilterOption) {
		add(option)
		if (option is ListFilterOption.Inverted) remove(option.option)
		else removeIf { it is ListFilterOption.Inverted && it.option == option }
	}
}

