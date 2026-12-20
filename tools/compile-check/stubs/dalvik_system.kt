@file:Suppress("unused", "UNUSED_PARAMETER")

package dalvik.system

open class PathClassLoader(
    dexPath: String,
    librarySearchPath: String?,
    parent: java.lang.ClassLoader?,
) : java.lang.ClassLoader(parent) {
    override fun loadClass(name: String?, resolve: Boolean): Class<*> = super.loadClass(name, resolve)
}

open class DelegateLastClassLoader(
    dexPath: String,
    librarySearchPath: String?,
    parent: java.lang.ClassLoader?,
) : PathClassLoader(dexPath, librarySearchPath, parent)
