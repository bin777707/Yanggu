package app.aether.list.ui.adapter

import android.view.View
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.list.ui.model.MangaListModel
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaTag

interface MangaDetailsClickListener : OnListItemClickListener<MangaListModel> {

	fun onReadClick(manga: Manga, view: View)

	fun onTagClick(manga: Manga, tag: MangaTag, view: View)
}
