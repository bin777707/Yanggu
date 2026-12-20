@file:Suppress("unused", "UNUSED_PARAMETER")

package app.aether.parsers.network

import okhttp3.Response

object CloudFlareHelper {
    const val PROTECTION_NOT_DETECTED: Int = 0
    const val PROTECTION_CAPTCHA: Int = 1
    const val PROTECTION_BLOCKED: Int = 2

    fun checkResponseForProtection(response: Response): Int = PROTECTION_NOT_DETECTED
}
