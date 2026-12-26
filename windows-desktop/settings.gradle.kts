// Standalone Windows/desktop prototype build.
//
// This is deliberately a self-contained composite build, mirroring how
// parsers/ can be built on its own. It is NOT included from the root
// Android settings.gradle, so the Android build (:app, :ssiv) is unchanged
// by this prototype. The workflow in .github/workflows/windows-build.yml
// is the place that exercises this build on a Windows runner.

pluginManagement {
	repositories {
		google()
		mavenCentral()
		gradlePluginPortal()
	}
}

dependencyResolutionManagement {
	repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
	repositories {
		google()
		mavenCentral()
		gradlePluginPortal()
	}
}

// Reuse the vendored Kotlin/JVM parsers module exactly as the Android
// build does (see the includeBuild('parsers') block in ../settings.gradle).
includeBuild("../parsers") {
	dependencySubstitution {
		substitute(module("app.aether:aether-parsers")).using(project(":"))
	}
}

rootProject.name = "aether-windows"
