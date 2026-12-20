package app.aether.explore.ui.adapter

import android.view.View
import androidx.core.content.ContextCompat
import androidx.core.text.bold
import androidx.core.text.buildSpannedString
import com.hannesdorfmann.adapterdelegates4.dsl.adapterDelegateViewBinding
import app.aether.R
import app.aether.core.model.getSummary
import app.aether.core.model.getTitle
import app.aether.core.ui.BaseListAdapter
import app.aether.core.ui.list.AdapterDelegateClickListenerAdapter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.util.ext.drawableStart
import app.aether.core.util.ext.recyclerView
import app.aether.core.util.ext.setProgressIcon
import app.aether.core.util.ext.setTooltipCompat
import app.aether.core.util.ext.textAndVisible
import app.aether.databinding.ItemExploreButtonsBinding
import app.aether.databinding.ItemExploreSourceGridBinding
import app.aether.databinding.ItemExploreSourceListBinding
import app.aether.databinding.ItemRecommendationBinding
import app.aether.databinding.ItemRecommendationMangaBinding
import app.aether.databinding.ItemSourceFamilyToggleBinding
import app.aether.core.prefs.TachiyomiSourceFamily
import app.aether.explore.ui.model.ExploreButtons
import app.aether.explore.ui.model.MangaSourceItem
import app.aether.explore.ui.model.RecommendationsItem
import app.aether.explore.ui.model.SourceFamilyToggleItem
import app.aether.list.ui.adapter.ListItemType
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.model.MangaCompactListModel
import app.aether.parsers.model.Manga

/** Merged language variants show "Name · N 语言"; single-language sources keep the plain title. */
private fun MangaSourceItem.displayTitle(context: android.content.Context): String {
	val title = source.getTitle(context)
	if (alternates.isEmpty()) return title
	return title + " · " + context.getString(R.string.source_lang_count, alternates.size + 1)
}

fun exploreButtonsAD(
	clickListener: View.OnClickListener,
) = adapterDelegateViewBinding<ExploreButtons, ListModel, ItemExploreButtonsBinding>(
	{ layoutInflater, parent -> ItemExploreButtonsBinding.inflate(layoutInflater, parent, false) },
) {

	binding.buttonBookmarks.setOnClickListener(clickListener)
	binding.buttonDownloads.setOnClickListener(clickListener)
	binding.buttonLocal.setOnClickListener(clickListener)
	binding.buttonRandom.setOnClickListener(clickListener)

	bind {
		if (item.isRandomLoading) {
			binding.buttonRandom.setProgressIcon()
		} else {
			binding.buttonRandom.setIconResource(R.drawable.ic_dice)
		}
		binding.buttonRandom.isClickable = !item.isRandomLoading
	}
}

fun exploreRecommendationItemAD(
	itemClickListener: OnListItemClickListener<Manga>,
) = adapterDelegateViewBinding<RecommendationsItem, ListModel, ItemRecommendationBinding>(
	{ layoutInflater, parent -> ItemRecommendationBinding.inflate(layoutInflater, parent, false) },
) {

	val adapter = BaseListAdapter<MangaCompactListModel>()
		.addDelegate(ListItemType.MANGA_LIST, recommendationMangaItemAD(itemClickListener))
	binding.pager.adapter = adapter
	binding.pager.recyclerView?.isNestedScrollingEnabled = false
	binding.dots.bindToViewPager(binding.pager)

	bind {
		adapter.items = item.manga
	}
}

fun recommendationMangaItemAD(
	itemClickListener: OnListItemClickListener<Manga>,
) = adapterDelegateViewBinding<MangaCompactListModel, MangaCompactListModel, ItemRecommendationMangaBinding>(
	{ layoutInflater, parent -> ItemRecommendationMangaBinding.inflate(layoutInflater, parent, false) },
) {

	binding.root.setOnClickListener { v ->
		itemClickListener.onItemClick(item.manga, v)
	}
	bind {
		binding.textViewTitle.text = item.manga.title
		binding.textViewSubtitle.textAndVisible = item.subtitle
		binding.imageViewCover.setImageAsync(item.manga.coverUrl, item.manga.source)
	}
}


fun exploreSourceListItemAD(
	listener: OnListItemClickListener<MangaSourceItem>,
) = adapterDelegateViewBinding<MangaSourceItem, ListModel, ItemExploreSourceListBinding>(
	{ layoutInflater, parent ->
		ItemExploreSourceListBinding.inflate(
			layoutInflater,
			parent,
			false,
		)
	},
	on = { item, _, _ -> item is MangaSourceItem && !item.isGrid },
) {

	AdapterDelegateClickListenerAdapter(this, listener).attach(itemView)
	val iconPinned = ContextCompat.getDrawable(context, R.drawable.ic_pin_small)

	bind {
		binding.textViewTitle.text = item.displayTitle(context)
		binding.textViewTitle.drawableStart = if (item.source.isPinned) iconPinned else null
		binding.textViewSubtitle.text = item.source.getSummary(context)
		binding.imageViewIcon.setImageAsync(item.source)
	}
}

fun exploreSourceGridItemAD(
	listener: OnListItemClickListener<MangaSourceItem>,
) = adapterDelegateViewBinding<MangaSourceItem, ListModel, ItemExploreSourceGridBinding>(
	{ layoutInflater, parent ->
		ItemExploreSourceGridBinding.inflate(
			layoutInflater,
			parent,
			false,
		)
	},
	on = { item, _, _ -> item is MangaSourceItem && item.isGrid },
) {

	AdapterDelegateClickListenerAdapter(this, listener).attach(itemView)
	val iconPinned = ContextCompat.getDrawable(context, R.drawable.ic_pin_small)

	bind {
		val title = item.displayTitle(context)
		itemView.setTooltipCompat(
			buildSpannedString {
				bold {
					append(title)
				}
				appendLine()
				append(item.source.getSummary(context))
			},
		)
		binding.textViewTitle.text = title
		binding.textViewTitle.drawableStart = if (item.source.isPinned) iconPinned else null
		binding.imageViewIcon.setImageAsync(item.source)
	}
}

fun sourceFamilyToggleAD(
	onFamilySelect: (TachiyomiSourceFamily) -> Unit,
) = adapterDelegateViewBinding<SourceFamilyToggleItem, ListModel, ItemSourceFamilyToggleBinding>(
	{ inflater, parent -> ItemSourceFamilyToggleBinding.inflate(inflater, parent, false) }
) {
	// This outer block is the ViewHolder *initializer*: `item` is NOT available
	// here (accessing it throws). Only bind {} runs per-bind with `item` set.
	binding.buttonFamilyAether.setOnClickListener { onFamilySelect(TachiyomiSourceFamily.AETHER) }
	binding.buttonFamilyTachiyomi.setOnClickListener { onFamilySelect(TachiyomiSourceFamily.TACHIIOMI) }

	bind {
		binding.toggleGroupFamily.check(
			if (item.isTachiyomiFamily) R.id.button_family_tachiyomi else R.id.button_family_aether,
		)
	}
}
