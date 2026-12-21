package app.aether.list.ui.adapter

import android.view.View
import app.aether.list.ui.model.ListHeader

interface ListHeaderClickListener {

	fun onListHeaderClick(item: ListHeader, view: View)
}
