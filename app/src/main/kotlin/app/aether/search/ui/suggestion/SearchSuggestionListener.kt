package app.aether.search.ui.suggestion

import android.text.TextWatcher
import android.widget.TextView
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaSource
import app.aether.parsers.model.MangaTag
import app.aether.search.domain.SearchKind

interface SearchSuggestionListener : TextWatcher, TextView.OnEditorActionListener {

	fun onMangaClick(manga: Manga)

	fun onQueryClick(query: String, kind: SearchKind, submit: Boolean)

	fun onSourceToggle(source: MangaSource, isEnabled: Boolean)

	fun onSourceClick(source: MangaSource)

	fun onTagClick(tag: MangaTag)
}
