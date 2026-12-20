@file:Suppress("unused", "UNUSED_PARAMETER")

package android.os

open class Bundle {
    open fun getString(key: String): String? = null
    open fun getString(key: String, defaultValue: String): String = defaultValue
    open fun getInt(key: String): Int = 0
    open fun getInt(key: String, defaultValue: Int): Int = defaultValue
    open fun getFloat(key: String, defaultValue: Float): Float = defaultValue
    open fun getBoolean(key: String): Boolean = false
    open fun getBoolean(key: String, defaultValue: Boolean): Boolean = defaultValue
    open fun getLong(key: String): Long = 0
    open fun getLong(key: String, defaultValue: Long): Long = defaultValue
    open fun containsKey(key: String): Boolean = false
    open fun keySet(): Set<String> = emptySet()
}

object Build {
    @JvmField val VERSION: Version = Version()
    const val VERSION_CODES_FOO = 0

    class Version {
        @JvmField var SDK_INT: Int = 0
        @JvmField var RELEASE: String = ""
    }

    object VERSION_CODES {
        const val O = 26
        const val O_MR1 = 27
        const val P = 28
        const val Q = 29
        const val R = 30
    }
}

object SystemClock {
    @JvmStatic
    fun elapsedRealtime(): Long = 0

    @JvmStatic
    fun uptimeMillis(): Long = 0
}
