plugins {
	alias(libs.plugins.android.library)
	alias(libs.plugins.kotlin)
	alias(libs.plugins.kotlinx.serizliation)
}

android {
	namespace = "app.aether.compat.tachiyomi"
	compileSdk = 36

	defaultConfig {
		minSdk = 23
	}

	compileOptions {
		sourceCompatibility = JavaVersion.VERSION_11
		targetCompatibility = JavaVersion.VERSION_11
	}
}

tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().configureEach {
	compilerOptions {
		jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_11
		// Emit 2.2 metadata (readable by Hilt 2.57/D8 in AGP 8.13) while the
		// compiler & runtime stdlib stay 2.4.10 for KeiYoushi extensions.
		languageVersion = org.jetbrains.kotlin.gradle.dsl.KotlinVersion.KOTLIN_2_2
		apiVersion = org.jetbrains.kotlin.gradle.dsl.KotlinVersion.KOTLIN_2_2
		// Verbatim Mihon source-api code uses kotlin.time.Instant (SChapter.Scheduled)
		freeCompilerArgs.add("-opt-in=kotlin.time.ExperimentalTime")
	}
}

dependencies {
	// MangaSource model (identity) + parser model types used by the repository adapter.
	implementation("app.aether:aether-parsers") {
		exclude(group = "org.json", module = "json")
	}
	// Host runtime classpath for Tachiyomi extensions (extensions compileOnly
	// against these; the host must provide them at runtime):
	implementation(libs.okhttp)
	implementation(libs.okio)
	// Keiyoushi core (KeiSource) requires okhttp's compression modules on the host
	// classpath: okhttp3.CompressionInterceptor/Gzip ship in okhttp core since 5.2.0,
	// while Brotli/BrotliInterceptor and Zstd live in the separate okhttp-brotli /
	// okhttp-zstd modules. Without them extension code fails to resolve
	// Lokhttp3/brotli/BrotliInterceptor; when browsing.
	implementation(libs.okhttp.brotli)
	// okhttp-zstd's POM pulls zstd-kmp-okio-JVM while the explicit root module
	// below resolves to zstd-kmp-okio-ANDROID — two artifacts carrying the same
	// classes. Keep exactly one (the root, which selects the Android variant):
	implementation(libs.okhttp.zstd) {
		exclude(group = "com.squareup.zstd")
	}
	// Explicit codecs used by those modules (safe to state even if transitive):
	// zstd-kmp-okio must be >= 0.4.0 — 0.3.0 ships .so files failing the 16 KB ELF
	// alignment check (APK install failure on newer devices).
	implementation(libs.brotli.dec)
	implementation(libs.zstd.kmp.okio)
	implementation(libs.kotlinx.coroutines.android)
	// Patched serialization-core (root task patchSerializationCore): gives
	// GeneratedSerializer.typeParametersSerializers() a concrete default body so
	// R8-shrunk extension serializers that lost the method still decode.
	// See root build.gradle for details; the core module is excluded from the
	// three artifacts below and replaced by the patched jar.
	val patchedSerializationCore =
		files(rootProject.layout.buildDirectory.file("patched/kotlinx-serialization-core-patched.jar"))
	patchedSerializationCore.builtBy(rootProject.tasks.named("patchSerializationCore"))
	implementation(libs.kotlinx.serialization.json) {
		exclude(group = "org.jetbrains.kotlinx", module = "kotlinx-serialization-core-jvm")
		exclude(group = "org.jetbrains.kotlinx", module = "kotlinx-serialization-core")
	}
	// Keiyoushi's host-runtime bundle (compileOnly in extensions): json-okio is the
	// filter-cache codec (missing class = NoClassDefFoundError crash in the
	// uncaught background filter fetch), protobuf + QuickJS are used by some
	// sources, jspecify annotates jsoup API signatures.
	implementation(libs.kotlinx.serialization.json.okio) {
		exclude(group = "org.jetbrains.kotlinx", module = "kotlinx-serialization-core-jvm")
		exclude(group = "org.jetbrains.kotlinx", module = "kotlinx-serialization-core")
	}
	implementation(libs.kotlinx.serialization.protobuf) {
		exclude(group = "org.jetbrains.kotlinx", module = "kotlinx-serialization-core-jvm")
		exclude(group = "org.jetbrains.kotlinx", module = "kotlinx-serialization-core")
	}
	implementation(patchedSerializationCore)
	implementation(libs.jspecify)
	implementation(libs.quickjs.android)
	implementation(libs.jsoup)
	// rx.Observable — the extensions-lib 1.4 era fetch* API (Mihon bundles 1.3.8)
	implementation(libs.rxjava)
	implementation(libs.rxandroid)
	// uy.kohesive.injekt DI surface used by extensions (`by injectLazy()`)
	implementation(libs.injekt.core)
	// androidx.preference for ConfigurableSource: compileOnly — the app already
	// packages the real androidx.preference library, which extensions resolve
	// against at runtime (the stub classes must NOT be packaged here or they
	// would duplicate the real ones).
	compileOnly(libs.androidx.preference)
}
