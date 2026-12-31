package app.aether.compat.tachiyomi

/*
 * Adapted from Mihon (Apache-2.0) app/src/main/java/mihon/data/dalvik/
 * DelegateLastClassLoaderCompat.kt. Class lookup order: boot class loader, then the
 * extension's own dex, then the parent (host) — so extension-bundled helper code wins
 * while Tachiyomi ABI classes resolve to the host.
 */

import android.os.Build
import dalvik.system.DelegateLastClassLoader
import dalvik.system.PathClassLoader

@Suppress("FunctionName")
fun DelegateLastClassLoaderCompat(
    dexPath: String,
    librarySearchPath: String?,
    parent: ClassLoader,
): ClassLoader {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        DelegateLastClassLoader(dexPath, librarySearchPath, parent)
    } else {
        DelegateLastPathClassLoader(dexPath, librarySearchPath, parent)
    }
}

/**
 * A [PathClassLoader] that looks up classes like [DelegateLastClassLoader]: the boot
 * class loader first, then its own dex path, then the parent.
 */
private class DelegateLastPathClassLoader(
    dexPath: String,
    librarySearchPath: String?,
    parent: ClassLoader,
) : PathClassLoader(dexPath, librarySearchPath, parent) {

    private val bootClassLoader: ClassLoader? = Any::class.java.classLoader

    override fun loadClass(name: String?, resolve: Boolean): Class<*> {
        findLoadedClass(name)?.let { return it }

        // 1. boot class loader (java.* / android.* resolve here)
        if (bootClassLoader != null) {
            try {
                return bootClassLoader.loadClass(name)
            } catch (_: ClassNotFoundException) {
            }
        }

        // 2. the extension's own dex
        try {
            return findClass(name)
        } catch (_: ClassNotFoundException) {
        }

        // 3. the host application class loader (Tachiyomi ABI classes)
        return parent.loadClass(name)
    }

    override fun getResource(name: String?): java.net.URL? {
        return bootClassLoader?.getResource(name)
            ?: super.getResource(name)
    }
}
