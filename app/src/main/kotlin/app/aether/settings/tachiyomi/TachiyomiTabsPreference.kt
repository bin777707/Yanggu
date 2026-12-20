package app.aether.settings.tachiyomi

import android.content.Context
import androidx.preference.Preference
import androidx.preference.PreferenceViewHolder
import com.google.android.material.button.MaterialButtonToggleGroup
import app.aether.R

/**
 * Tab strip at the top of the 书源管理 hub — 书源 / 插件 / 仓库 switchable pages,
 * rendered in the same MaterialButtonToggleGroup style as the browse page's
 * family switcher so the two screens feel continuous.
 */
class TachiyomiTabsPreference(
	context: Context,
	private val selectedTab: Int,
	private val onSelect: (Int) -> Unit,
) : Preference(context) {

	init {
		layoutResource = R.layout.pref_tachiyomi_tabs
		isPersistent = false
		isSelectable = false
	}

	override fun onBindViewHolder(holder: PreferenceViewHolder) {
		super.onBindViewHolder(holder)
		val group = holder.findViewById(R.id.toggleGroup_tabs) as? MaterialButtonToggleGroup ?: return
		// Same manual check() + click-forwarding pattern as the explore family
		// toggle (proven on-device); the fragment rebuilds on selection.
		holder.findViewById(R.id.button_tab_sources)?.setOnClickListener { onSelect(0) }
		holder.findViewById(R.id.button_tab_plugins)?.setOnClickListener { onSelect(1) }
		holder.findViewById(R.id.button_tab_repos)?.setOnClickListener { onSelect(2) }
		group.check(
			when (selectedTab) {
				1 -> R.id.button_tab_plugins
				2 -> R.id.button_tab_repos
				else -> R.id.button_tab_sources
			},
		)
	}
}
