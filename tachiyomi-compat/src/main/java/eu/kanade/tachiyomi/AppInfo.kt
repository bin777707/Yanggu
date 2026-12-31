package eu.kanade.tachiyomi

/*
 * Host-provided AppInfo for the Tachiyomi extension ABI (extensions embed it in
 * user agents and diagnostics). The Aether registry fills the values at startup.
 */

object AppInfo {
    @Volatile
    @JvmStatic
    var versionName: String = "0.0.0"

    @Volatile
    @JvmStatic
    var versionCode: Int = 0

    @Volatile
    @JvmStatic
    var debug: Boolean = false
}
