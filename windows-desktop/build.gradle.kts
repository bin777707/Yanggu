import org.jetbrains.kotlin.gradle.tasks.KotlinCompile
import java.util.Locale

// Aether Windows prototype (fix17-win1).
//
// Mirrors the Android build pipeline (.github/workflows/android-build.yml)
// for a desktop JVM target:
//   * JDK 21 runs Gradle/Kotlin (same as the Android workflow),
//   * a JDK 8 toolchain is required because parsers/ and its buildSrc
//     declare jvmToolchain(8) -- CI sets one up exactly like the Android
//     workflow does,
//   * `fatJar` produces a runnable-for-any-JVM jar (verified on Linux),
//   * `jpackageWindows` produces a native Windows .exe/.msi installer.
//     jpackage can only emit installers for the host OS, so that task
//     only works on Windows; on any other OS it fails fast with an
//     explanation instead of silently producing a wrong artefact.
//     Run it on windows-latest via .github/workflows/windows-build.yml,
//     or locally on a Windows machine:
//         gradlew.bat jpackageWindows

plugins {
	kotlin("jvm") version "2.2.10"
	application
}

group = "app.aether"
version = "1.0-fix17-win1"

// Repositories are declared centrally in settings.gradle.kts
// (RepositoriesMode.FAIL_ON_PROJECT_REPOS), mirroring the root build.

kotlin {
	jvmToolchain(21)
}

application {
	mainClass.set("app.aether.desktop.MainKt")
	applicationDefaultJvmArgs = listOf("-Dfile.encoding=UTF-8")
}

dependencies {
	// Same parsers artefact the Android app consumes
	// (implementation('app.aether:aether-parsers') in app/build.gradle),
	// resolved through the composite build declared in settings.gradle.kts.
	implementation("app.aether:aether-parsers")

	// parsers declares okhttp as `implementation` (not api), so the desktop
	// module must declare it explicitly to see okhttp3/okio types
	// (DesktopMangaLoaderContext, MangaParser extends Interceptor).
	implementation("com.squareup.okhttp3:okhttp:5.1.0")

	// Parsers use androidx.annotation (@CallSuper etc.). The JVM variant
	// of this artefact is a plain jar, safe to put on a desktop classpath.
	implementation("androidx.annotation:annotation:1.9.1")
}

tasks.withType<KotlinCompile>().configureEach {
	compilerOptions {
		freeCompilerArgs.addAll(
			"-opt-in=app.aether.parsers.InternalParsersApi",
			"-opt-in=kotlinx.coroutines.ExperimentalCoroutinesApi",
		)
	}
}

// Runnable fat jar: the artefact the Linux sandbox check and the
// Windows jpackage step both consume.
val fatJar by tasks.registering(Jar::class) {
	group = "distribution"
	description = "Runnable fat jar for the Windows prototype"
	archiveClassifier.set("fat")
	duplicatesStrategy = DuplicatesStrategy.EXCLUDE
	manifest {
		attributes("Main-Class" to "app.aether.desktop.MainKt")
		attributes("Implementation-Title" to "Aether Windows prototype")
		attributes("Implementation-Version" to project.version.toString())
	}
	dependsOn(tasks.named("jar"))
	from(sourceSets.main.get().output)
	dependsOn(configurations.runtimeClasspath)
	from({
		configurations.runtimeClasspath.get()
			.filter { it.isFile }
			.map { zipTree(it) }
	})
	exclude(
		"META-INF/MANIFEST.MF",
		"META-INF/*.SF",
		"META-INF/*.DSA",
		"META-INF/*.RSA",
		"META-INF/INDEX.LIST",
	)
}

tasks.register("jpackageWindows") {
	group = "distribution"
	description = "Build a native Windows installer (.exe) with jpackage. Windows host only."
	dependsOn(fatJar)
	doFirst {
		val os = System.getProperty("os.name").lowercase(Locale.ROOT)
		if (!os.contains("win")) {
			throw GradleException(
				"jpackage --type exe can only run on Windows (current OS: " +
					System.getProperty("os.name") + "). " +
					"The fat jar was still built; run this task on windows-latest " +
					"(see .github/workflows/windows-build.yml) or on a Windows machine.",
			)
		}
	}
	doLast {
		val inputDir = layout.buildDirectory.dir("libs").get().asFile
		val outputDir = layout.buildDirectory.dir("jpackage").get().asFile
		outputDir.mkdirs()
		val fatJarFile = fatJar.get().archiveFile.get().asFile
		val exitCode = ProcessBuilder(
			"jpackage",
			"--type", "exe",
			"--input", inputDir.absolutePath,
			"--dest", outputDir.absolutePath,
			"--name", "Aether",
			"--app-version", "1.0",
			"--main-jar", fatJarFile.name,
			"--main-class", "app.aether.desktop.MainKt",
			"--vendor", "Aether",
			"--description", "Aether manga reader - Windows prototype (base r17/fix16)",
			"--win-dir-chooser",
			"--win-menu",
			"--win-shortcut",
		).inheritIO().start().waitFor()
		check(exitCode == 0) { "jpackage exited with $exitCode" }
	}
}
