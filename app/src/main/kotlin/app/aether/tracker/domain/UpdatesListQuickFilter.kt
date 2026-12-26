package app.aether.tracker.domain

import app.aether.account.data.AccountSession

import app.aether.core.prefs.AppSettings
import app.aether.favourites.domain.FavouritesRepository
import app.aether.list.domain.ListFilterOption
import app.aether.list.domain.MangaListQuickFilter
import javax.inject.Inject

class UpdatesListQuickFilter @Inject constructor(
	private val favouritesRepository: FavouritesRepository,
	settings: AppSettings,
	private val accountSession: AccountSession,
) : MangaListQuickFilter(settings, accountSession) {

	override suspend fun getAvailableFilterOptions(): List<ListFilterOption> =
		favouritesRepository.getMostUpdatedCategories(
			limit = 4,
		).map {
			ListFilterOption.Favorite(it)
		}
}
