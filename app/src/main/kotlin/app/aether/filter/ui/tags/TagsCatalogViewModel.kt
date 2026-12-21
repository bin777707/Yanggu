package app.aether.filter.ui.tags

import androidx.lifecycle.viewModelScope
import dagger.assisted.Assisted
import dagger.assisted.AssistedFactory
import dagger.assisted.AssistedInject
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.plus
import app.aether.core.parser.MangaDataRepository
import app.aether.core.ui.BaseViewModel
import app.aether.filter.ui.FilterCoordinator
import app.aether.filter.ui.model.FilterProperty
import app.aether.filter.ui.model.TagCatalogItem
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.model.LoadingState
import app.aether.list.ui.model.toErrorFooter
import app.aether.list.ui.model.toErrorState
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.model.MangaTag
import java.util.Locale

@HiltViewModel(assistedFactory = TagsCatalogViewModel.Factory::class)
class TagsCatalogViewModel @AssistedInject constructor(
	@Assisted private val filter: FilterCoordinator,
	@Assisted private val isExcluded: Boolean,
	private val mangaDataRepository: MangaDataRepository,
) : BaseViewModel() {

	val searchQuery = MutableStateFlow("")

	private val filterProperty: StateFlow<FilterProperty<MangaTag>>
		get() = if (isExcluded) filter.tagsExcluded else filter.tags

	@Suppress("RemoveExplicitTypeArguments")
	private val tags: StateFlow<List<ListModel>> = combine(
		filter.getAllTags(),
		flow<Collection<MangaTag>> { emit(emptyList()); emit(mangaDataRepository.findTags(filter.mangaSource)) },
		filterProperty.map { it.selectedItems },
	) { available, cached, selected ->
		buildList(available, cached, selected)
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Eagerly, listOf(LoadingState))

	val content = combine(tags, searchQuery) { raw, query ->
		raw.filter { x ->
			x !is TagCatalogItem || x.tag.title.contains(query, ignoreCase = true)
		}
	}.stateIn(viewModelScope + Dispatchers.Default, SharingStarted.Lazily, listOf(LoadingState))

	fun handleTagClick(tag: MangaTag, isChecked: Boolean) {
		if (isExcluded) {
			filter.toggleTagExclude(tag, !isChecked)
		} else {
			filter.toggleTag(tag, !isChecked)
		}
	}

	/** Free-text tag names (source text filters) that prompt for a value. */
	val editableNames: StateFlow<Set<String>>
		get() = filter.editableTagNames

	fun isExcludeMode(): Boolean = isExcluded

	/** Currently applied value of the "Name: Value" tag, if any. */
	fun currentTextValue(name: String): String? =
		filterProperty.value.selectedItems
			.firstOrNull { it.title.startsWith("$name: ", ignoreCase = true) }
			?.title?.substringAfter(": ")

	/**
	 * Applies (or clears) a free-text filter value: drops any previous
	 * "Name: Value" tag and, when [value] is non-blank, selects a fresh one.
	 */
	fun handleTextValue(name: String, value: String) {
		val prefix = "$name: "
		filterProperty.value.selectedItems
			.filter { it.title.startsWith(prefix, ignoreCase = true) }
			.forEach { filter.toggleTag(it, isSelected = false) }
		val trimmed = value.trim()
		if (trimmed.isNotEmpty()) {
			val title = "$prefix$trimmed"
			filter.toggleTag(
				MangaTag(
					title = title,
					key = title.lowercase(Locale.ENGLISH).replace(' ', '_'),
					source = filter.mangaSource,
				),
				isSelected = true,
			)
		}
	}

	private fun buildList(
		available: Result<List<MangaTag>>,
		cached: Collection<MangaTag>,
		selected: Set<MangaTag>,
	): List<ListModel> {
		val capacity = (available.getOrNull()?.size ?: 1) + cached.size
		val result = ArrayList<ListModel>(capacity)
		val added = HashSet<String>(capacity)
		available.getOrNull()?.forEach { tag ->
			if (added.add(tag.title)) {
				result.add(
					TagCatalogItem(
						tag = tag,
						isChecked = tag in selected,
					),
				)
			}
		}
		cached.forEach { tag ->
			if (added.add(tag.title)) {
				result.add(
					TagCatalogItem(
						tag = tag,
						isChecked = tag in selected,
					),
				)
			}
		}
		if (result.isNotEmpty()) {
			val locale = (filter.mangaSource as? MangaParserSource)?.locale
			result.sortWith(compareBy(TagTitleComparator(locale)) { (it as TagCatalogItem).tag })
		}
		available.exceptionOrNull()?.let { error ->
			result.add(
				if (result.isEmpty()) {
					error.toErrorState(canRetry = false)
				} else {
					error.toErrorFooter()
				},
			)
		}
		return result
	}

	@AssistedFactory
	interface Factory {
		fun create(filter: FilterCoordinator, isExcludeTag: Boolean): TagsCatalogViewModel
	}

}
