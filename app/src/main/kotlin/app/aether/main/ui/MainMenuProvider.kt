package app.aether.main.ui

import android.view.Menu
import android.view.MenuInflater
import android.view.MenuItem
import android.view.View
import android.widget.ImageView
import androidx.core.view.MenuProvider
import app.aether.R
import app.aether.account.data.AccountEntity
import app.aether.account.ui.AccountAvatar
import app.aether.core.nav.AppRouter

/**
 * Toolbar menu of the main screen: just the account avatar. Tapping it opens [AccountSidebar],
 * a single sliding panel that carries the account entries plus the options of the page
 * currently shown, so the toolbar keeps no overflow button (`⋮`).
 */
class MainMenuProvider(
	private val router: AppRouter,
	private val viewModel: MainViewModel,
	private val pageOptionsProvider: (View) -> List<MenuItem>,
	private val onPageOptionSelected: (MenuItem) -> Boolean,
	private val sidebarAnimationStyleProvider: () -> Int,
) : MenuProvider {

	private var avatarView: ImageView? = null

	var account: AccountEntity? = null
		set(value) {
			field = value
			applyAccount()
		}

	override fun onCreateMenu(menu: Menu, menuInflater: MenuInflater) {
		menuInflater.inflate(R.menu.opt_main, menu)
		avatarView = menu.findItem(R.id.action_account)?.actionView as? ImageView
		avatarView?.setOnClickListener { showSidebar(it) }
		applyAccount()
	}

	override fun onPrepareMenu(menu: Menu) = Unit

	override fun onMenuItemSelected(menuItem: MenuItem): Boolean = false

	private fun applyAccount() {
		avatarView?.let { view ->
			val current = account
			if (current == null) {
				// Keep the layout slot, but don't flash the XML fallback while Room loads the active account.
				view.visibility = View.INVISIBLE
				return
			}
			AccountAvatar.bind(view, current.avatarPath)
			view.visibility = View.VISIBLE
		}
	}

	private fun showSidebar(anchor: View) {
		val context = anchor.context
		val current = account
		AccountSidebar(
			context = context,
			animationStyleResId = sidebarAnimationStyleProvider(),
			displayName = current?.let { viewModel.accountName(it) }.orEmpty(),
			subtitle = context.getString(R.string.account_local),
			avatarPath = current?.avatarPath,
			isIncognito = viewModel.isIncognitoModeEnabled.value,
			pageOptions = pageOptionsProvider(anchor),
			onManage = { router.openAccount() },
			onIncognitoChanged = { viewModel.setIncognitoMode(it) },
			onSettings = { router.openSettings() },
			onOptionSelected = { onPageOptionSelected(it) },
		).show()
	}
}
