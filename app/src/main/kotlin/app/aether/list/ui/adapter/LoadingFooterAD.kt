package app.aether.list.ui.adapter

import com.hannesdorfmann.adapterdelegates4.dsl.adapterDelegate
import app.aether.R
import app.aether.list.ui.model.ListModel
import app.aether.list.ui.model.LoadingFooter

fun loadingFooterAD() = adapterDelegate<LoadingFooter, ListModel>(R.layout.item_loading_footer) {
}