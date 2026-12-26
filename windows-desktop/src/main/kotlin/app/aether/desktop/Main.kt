package app.aether.desktop

import app.aether.parsers.model.MangaParserSource
import java.awt.GraphicsEnvironment
import javax.swing.SwingUtilities

/**
 * Entry point for the Aether Windows prototype.
 *
 * Modes:
 *  - (no args)     Swing desktop window (requires a display).
 *  - --check       Headless smoke test: enumerate every parser source from
 *                  the shared parsers module and instantiate each one with
 *                  [DesktopMangaLoaderContext]. No network I/O is performed.
 *                  This is the mode CI runs (windows-build.yml, and the
 *                  Linux sandbox attempt documented in WINDOWS_BUILD.md).
 *  - --list        Same as --check, plus prints one TAB-separated line per
 *                  source: name, title, locale, content type, broken flag.
 */
fun main(args: Array<String>) {
	val checkMode = "--check" in args
	val listMode = "--list" in args

	if (checkMode || listMode) {
		val exitCode = runCheck(listMode)
		if (exitCode != 0) {
			kotlin.system.exitProcess(exitCode)
		}
		return
	}

	if (GraphicsEnvironment.isHeadless()) {
		System.err.println(
			"Aether Windows prototype: no display available for the GUI. " +
				"Run with --check for the headless smoke test.",
		)
		kotlin.system.exitProcess(2)
	}

	SwingUtilities.invokeLater {
		AetherDesktopFrame(DesktopMangaLoaderContext()).apply {
			defaultCloseOperation = javax.swing.JFrame.EXIT_ON_CLOSE
			isVisible = true
		}
	}
}

private fun runCheck(listMode: Boolean): Int {
	println("Aether Windows prototype ${BuildInfo.WINDOWS_VERSION}")
	println("  base Android branch : ${BuildInfo.BASE_BRANCH} (${BuildInfo.BASE_TAG})")
	println("  base commit         : ${BuildInfo.BASE_COMMIT}")
	println("  base APK            : ${BuildInfo.BASE_APK_NAME} (${BuildInfo.BASE_SOURCE_ZIP})")
	println("  android app         : ${BuildInfo.ANDROID_APPLICATION_ID} " +
		"${BuildInfo.ANDROID_VERSION_NAME} (${BuildInfo.ANDROID_VERSION_CODE})")
	println("  java                : ${System.getProperty("java.version")}")
	println("  os                  : ${System.getProperty("os.name")} " +
		"${System.getProperty("os.version")} (${System.getProperty("os.arch")})")

	val entries = MangaParserSource.entries
	val broken = entries.count { it.isBroken }
	println("  parser sources      : ${entries.size} (broken: $broken)")
	entries.groupingBy { it.contentType }.eachCount().toSortedMap()
		.forEach { (type, count) -> println("    $type: $count") }

	// Instantiation smoke test: proves the desktop MangaLoaderContext can
	// construct real parsers from the shared JVM module, without network.
	val context = DesktopMangaLoaderContext()
	var instantiated = 0
	val failures = mutableListOf<String>()
	for (entry in entries) {
		try {
			val parser = context.newParserInstance(entry)
			// Touching `domain` forces config creation (defaults on desktop).
			parser.domain
			instantiated++
		} catch (t: Throwable) {
			failures += "${entry.name}: ${t.javaClass.simpleName}: ${t.message}"
		}
	}
	println("  instantiated        : $instantiated/${entries.size}")
	if (failures.isNotEmpty()) {
		println("  instantiation failures (${failures.size}):")
		failures.take(20).forEach { println("    $it") }
		if (failures.size > 20) {
			println("    ... and ${failures.size - 20} more")
		}
	}

	if (listMode) {
		println("--- sources (name<TAB>title<TAB>locale<TAB>type<TAB>broken) ---")
		for (entry in entries) {
			println(
				"${entry.name}\t${entry.title}\t${entry.locale}\t" +
					"${entry.contentType}\t${entry.isBroken}",
			)
		}
	}

	println(
		if (instantiated == 0) {
			"CHECK FAILED: no parser could be instantiated"
		} else {
			"CHECK OK: ${entries.size} sources enumerated, $instantiated instantiated"
		},
	)
	return if (instantiated == 0) 1 else 0
}
