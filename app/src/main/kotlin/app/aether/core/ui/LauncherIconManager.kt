package app.aether.core.ui

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import app.aether.account.data.AccountEntity
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.ColorScheme

/**
 * Keeps the launcher icon in step with the selected color theme.
 *
 * The icon always follows the MAIN profile's scheme (there is only one launcher
 * icon, so per-profile themes cannot each own it). The manifest ships one
 * activity-alias per fixed-palette theme (plus a stock black-on-white alias) and
 * only one of them may hold the LAUNCHER intent at a time, so switching themes
 * enables the matching alias and disables the rest. Dynamic themes
 * (Monet/Expressive) and the appearance-settings lock fall back to the stock
 * icon. Fresh installs never sync until the user actually picks a theme or
 * toggles the lock, so an untouched install keeps the default icon.
 */
object LauncherIconManager {

	private const val STOCK = "app.aether.LauncherIconStock"

	private val ALL = listOf(
		STOCK,
		"app.aether.LauncherIconDEFAULT",
		"app.aether.LauncherIconMIKU",
		"app.aether.LauncherIconRENA",
		"app.aether.LauncherIconFROG",
		"app.aether.LauncherIconBLUEBERRY",
		"app.aether.LauncherIconSAKURA",
		"app.aether.LauncherIconMAMIMI",
		"app.aether.LauncherIconKANADE",
		"app.aether.LauncherIconITSUKA",
	)

	/** Called when the user picks a theme or toggles the icon lock. */
	fun onIconChoiceMade(context: Context) {
		AppSettings(context).hasIconThemeChoice = true
		sync(context)
	}

	/** Applies the main profile's colour scheme to the launcher components. */
	fun sync(context: Context) {
		val settings = AppSettings(context)
		val wanted = if (settings.isLockDefaultIcon) {
			STOCK
		} else {
			when (settings.colorSchemeFor(AccountEntity.LOCAL_ACCOUNT_ID)) {
				// Dynamic themes have no fixed palette to bake into a static icon.
				ColorScheme.MONET, ColorScheme.EXPRESSIVE -> STOCK
				else -> "app.aether.LauncherIcon${settings.colorScheme.name}"
			}
		}
		val pm = context.packageManager
		for (component in ALL) {
			val state = if (component == wanted) {
				PackageManager.COMPONENT_ENABLED_STATE_ENABLED
			} else {
				PackageManager.COMPONENT_ENABLED_STATE_DISABLED
			}
			try {
				val name = ComponentName(context, component)
				if (pm.getComponentEnabledSetting(name) != state) {
					pm.setComponentEnabledSetting(name, state, PackageManager.DONT_KILL_APP)
				}
			} catch (_: IllegalArgumentException) {
				// Component not present on a partially updated install; skip it.
			}
		}
	}
}
