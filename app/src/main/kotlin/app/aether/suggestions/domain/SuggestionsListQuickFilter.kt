package app.aether.suggestions.domain

import app.aether.account.data.AccountSession

import app.aether.core.prefs.AppSettings
import app.aether.list.domain.ListFilterOption
import app.aether.list.domain.MangaListQuickFilter
import javax.inject.Inject

class SuggestionsListQuickFilter @Inject constructor(
	private val settings: AppSettings,
	private val accountSession: AccountSession,
	private val suggestionRepository: SuggestionRepository,
) : MangaListQuickFilter(settings, accountSession) {

	override suspend fun getAvailableFilterOptions(): List<ListFilterOption> = buildList(6) {
		suggestionRepository.getTopTags(5).mapTo(this) {
			ListFilterOption.Tag(it)
		}
		if (!settings.isNsfwContentDisabled && !settings.isSuggestionsExcludeNsfw) {
			add(ListFilterOption.Macro.NSFW)
			add(ListFilterOption.SFW)
		}
		suggestionRepository.getTopSources(3).mapTo(this) {
			ListFilterOption.Source(it)
		}
	}
}
