package app.aether.settings.nav.model

import androidx.annotation.StringRes
import app.aether.core.prefs.NavItem
import app.aether.list.ui.model.ListModel

data class NavItemConfigModel(
	val item: NavItem,
	@StringRes val disabledHintResId: Int,
) : ListModel {

	override fun areItemsTheSame(other: ListModel): Boolean {
		return other is NavItemConfigModel && other.item == item
	}
}
