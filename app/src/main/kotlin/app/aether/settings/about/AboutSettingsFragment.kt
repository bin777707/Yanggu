package app.aether.settings.about

import android.os.Bundle
import android.widget.Toast
import androidx.preference.Preference
import androidx.preference.PreferenceGroupAdapter
import androidx.recyclerview.widget.RecyclerView
import app.aether.BuildConfig
import app.aether.R
import app.aether.core.prefs.AppSettings
import app.aether.core.ui.BasePreferenceFragment

class AboutSettingsFragment : BasePreferenceFragment(R.string.about) {

	private var versionTapCount = 0
	private var lastVersionTapAt = 0L

	override fun onCreatePreferences(savedInstanceState: Bundle?, rootKey: String?) {
		addPreferencesFromResource(R.xml.pref_about)
		findPreference<Preference>(AppSettings.KEY_APP_VERSION)?.run {
			title = getString(R.string.app_version, BuildConfig.VERSION_NAME)
			isSelectable = BuildConfig.DEBUG
			if (BuildConfig.DEBUG) {
				setOnPreferenceClickListener {
					val now = android.os.SystemClock.elapsedRealtime()
					if (now - lastVersionTapAt > DEBUG_TAP_WINDOW_MS) versionTapCount = 0
					lastVersionTapAt = now
					versionTapCount++
					if (versionTapCount == DEBUG_TAP_COUNT) {
						Toast.makeText(requireContext(), R.string.about_debug_unlocked, Toast.LENGTH_SHORT).show()
					}
					true
				}
			}
		}
	}

	override fun onViewCreated(view: android.view.View, savedInstanceState: Bundle?) {
		super.onViewCreated(view, savedInstanceState)
		if (!BuildConfig.DEBUG) return
		listView.addOnChildAttachStateChangeListener(object : RecyclerView.OnChildAttachStateChangeListener {
			override fun onChildViewAttachedToWindow(child: android.view.View) {
				val position = listView.getChildAdapterPosition(child)
				val preference = if (position >= 0) {
					(listView.adapter as? PreferenceGroupAdapter)?.getItem(position)
				} else {
					null
				}
				if (preference?.key == AppSettings.KEY_APP_VERSION) {
					child.setOnLongClickListener {
						if (versionTapCount < DEBUG_TAP_COUNT) return@setOnLongClickListener false
						(activity as? app.aether.settings.SettingsActivity)?.openDebugSettings()
						true
					}
				}
			}

			override fun onChildViewDetachedFromWindow(child: android.view.View) = Unit
		})
	}

	private companion object {
		const val DEBUG_TAP_COUNT = 5
		const val DEBUG_TAP_WINDOW_MS = 4000L
	}
}
