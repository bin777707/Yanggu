@file:Suppress("unused", "UNUSED_PARAMETER")

package android.content.pm

open class PackageInfo {
    @JvmField var packageName: String = ""
    @JvmField var versionName: String? = null
    @JvmField var versionCode: Int = 0
    @JvmField var longVersionCode: Long = 0
    @JvmField var applicationInfo: ApplicationInfo? = null
    @JvmField var signingInfo: SigningInfo? = null
    @JvmField var reqFeatures: Array<FeatureInfo>? = null
    @JvmField var signatures: Array<Signature>? = null
}

class FeatureInfo {
    @JvmField var name: String? = null
}

open class ApplicationInfo {
    @JvmField var sourceDir: String = ""
    @JvmField var flags: Int = 0
    @JvmField var splitPublicSourceDirs: Array<String>? = null
    @JvmField var publicSourceDir: String = ""
    @JvmField var splitSourceDirs: Array<String>? = null
    @JvmField var packageName: String = ""
    @JvmField var metaData: android.os.Bundle? = null

    companion object {
        const val FLAG_DEBUGGABLE = 0x00000002
    }
}

class Signature(private val data: ByteArray = ByteArray(0)) {
    fun toByteArray(): ByteArray = data
}

class SigningInfo {
    fun hasMultipleSigners(): Boolean = false
    val apkContentsSigners: Array<Signature>? = emptyArray()
    val signingCertificateHistory: Array<Signature>? = emptyArray()
}

abstract class PackageManager {
    abstract fun getPackageArchiveInfo(archiveFilePath: String, flags: Int): PackageInfo?
    abstract fun getPackageInfo(packageName: String, flags: Int): PackageInfo
    abstract fun getApplicationInfo(packageName: String, flags: Int): ApplicationInfo

    open class NameNotFoundException : Exception()

    companion object {
        const val GET_META_DATA = 0x00000080
        const val GET_SIGNATURES = 0x00000040
        const val GET_CONFIGURATIONS = 0x00000040
        const val GET_SIGNING_CERTIFICATES = 0x08000000
        const val MATCH_UNINSTALLED_PACKAGES = 0x00002000
    }
}
