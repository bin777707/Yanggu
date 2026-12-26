package app.aether.desktop

import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.model.MangaParserSource
import java.awt.BorderLayout
import java.awt.Dimension
import javax.swing.BorderFactory
import javax.swing.BoxLayout
import javax.swing.DefaultListModel
import javax.swing.JButton
import javax.swing.JFrame
import javax.swing.JLabel
import javax.swing.JList
import javax.swing.JPanel
import javax.swing.JScrollPane
import javax.swing.JTextArea
import javax.swing.JTextField
import javax.swing.ListSelectionModel
import javax.swing.SwingWorker
import javax.swing.event.ListSelectionEvent

/**
 * Minimal Swing shell for the Windows prototype.
 *
 * This is intentionally only a shell: it lists the sources provided by the
 * shared parsers module and can instantiate a parser locally. It does NOT
 * implement the Android app's Room database, account system, downloads or
 * reader UI -- porting those is the follow-up work described in
 * WINDOWS_BUILD.md. No network requests are made from this window.
 */
class AetherDesktopFrame(
	private val context: MangaLoaderContext,
) : JFrame("Aether - Windows prototype (${BuildInfo.WINDOWS_VERSION})") {

	private val listModel = DefaultListModel<MangaParserSource>()
	private val sourceList = JList(listModel)
	private val details = JTextArea()
	private val status = JLabel()

	init {
		allSources.forEach { listModel.addElement(it) }

		val header = JLabel(
			"<html>Aether Windows prototype <b>${BuildInfo.WINDOWS_VERSION}</b> " +
				"(base: <b>${BuildInfo.BASE_APK_NAME}</b> / branch ${BuildInfo.BASE_BRANCH}, " +
				"${BuildInfo.BASE_TAG})<br>" +
				"Shared JVM parsers module reused as-is; Android UI/DB not ported yet. " +
				"No network I/O in this prototype.</html>",
		)
		header.border = BorderFactory.createEmptyBorder(8, 8, 8, 8)

		val searchField = JTextField()
		searchField.toolTipText = "Filter sources by name or title"
		searchField.addActionListener { applyFilter(searchField.text) }
		searchField.addPropertyChangeListener { applyFilter(searchField.text) }

		val instantiateButton = JButton("Instantiate selected parser (local only)")
		instantiateButton.addActionListener { instantiateSelected() }

		val toolbar = JPanel().apply {
			layout = BoxLayout(this, BoxLayout.X_AXIS)
			border = BorderFactory.createEmptyBorder(0, 8, 8, 8)
			add(JLabel("Filter: "))
			add(searchField)
			add(instantiateButton)
		}

		sourceList.selectionMode = ListSelectionModel.SINGLE_SELECTION
		sourceList.addListSelectionListener { event: ListSelectionEvent ->
			if (!event.valueIsAdjusting) showSelected()
		}
		sourceList.setCellRenderer { _, value, _, _, _ ->
			JLabel("${value.title}  (${value.name})").apply {
				toolTipText = buildString {
					append(value.name)
					if (value.locale.isNotEmpty()) append(" - locale ").append(value.locale)
					append(" - ").append(value.contentType)
					if (value.isBroken) append(" - BROKEN")
				}
			}
		}

		details.isEditable = false
		details.lineWrap = true
		details.wrapStyleWord = true

		val split = JPanel(BorderLayout()).apply {
			border = BorderFactory.createEmptyBorder(0, 8, 8, 8)
			add(JScrollPane(sourceList), BorderLayout.WEST)
			add(JScrollPane(details), BorderLayout.CENTER)
		}
		// Give the list a usable width next to the details pane.
		sourceList.preferredSize = Dimension(380, 0)

		status.border = BorderFactory.createEmptyBorder(0, 8, 8, 8)
		status.text = "${allSources.size} sources (${allSources.count { it.isBroken }} broken)"

		layout = BorderLayout()
		add(header, BorderLayout.NORTH)
		add(toolbar, BorderLayout.CENTER)
		// Rebuild: toolbar belongs above the split view, not centred on it.
		remove(toolbar)
		val top = JPanel(BorderLayout()).apply {
			add(header, BorderLayout.CENTER)
			add(toolbar, BorderLayout.SOUTH)
		}
		add(top, BorderLayout.NORTH)
		add(split, BorderLayout.CENTER)
		add(status, BorderLayout.SOUTH)

		setSize(980, 640)
		setLocationRelativeTo(null)
		if (allSources.isNotEmpty()) {
			sourceList.selectedIndex = 0
		}
	}

	private fun applyFilter(text: String) {
		val query = text.trim().lowercase()
		listModel.clear()
		allSources
			.filter {
				query.isEmpty() ||
					it.name.lowercase().contains(query) ||
					it.title.lowercase().contains(query)
			}
			.forEach { listModel.addElement(it) }
		status.text = "Showing ${listModel.size()} of ${allSources.size} sources"
	}

	private fun showSelected() {
		val selected = sourceList.selectedValue ?: return
		details.text = buildString {
			appendLine("Name        : ${selected.name}")
			appendLine("Title       : ${selected.title}")
			appendLine("Locale      : ${selected.locale.ifEmpty { "(default)" }}")
			appendLine("Content type: ${selected.contentType}")
			appendLine("Broken      : ${selected.isBroken}")
			appendLine()
			appendLine("Select 'Instantiate selected parser' to construct this")
			appendLine("source locally with the desktop MangaLoaderContext.")
			appendLine("This performs no network I/O.")
		}
	}

	private fun instantiateSelected() {
		val selected = sourceList.selectedValue ?: return
		instantiateButtonTextZap()
		object : SwingWorker<String, Void>() {
			override fun doInBackground(): String {
				val parser = context.newParserInstance(selected)
				return buildString {
					appendLine("OK: instantiated ${selected.name}")
					appendLine("Title : ${parser.source.title}")
					appendLine("Domain: ${parser.domain}")
					appendLine("Sort orders: ${parser.availableSortOrders}")
					appendLine("Headers: ${parser.getRequestHeaders().names()}")
				}
			}

			override fun done() {
				details.text = try {
					get()
				} catch (e: Exception) {
					val cause = e.cause ?: e
					"FAILED to instantiate ${selected.name}:\n" +
						"${cause.javaClass.name}: ${cause.message}\n\n" +
						"Some sources may need JS evaluation or persisted config, " +
						"which the desktop prototype does not provide yet " +
						"(see DesktopMangaLoaderContext)."
				}
				instantiateButtonReset()
			}
		}.execute()
	}

	// JButton enable/disable helpers kept tiny on purpose; the button is
	// re-found through the frame's component tree.
	private fun instantiateButtonTextZap() {
		findButton()?.isEnabled = false
	}

	private fun instantiateButtonReset() {
		findButton()?.isEnabled = true
	}

	private fun findButton(): JButton? {
		fun walk(c: java.awt.Container): JButton? {
			for (child in c.components) {
				if (child is JButton) return child
				if (child is java.awt.Container) {
					walk(child)?.let { return it }
				}
			}
			return null
		}
		return walk(this)
	}

	private companion object {
		val allSources: List<MangaParserSource> = MangaParserSource.entries
	}
}
