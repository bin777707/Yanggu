package app.aether.favourites.ui.categories

import android.view.View
import androidx.recyclerview.widget.RecyclerView
import app.aether.core.model.FavouriteCategory
import app.aether.core.ui.list.OnListItemClickListener

interface FavouriteCategoriesListListener : OnListItemClickListener<FavouriteCategory?> {

	fun onDragHandleTouch(holder: RecyclerView.ViewHolder): Boolean

	fun onEditClick(item: FavouriteCategory, view: View)

	fun onShowAllClick(isChecked: Boolean)
}
