package app.aether.explore.ui.adapter

import android.view.View
import app.aether.list.ui.adapter.ListHeaderClickListener
import app.aether.list.ui.adapter.ListStateHolderListener

interface ExploreListEventListener : ListStateHolderListener, View.OnClickListener, ListHeaderClickListener
