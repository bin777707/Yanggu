@file:Suppress("unused", "UNUSED_PARAMETER")

package android.net

class Uri private constructor() {
    override fun toString(): String = ""
    fun getScheme(): String? = null
    fun getPath(): String? = null

    companion object {
        @JvmStatic
        fun parse(uriString: String): Uri = Uri()
    }
}
