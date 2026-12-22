package app.aether.settings.tachiyomi

import android.os.Bundle
import android.widget.EditText
import androidx.lifecycle.lifecycleScope
import androidx.preference.Preference
import androidx.preference.PreferenceCategory
import androidx.preference.PreferenceScreen
import androidx.preference.PreferenceViewHolder
import androidx.preference.SwitchPreferenceCompat
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import dagger.hilt.android.AndroidEntryPoint
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import javax.inject.Inject
import app.aether.R
import app.aether.compat.tachiyomi.TachiyomiExtensionLoader
import app.aether.compat.tachiyomi.TachiyomiExtensionRegistry
import app.aether.compat.tachiyomi.TachiyomiMangaSource
import app.aether.compat.tachiyomi.model.LoadedExtension
import app.aether.compat.tachiyomi.model.NotLoadedExtension
import app.aether.compat.tachiyomi.model.TachiyomiExtension
import app.aether.compat.tachiyomi.repo.TachiyomiExtensionIndexEntry
import app.aether.compat.tachiyomi.repo.TachiyomiExtensionRepoClient
import app.aether.core.nav.router
import app.aether.core.network.BaseHttpClient
import app.aether.core.ui.BasePreferenceFragment
import java.io.File

/**
 * 书源管理 hub — the Mihon Browse-style screen: one page with switchable
 * tab pages (书源 | 插件 | 仓库), matching the browse page's toggle style.
 *
 * - 书源: every currently browsable source; tap opens its browse list,
 *   long-press opens source actions (browse / uninstall),
 * - 插件: installed plugins (uninstall / signature trust) and everything
 *   still installable aggregated from the configured repositories (install),
 * - 仓库: repository links (Keiyoushi-style indexes) with the inline plugin
 *   list per repository.
 *
 * The bottom card is the "链接 Mihon" master switch.
 */
@AndroidEntryPoint
class TachiyomiSourcesFragment : BasePreferenceFragment(R.string.tachiyomi_page_title) {

	@Inject
	@BaseHttpClient
	lateinit var httpClient: OkHttpClient

	// ---- hub state ----

	private var tab = TAB_SOURCES

	// 插件 tab
	private var query: String? = null
	private var available: List<AvailableEntry>? = null
	private var isLoadingAvailable = false
	private var availableError: String? = null

	// 仓库 tab
	private var currentRepo: String? = null
	private var pluginEntries: List<TachiyomiExtensionIndexEntry>? = null
	private var pluginQuery: String? = null
	private var isLoadingPlugins = false
	private var pluginError: String? = null

	private data class AvailableEntry(val entry: TachiyomiExtensionIndexEntry, val repo: String)

	override fun onCreatePreferences(savedInstanceState: Bundle?, rootKey: String?) {
		buildScreen()
		loadAvailable()
	}

	override fun onResume() {
		super.onResume()
		if (!isLoadingAvailable && !isLoadingPlugins) buildScreen()
	}

	private var lastBuiltSignature: List<Any?>? = null

	private fun buildScreen() {
		// Rebuild only when the state that shapes the screen actually changed.
		// Unconditional full-screen swaps (onResume, repeated posts) made the page flicker.
		val signature = listOf(
			tab,
			settings.isNsfwContentDisabled,
			settings.tachiyomiRepositories,
			TachiyomiExtensionRegistry.sources.map { it.name },
			TachiyomiExtensionRegistry.initError,
			TachiyomiExtensionRegistry.trustAllSignatures,
			TachiyomiExtensionRegistry.trustedSignatures,
			TachiyomiExtensionRegistry.extensions.map {
				it.pkgName to (it as? LoadedExtension)?.versionName
			},
			query,
			available,
			isLoadingAvailable,
			availableError,
			currentRepo,
			pluginEntries,
			pluginQuery,
			isLoadingPlugins,
			pluginError,
		)
		if (signature == lastBuiltSignature) return
		lastBuiltSignature = signature

		val context = preferenceManager.context
		val screen: PreferenceScreen = preferenceManager.createPreferenceScreen(context)

		screen.addPreference(TachiyomiTabsPreference(context, tab) { selected ->
			tab = selected
			buildScreen()
		})

		when (tab) {
			TAB_SOURCES -> buildSourcesTab(screen, context)
			TAB_PLUGINS -> buildPluginsTab(screen, context)
			TAB_REPOS -> buildReposTab(screen, context)
		}

		preferenceScreen = screen
	}

	// ==================== 书源 tab ====================

	private fun buildSourcesTab(screen: PreferenceScreen, context: android.content.Context) {
		val category = PreferenceCategory(context).apply {
			setTitle(R.string.tachiyomi_source_list)
		}
		screen.addPreference(category)

		val sources = TachiyomiExtensionRegistry.sources
		if (sources.isEmpty()) {
			category.addPreference(Preference(context).apply {
				key = "tachiyomi_sources_empty_hint"
				setTitle(R.string.tachiyomi_empty_sources)
				isPersistent = false
				isEnabled = false
			})
		} else {
			for (source in sources) {
				category.addPreference(LongClickPreference(context) { showSourceActions(source) }.apply {
					key = "tachiyomi_src_${source.sourceId}_${source.pkg}"
					isPersistent = false
					title = source.sourceName.ifEmpty { source.name }
					summary = buildString {
						append(source.locale.ifBlank { "all" })
						if (source.contentWarning >= 2) append(" · NSFW")
					}
					// Tap opens the source's browse page in the explore flow.
					// Long-press opens the management dialog (browse / uninstall).
					setOnPreferenceClickListener {
						router.openList(source, null, null)
						true
					}
				})
			}
		}
	}

	/** 删 / 浏览：per-source management dialog, on long-press of a source row. */
	private fun showSourceActions(source: TachiyomiMangaSource) {
		val labels = mutableListOf(getString(R.string.tachiyomi_browse_source))
		val actions = mutableListOf<() -> Unit>({ router.openList(source, null, null) })
		labels += getString(R.string.tachiyomi_uninstall_source)
		actions += { uninstallSource(source) }
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(source.sourceName.ifEmpty { source.name })
			.setItems(labels.toTypedArray()) { _, which -> actions[which]() }
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	private fun uninstallSource(source: TachiyomiMangaSource) {
		lifecycleScope.launch {
			withContext(Dispatchers.IO) {
				runCatching { TachiyomiExtensionLoader.uninstallPrivateExtension(requireContext(), source.pkg) }
				runCatching { TachiyomiExtensionRegistry.reload() }
			}
			buildScreen()
		}
	}

	/** Preference with a long-press hook (androidx has no stable long-click API). */
	private class LongClickPreference(
		context: android.content.Context,
		private val onLongClick: () -> Unit,
	) : Preference(context) {
		override fun onBindViewHolder(holder: PreferenceViewHolder) {
			super.onBindViewHolder(holder)
			holder.itemView.setOnLongClickListener {
				onLongClick()
				true
			}
		}
	}

	// ==================== 插件 tab ====================

	private fun buildPluginsTab(screen: PreferenceScreen, context: android.content.Context) {
		screen.addPreference(Preference(context).apply {
			key = "tachiyomi_mgmt_search"
			setTitle(R.string.tachiyomi_search_plugins)
			summary = query ?: getString(R.string.tachiyomi_search_plugins_hint)
			isPersistent = false
			setOnPreferenceClickListener {
				showSearchDialog()
				true
			}
		})

		TachiyomiExtensionRegistry.initError?.let { error ->
			screen.addPreference(Preference(context).apply {
				key = "tachiyomi_mgmt_init_error"
				setTitle(R.string.tachiyomi_init_failed)
				summary = error
				isPersistent = false
				isEnabled = false
			})
		}

		buildInstalled(screen, context)
		buildAvailable(screen, context)

		val advanced = PreferenceCategory(context).apply {
			setTitle(R.string.tachiyomi_advanced)
		}
		screen.addPreference(advanced)
		advanced.addPreference(SwitchPreferenceCompat(context).apply {
			key = KEY_TRUST_ALL
			setTitle(R.string.tachiyomi_trust_all_signatures)
			setSummary(R.string.tachiyomi_trust_all_signatures_summary)
			isPersistent = false
			isChecked = TachiyomiExtensionRegistry.trustAllSignatures
			setOnPreferenceChangeListener { _, newValue ->
				TachiyomiExtensionRegistry.trustAllSignatures = newValue as Boolean
				true
			}
		})
		advanced.addPreference(Preference(context).apply {
			key = KEY_RELOAD
			setTitle(R.string.tachiyomi_reload_extensions)
			isPersistent = false
			setOnPreferenceClickListener {
				reload()
				true
			}
		})
		advanced.addPreference(Preference(context).apply {
			key = "tachiyomi_version_footer"
			setTitle(
				getString(
					R.string.tachiyomi_extension_version,
					TachiyomiExtensionRegistry.COMPAT_VERSION,
					TachiyomiExtensionRegistry.SUPPORTED_LIB_RANGE,
				),
			)
			isPersistent = false
			isEnabled = false
		})
	}

	private fun buildInstalled(screen: PreferenceScreen, context: android.content.Context) {
		val category = PreferenceCategory(context).apply {
			setTitle(R.string.tachiyomi_installed_extensions)
		}
		screen.addPreference(category)
		val extensions = TachiyomiExtensionRegistry.extensions.filter { matchesQuery(it) }
		if (extensions.isEmpty()) {
			category.addPreference(Preference(context).apply {
				setTitle(R.string.tachiyomi_no_extensions)
				isPersistent = false
				isEnabled = false
			})
		} else {
			for (ext in extensions) {
				category.addPreference(extensionPreference(context, ext))
			}
		}
	}

	private fun matchesQuery(ext: TachiyomiExtension): Boolean {
		val q = query?.trim()
		if (q.isNullOrBlank()) return true
		if (ext.name.contains(q, true) || ext.pkgName.contains(q, true)) return true
		return (ext as? LoadedExtension)?.sources?.any { it.name.contains(q, true) } == true
	}

	private fun extensionPreference(context: android.content.Context, ext: TachiyomiExtension): Preference {
		val trusted = TachiyomiExtensionRegistry.trustAllSignatures ||
			(ext.signatures.isNotEmpty() && ext.signatures.all {
				it in TachiyomiExtensionRegistry.trustedSignatures
			})
		val sigState = context.getString(
			if (trusted) R.string.tachiyomi_signature_trusted else R.string.tachiyomi_signature_untrusted,
		)
		return Preference(context).apply {
			key = "tachiyomi_ext_${ext.pkgName}"
			isPersistent = false
			title = "${ext.name} ${ext.versionName} (${ext.versionCode})"
			summary = when (ext) {
				is LoadedExtension -> {
					val nsfw = if (ext.contentWarning >= 2) " · NSFW" else ""
					context.getString(
						R.string.tachiyomi_extension_summary,
						ext.sources.size,
						ext.lang,
						context.getString(R.string.tachiyomi_lib_version, ext.libVersion.toString()),
					) + nsfw + " · " + sigState
				}

				is NotLoadedExtension -> context.getString(R.string.tachiyomi_not_loaded, ext.reason) +
					" · " + sigState
			}
			setOnPreferenceClickListener {
				showActions(ext, trusted)
				true
			}
		}
	}

	private fun showActions(ext: TachiyomiExtension, trusted: Boolean) {
		val labels = mutableListOf<String>()
		val actions = mutableListOf<() -> Unit>()
		if (trusted) {
			labels += getString(R.string.tachiyomi_untrust_signature)
			actions += { setTrusted(ext, false) }
		} else {
			labels += getString(R.string.tachiyomi_trust_signature)
			actions += { setTrusted(ext, true) }
		}
		labels += getString(R.string.tachiyomi_uninstall_extension)
		actions += { uninstallExtension(ext) }
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(ext.name)
			.setItems(labels.toTypedArray()) { _, which -> actions[which]() }
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	private fun setTrusted(ext: TachiyomiExtension, trust: Boolean) {
		val registry = TachiyomiExtensionRegistry
		// Explicit per-signature management takes precedence over trust-all.
		registry.trustAllSignatures = false
		registry.trustedSignatures = if (trust) {
			registry.trustedSignatures + ext.signatures
		} else {
			registry.trustedSignatures - ext.signatures.toSet()
		}
		reload()
	}

	private fun uninstallExtension(ext: TachiyomiExtension) {
		lifecycleScope.launch {
			withContext(Dispatchers.IO) {
				runCatching { TachiyomiExtensionLoader.uninstallPrivateExtension(requireContext(), ext.pkgName) }
				runCatching { TachiyomiExtensionRegistry.reload() }
			}
			buildScreen()
		}
	}

	private fun buildAvailable(screen: PreferenceScreen, context: android.content.Context) {
		val category = PreferenceCategory(context).apply {
			setTitle(R.string.tachiyomi_available_extensions)
		}
		screen.addPreference(category)
		val entries = available
		when {
			isLoadingAvailable -> category.addPreference(Preference(context).apply {
				setTitle(R.string.tachiyomi_loading)
				isPersistent = false
				isEnabled = false
			})

			availableError != null -> category.addPreference(Preference(context).apply {
				key = "tachiyomi_avail_error"
				setTitle(context.getString(R.string.tachiyomi_fetch_failed, availableError))
				setSummary(R.string.tachiyomi_retry)
				isPersistent = false
				setOnPreferenceClickListener {
					availableError = null
					loadAvailable()
					true
				}
			})

			entries == null -> Unit // loadAvailable() will rebuild

			else -> {
				val q = query?.trim()
				val filtered = entries.filter {
					q.isNullOrBlank() ||
						it.entry.name.contains(q, true) || it.entry.pkg.contains(q, true)
				}
				if (filtered.isEmpty()) {
					category.addPreference(Preference(context).apply {
						setTitle(
							if (settings.tachiyomiRepositories.isEmpty()) {
								R.string.tachiyomi_mgmt_no_available
							} else {
								R.string.tachiyomi_no_available_entries
							},
						)
						isPersistent = false
						isEnabled = false
					})
				}
				val visible = if (q.isNullOrBlank() && filtered.size > AVAILABLE_LIST_CAP) {
					filtered.take(AVAILABLE_LIST_CAP)
				} else {
					filtered
				}
				for (item in visible) {
					val entry = item.entry
					category.addPreference(Preference(context).apply {
						key = "tachiyomi_avail_${entry.pkg}"
						isPersistent = false
						title = entry.name
						summary = buildString {
							append(entry.lang)
							if (entry.nsfw >= 1) append(" · NSFW")
							append(" · ")
							append(repoDisplayName(item.repo))
						}
						setOnPreferenceClickListener {
							showInstallDialog(item)
							true
						}
					})
				}
			}
		}
	}

	private fun loadAvailable() {
		val repos = settings.tachiyomiRepositories
			.distinctBy { TachiyomiExtensionRepoClient.normalizeIndexUrl(it).firstOrNull() ?: it }
		if (repos.isEmpty()) {
			available = emptyList()
			availableError = null
			return
		}
		isLoadingAvailable = true
		availableError = null
		lifecycleScope.launch {
			val failures = mutableListOf<String>()
			val result = withContext(Dispatchers.IO) {
				repos.flatMap { repo ->
					runCatching { TachiyomiExtensionRepoClient.fetchIndex(httpClient, repo) }
						.onFailure {
							failures += "${repoDisplayName(repo)}: ${it.message ?: it.javaClass.simpleName}"
						}
						.getOrDefault(emptyList())
						.map { AvailableEntry(it, repo) }
				}
			}
			// Installed packages are managed in the 已安装 section, not here.
			val installedPkgs = TachiyomiExtensionRegistry.extensions.map { it.pkgName }.toSet()
			available = result
				.filter { it.entry.pkg !in installedPkgs }
				.distinctBy { it.entry.pkg }
				.sortedBy { it.entry.name.lowercase() }
			isLoadingAvailable = false
			// Surface the failure instead of silently showing an empty list.
			availableError = failures.lastOrNull().takeIf { result.isEmpty() }
			buildScreen()
		}
	}

	private fun showInstallDialog(item: AvailableEntry) {
		val entry = item.entry
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(entry.name)
			.setMessage(getString(R.string.tachiyomi_install_plugin))
			.setPositiveButton(R.string.tachiyomi_install_plugin) { _, _ -> installPlugin(entry) }
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	private fun showSearchDialog() {
		val input = EditText(requireContext()).apply {
			setText(query.orEmpty())
			setHint(R.string.tachiyomi_search_plugins_hint)
		}
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(R.string.tachiyomi_search_plugins)
			.setView(input)
			.setPositiveButton(android.R.string.ok) { _, _ ->
				query = input.text?.toString().orEmpty().ifBlank { null }
				buildScreen()
			}
			.setNeutralButton(R.string.tachiyomi_clear_search) { _, _ ->
				query = null
				buildScreen()
			}
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	private fun reload() {
		lifecycleScope.launch {
			withContext(Dispatchers.IO) {
				runCatching { TachiyomiExtensionRegistry.reload() }
			}
			buildScreen()
		}
	}

	// ==================== 仓库 tab ====================

	private fun buildReposTab(screen: PreferenceScreen, context: android.content.Context) {
		val repo = currentRepo
		if (repo == null) {
			buildRepositoryList(screen, context)
		} else {
			buildPluginList(screen, context, repo)
		}
	}

	private fun buildRepositoryList(screen: PreferenceScreen, context: android.content.Context) {
		screen.addPreference(Preference(context).apply {
			key = "tachiyomi_add_repository"
			setTitle(R.string.tachiyomi_add_repository)
			isPersistent = false
			setOnPreferenceClickListener {
				showAddRepositoryDialog()
				true
			}
		})

		// Deduplicate hand-added aliases of a built-in repo (root URL vs direct
		// index link) so seeding never leaves two entries for one repository.
		val repos = settings.tachiyomiRepositories
			.distinctBy { TachiyomiExtensionRepoClient.normalizeIndexUrl(it).firstOrNull() ?: it }
			.sorted()
		if (repos.isEmpty()) {
			screen.addPreference(Preference(context).apply {
				key = "tachiyomi_no_repos_hint"
				setTitle(R.string.tachiyomi_add_repository)
				setSummary(R.string.tachiyomi_repository_url_hint)
				isPersistent = false
				isEnabled = false
			})
		} else {
			val category = PreferenceCategory(context).apply {
				setTitle(R.string.tachiyomi_repositories)
			}
			screen.addPreference(category)
			for (url in repos) {
				category.addPreference(Preference(context).apply {
					key = "tachiyomi_repo_${url.hashCode()}"
					isPersistent = false
					title = repoDisplayName(url)
					summary = url
					setOnPreferenceClickListener {
						showRepositoryActions(url)
						true
					}
				})
			}
		}
	}

	private fun showAddRepositoryDialog() {
		val input = EditText(requireContext()).apply {
			setHint(R.string.tachiyomi_repository_url_hint)
		}
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(R.string.tachiyomi_add_repository)
			.setView(input)
			.setPositiveButton(android.R.string.ok) { _, _ ->
				val url = input.text?.toString().orEmpty().trim()
				if (url.isNotEmpty()) {
					settings.tachiyomiRepositories = settings.tachiyomiRepositories + url
					loadAvailable()
					buildScreen()
				}
			}
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	private fun showRepositoryActions(url: String) {
		val labels = arrayOf(
			getString(R.string.tachiyomi_open_repository),
			getString(R.string.tachiyomi_delete_repository),
		)
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(repoDisplayName(url))
			.setItems(labels) { _, which ->
				when (which) {
					0 -> openRepository(url)
					1 -> {
						settings.tachiyomiRepositories = settings.tachiyomiRepositories - url
						buildScreen()
					}
				}
			}
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	private fun openRepository(url: String) {
		currentRepo = url
		pluginEntries = null
		pluginQuery = null
		buildScreen()
		loadPlugins(url)
	}

	private fun buildPluginList(screen: PreferenceScreen, context: android.content.Context, repo: String) {
		screen.addPreference(Preference(context).apply {
			key = "tachiyomi_back_to_repos"
			setTitle(R.string.tachiyomi_back_to_repositories)
			isPersistent = false
			setOnPreferenceClickListener {
				currentRepo = null
				pluginEntries = null
				pluginQuery = null
				buildScreen()
				true
			}
		})

		val query = pluginQuery
		screen.addPreference(Preference(context).apply {
			key = "tachiyomi_plugin_search"
			setTitle(R.string.tachiyomi_search_plugins)
			summary = query ?: getString(R.string.tachiyomi_search_plugins_hint)
			isPersistent = false
			setOnPreferenceClickListener {
				showPluginSearchDialog()
				true
			}
		})

		val entries = pluginEntries
		when {
			isLoadingPlugins -> screen.addPreference(Preference(context).apply {
				key = "tachiyomi_plugins_loading"
				setTitle(R.string.tachiyomi_loading)
				isPersistent = false
				isEnabled = false
			})

			pluginError != null -> screen.addPreference(Preference(context).apply {
				key = "tachiyomi_plugins_error"
				setTitle(context.getString(R.string.tachiyomi_fetch_failed, pluginError))
				setSummary(R.string.tachiyomi_retry)
				isPersistent = false
				setOnPreferenceClickListener {
					loadPlugins(repo)
					true
				}
			})

			entries == null -> Unit // loadPlugins() will rebuild

			else -> {
				val filtered = if (query.isNullOrBlank()) {
					entries
				} else {
					val q = query.trim()
					entries.filter {
						it.name.contains(q, ignoreCase = true) || it.pkg.contains(q, ignoreCase = true)
					}
				}
				val visible = if (query.isNullOrBlank() && filtered.size > PLUGIN_LIST_CAP) {
					filtered.take(PLUGIN_LIST_CAP)
				} else {
					filtered
				}
				val installed = TachiyomiExtensionRegistry.extensions
					.filterIsInstance<LoadedExtension>()
					.associateBy { it.pkgName }
				val category = PreferenceCategory(context).apply {
					setTitle(repoDisplayName(repo))
				}
				screen.addPreference(category)
				for (entry in visible) {
					val loaded = installed[entry.pkg]
					category.addPreference(Preference(context).apply {
						key = "tachiyomi_plugin_${entry.pkg}"
						isPersistent = false
						title = entry.name
						summary = buildString {
							append(entry.lang)
							if (entry.nsfw >= 1) append(" · NSFW")
							append(" · ")
							append(
								if (loaded != null) {
									getString(R.string.tachiyomi_installed_version, loaded.versionName)
								} else {
									getString(R.string.tachiyomi_not_installed)
								},
							)
						}
						setOnPreferenceClickListener {
							showPluginActions(entry, loaded != null)
							true
						}
					})
				}
				if (visible.size < filtered.size) {
					screen.addPreference(Preference(context).apply {
						key = "tachiyomi_plugins_truncated"
						setTitle(R.string.tachiyomi_search_plugins_hint)
						isPersistent = false
						isEnabled = false
					})
				}
			}
		}
	}

	private fun showPluginSearchDialog() {
		val input = EditText(requireContext()).apply {
			setText(pluginQuery.orEmpty())
			setHint(R.string.tachiyomi_search_plugins_hint)
		}
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(R.string.tachiyomi_search_plugins)
			.setView(input)
			.setPositiveButton(android.R.string.ok) { _, _ ->
				pluginQuery = input.text?.toString().orEmpty().ifBlank { null }
				buildScreen()
			}
			.setNeutralButton(R.string.tachiyomi_clear_search) { _, _ ->
				pluginQuery = null
				buildScreen()
			}
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	private fun loadPlugins(repo: String) {
		isLoadingPlugins = true
		pluginError = null
		lifecycleScope.launch {
			val result = withContext(Dispatchers.IO) {
				runCatching { TachiyomiExtensionRepoClient.fetchIndex(httpClient, repo) }
			}
			if (currentRepo != repo) return@launch
			isLoadingPlugins = false
			pluginEntries = result.getOrNull()
			pluginError = result.exceptionOrNull()?.let { it.message ?: it.javaClass.simpleName }
			buildScreen()
		}
	}

	private fun showPluginActions(entry: TachiyomiExtensionIndexEntry, isInstalled: Boolean) {
		val labels = mutableListOf(getString(R.string.tachiyomi_install_plugin))
		val actions = mutableListOf<() -> Unit>({ installPlugin(entry) })
		if (isInstalled) {
			labels += getString(R.string.tachiyomi_uninstall_extension)
			actions += { uninstallPlugin(entry) }
		}
		MaterialAlertDialogBuilder(requireContext())
			.setTitle(entry.name)
			.setItems(labels.toTypedArray()) { _, which -> actions[which]() }
			.setNegativeButton(android.R.string.cancel, null)
			.show()
	}

	// ---- install / uninstall (shared by 插件 and 仓库 tabs) ----

	private fun installPlugin(entry: TachiyomiExtensionIndexEntry) {
		lifecycleScope.launch {
			val error = withContext(Dispatchers.IO) {
				runCatching {
					val target = File(requireContext().cacheDir, "tachi-dl/${entry.pkg}.apk")
					TachiyomiExtensionRepoClient.downloadApk(httpClient, entry.apk, target)
					val pkgInfo = TachiyomiExtensionLoader.getArchivePackageInfo(requireContext(), target)
						?: error("Not a package")
					check(TachiyomiExtensionLoader.isPackageAnExtension(pkgInfo)) { "Not an extension" }
					// An explicit install is an explicit trust decision for this signature.
					TachiyomiExtensionRegistry.trustedSignatures =
						TachiyomiExtensionRegistry.trustedSignatures +
							TachiyomiExtensionLoader.getSignatures(pkgInfo)
					TachiyomiExtensionLoader.installPrivateExtensionFile(requireContext(), target, pkgInfo)
					TachiyomiExtensionRegistry.reload()
				}.exceptionOrNull()
			}
			if (error != null) {
				// Surface the real cause (download, package or feature check) —
				// the bare "not installed" text hid every failure the same way.
				val reason = error.message ?: error::class.simpleName
				MaterialAlertDialogBuilder(requireContext())
					.setTitle(entry.name)
					.setMessage(
						buildString {
							append(getString(R.string.tachiyomi_not_installed))
							if (!reason.isNullOrBlank()) {
								append("\n\n")
								append(reason)
							}
						},
					)
					.setPositiveButton(android.R.string.ok, null)
					.show()
			}
			val installedPkgs = TachiyomiExtensionRegistry.extensions.map { it.pkgName }.toSet()
			available = available?.filter { it.entry.pkg !in installedPkgs }
			buildScreen()
		}
	}

	private fun uninstallPlugin(entry: TachiyomiExtensionIndexEntry) {
		lifecycleScope.launch {
			withContext(Dispatchers.IO) {
				runCatching { TachiyomiExtensionLoader.uninstallPrivateExtension(requireContext(), entry.pkg) }
				runCatching { TachiyomiExtensionRegistry.reload() }
			}
			buildScreen()
		}
	}

	// ---- shared ----

	private fun repoDisplayName(url: String): String {
		val cleaned = url.removePrefix("https://").removePrefix("http://").trimEnd('/')
		return cleaned.substringBefore('/').ifEmpty { url } + "/" +
			cleaned.substringAfterLast('/').ifEmpty { "" }
	}

	private companion object {
		const val TAB_SOURCES = 0
		const val TAB_PLUGINS = 1
		const val TAB_REPOS = 2

		const val KEY_TRUST_ALL = "tachiyomi_trust_all_signatures"
		const val KEY_RELOAD = "tachiyomi_reload_extensions"
		const val AVAILABLE_LIST_CAP = 300
		const val PLUGIN_LIST_CAP = 300
	}
}
