-optimizationpasses 8
-dontobfuscate
-assumenosideeffects class kotlin.jvm.internal.Intrinsics {
	public static void checkExpressionValueIsNotNull(...);
	public static void checkNotNullExpressionValue(...);
	public static void checkReturnedValueIsNotNull(...);
	public static void checkFieldIsNotNull(...);
	public static void checkParameterIsNotNull(...);
	public static void checkNotNullParameter(...);
}

-dontwarn okhttp3.internal.platform.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn com.google.j2objc.annotations.**
-dontwarn coil3.PlatformContext

-keep class app.aether.settings.NotificationSettingsLegacyFragment
-keep class app.aether.settings.about.changelog.ChangelogFragment

-keep class app.aether.core.exceptions.* { *; }
-keep class app.aether.core.prefs.ScreenshotsPolicy { *; }
-keep class app.aether.backups.ui.periodical.PeriodicalBackupSettingsFragment { *; }
-keep class org.jsoup.parser.Tag
-keep class org.jsoup.internal.StringUtil

# ---- Tachiyomi extension host + its settings UI -----------------------------
# The settings pages are instantiated reflectively (preference android:fragment
# / pref.fragment class-name strings) — like the fragments kept above, they must
# survive shrinking or every entry point crashes with ClassNotFoundException.
-keep class app.aether.settings.tachiyomi.** { *; }
# The extension host surface: extension APKs link against these classes at
# runtime (by name, through DelegateLastClassLoader), so the whole ABI must be
# preserved as-is. R8 cannot see that usage: without these rules it strips
# e.g. kotlin.LazyKt and every plugin fails with
# "Failed resolution of: Lkotlin/LazyKt;".
-keep class app.aether.compat.tachiyomi.** { *; }
-keep class eu.kanade.tachiyomi.** { *; }
-keep class tachiyomi.core.** { *; }
-keep class mihon.core.** { *; }
-keep class kotlin.** { *; }
-keep class kotlinx.** { *; }
-keep class okhttp3.** { *; }
-keep class okio.** { *; }
# Extensions call com.squareup.zstd.okio.OkioZstd by name (filter cache) and
# zstd-kmp binds JNI classes by name — never rename/strip these.
-keep class com.squareup.zstd.** { *; }
# Extension-referenced host runtime classes (annotations + QuickJS JNI):
-keep class org.jspecify.** { *; }
-keep class com.github.zhanghai.** { *; }
-keep class org.jsoup.** { *; }
# rx / injekt are part of the extensions' runtime classpath surface.
-keep class rx.** { *; }
-keep class uy.kohesive.injekt.** { *; }

