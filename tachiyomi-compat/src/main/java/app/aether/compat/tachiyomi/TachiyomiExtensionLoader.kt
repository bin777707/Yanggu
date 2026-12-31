package app.aether.compat.tachiyomi

/*
 * Private-extension install/load pipeline for Tachiyomi extension APKs, adapted from
 * Mihon (Apache-2.0) ExtensionLoader.kt. Extensions are stored as read-only ".ext"
 * files inside the app's private data dir (the "install into the app, like
 * LeviLauncher" model) and loaded with DelegateLastClassLoaderCompat — never
 * installed as system packages.
 */

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import app.aether.compat.tachiyomi.model.LoadedExtension
import app.aether.compat.tachiyomi.model.NotLoadedExtension
import app.aether.compat.tachiyomi.model.TachiyomiExtension
import eu.kanade.tachiyomi.source.Source
import eu.kanade.tachiyomi.source.SourceFactory
import java.io.File
import java.io.IOException
import java.security.MessageDigest

object TachiyomiExtensionLoader {

    const val EXTENSION_FEATURE = "tachiyomi.extension"

    /** Package-name rule shared by all official / Keiyoushi Tachiyomi extensions. */
    const val EXTENSION_PACKAGE_PREFIX = "eu.kanade.tachiyomi.extension."
    const val METADATA_SOURCE_CLASS = "tachiyomi.extension.class"
    const val METADATA_SOURCE_FACTORY = "tachiyomi.extension.factory"
    const val METADATA_NAME = "tachiyomix.name"
    const val METADATA_EXTENSION_LIB = "tachiyomix.extensionLib"
    const val METADATA_CONTENT_WARNING = "tachiyomix.contentWarning"
    const val METADATA_NSFW = "tachiyomi.extension.nsfw"

    /** extensions-lib versions understood by this loader (both API eras). */
    val SUPPORTED_LIB_VERSIONS = listOf(1.3, 1.4, 1.5, 1.6)

    private const val PRIVATE_EXTENSION_EXTENSION = "ext"

    @Suppress("DEPRECATION")
    private val PACKAGE_FLAGS = PackageManager.GET_CONFIGURATIONS or
        PackageManager.GET_META_DATA or
        PackageManager.GET_SIGNATURES or
        (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            0
        })

    fun getPrivateExtensionDir(context: Context): File = File(context.filesDir, "exts")

    /**
     * Installs an extension APK file into the app's private storage. The file is
     * written and then marked READ-ONLY before it is ever loaded (required by
     * Android 14+ dynamic code loading rules).
     */
    fun installPrivateExtensionFile(context: Context, file: File, extension: PackageInfo) {
        check(isPackageAnExtension(extension)) { "${extension.packageName} isn't an extension" }
        val target = File(getPrivateExtensionDir(context), "${extension.packageName}.$PRIVATE_EXTENSION_EXTENSION")
        val staged = File(target.parentFile, "${target.name}.part")
        try {
            file.copyTo(staged, overwrite = true)
            if (staged.canWrite()) {
                staged.setReadOnly()
            }
            if (target.exists()) {
                target.delete()
            }
            if (!staged.renameTo(target)) throw IOException("Unable to replace ${target.name}")
        } finally {
            staged.delete()
        }
    }

    fun uninstallPrivateExtension(context: Context, pkgName: String) {
        File(getPrivateExtensionDir(context), "$pkgName.$PRIVATE_EXTENSION_EXTENSION").delete()
    }

    fun getArchivePackageInfo(context: Context, file: File): PackageInfo? {
        return context.packageManager.getPackageArchiveInfo(file.absolutePath, PACKAGE_FLAGS)
    }

    fun isPackageAnExtension(pkgInfo: PackageInfo): Boolean {
        if (pkgInfo.reqFeatures.orEmpty().any { it.name == EXTENSION_FEATURE }) return true
        // Some package-manager builds leave reqFeatures null for archives even
        // with GET_CONFIGURATIONS (documented Android GET_CONFIGURATIONS
        // contract, known archive-path gaps) — the Tachiyomi package-name rule
        // covers every official/Keiyoushi extension as a fallback.
        return pkgInfo.packageName?.startsWith(EXTENSION_PACKAGE_PREFIX) == true
    }

    /** SHA-256 digests of the signing certificates (trust keys). */
    fun getSignatures(pkgInfo: PackageInfo): List<String> {
        val digests = ArrayList<String>()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val signingInfo = pkgInfo.signingInfo ?: return emptyList()
                val signers = if (signingInfo.hasMultipleSigners()) {
                    signingInfo.apkContentsSigners
                } else {
                    signingInfo.signingCertificateHistory
                }
                signers?.mapTo(digests) { sha256(it.toByteArray()) }
            } else {
                @Suppress("DEPRECATION")
                pkgInfo.signatures?.mapTo(digests) { sha256(it.toByteArray()) }
            }
        } catch (_: Exception) {
            return emptyList()
        }
        return digests
    }

    private fun sha256(data: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }

    /**
     * Loads all private extensions found in the app data dir.
     *
     * @param trustCheck returns true when the extension signatures are acceptable.
     * Untrusted extensions are reported as [NotLoadedExtension] and never loaded.
     */
    fun loadPrivateExtensions(
        context: Context,
        trustCheck: (pkgName: String, signatures: List<String>) -> Boolean,
    ): List<TachiyomiExtension> {
        val dir = getPrivateExtensionDir(context)
        val files = dir.listFiles()
            ?.filter { it.isFile && it.extension == PRIVATE_EXTENSION_EXTENSION }
            .orEmpty()
        return files.map { loadExtensionCatching(context, it, trustCheck) }
    }

    private fun loadExtensionCatching(
        context: Context,
        apkFile: File,
        trustCheck: (String, List<String>) -> Boolean,
    ): TachiyomiExtension {
        val pkgInfo = try {
            // Just in case, since Android 14+ requires dynamic code files to be read-only
            if (apkFile.canWrite()) apkFile.setReadOnly()
            getArchivePackageInfo(context, apkFile)?.also { it.applicationInfo?.fixBasePaths(apkFile) }
        } catch (e: Exception) {
            return NotLoadedExtension(apkFile.name, apkFile.name, "0", 0, emptyList(), e.message ?: "unreadable")
        } ?: return NotLoadedExtension(apkFile.name, apkFile.name, "0", 0, emptyList(), "Malformed")

        val pkgName = pkgInfo.packageName
        return try {
            loadExtension(context, apkFile, pkgInfo, trustCheck)
        } catch (e: Throwable) {
            NotLoadedExtension(
                pkgName = pkgName,
                name = pkgName,
                versionName = pkgInfo.versionName.orEmpty(),
                versionCode = versionCodeOf(pkgInfo),
                signatures = getSignatures(pkgInfo),
                reason = e.message ?: e.javaClass.simpleName,
            )
        }
    }

    private fun loadExtension(
        context: Context,
        apkFile: File,
        pkgInfo: PackageInfo,
        trustCheck: (String, List<String>) -> Boolean,
    ): TachiyomiExtension {
        val pkgName = pkgInfo.packageName
        val appInfo = pkgInfo.applicationInfo
            ?: return NotLoadedExtension(pkgName, pkgName, "", 0, emptyList(), "Malformed")
        val metaData = appInfo.metaData
            ?: return NotLoadedExtension(pkgName, pkgName, "", 0, emptyList(), "Malformed")

        val extName = metaData.getString(METADATA_NAME) ?: pkgName
        val versionName = pkgInfo.versionName
        val versionCode = versionCodeOf(pkgInfo)
        val signatures = getSignatures(pkgInfo)

        if (versionName.isNullOrEmpty()) {
            return NotLoadedExtension(pkgName, extName, "", versionCode, signatures, "Malformed")
        }

        // lib version: explicit meta (1.5+/tachiyomix), else inferred from versionName ("1.4.x").
        // The manifest stores "1.6" as a float resource: 1.6f.toDouble() is
        // 1.600000023841858, so round to one decimal before comparing — otherwise
        // every modern extension fails the exact match below ("Unsupported lib version").
        val libVersion = (
            metaData.getString(METADATA_EXTENSION_LIB)?.trim()?.toDoubleOrNull()
                ?: metaData.getFloat(METADATA_EXTENSION_LIB, 0f).takeUnless { it == 0f }?.toDouble()
                ?: versionName.split('.').let { parts ->
                    if (parts.size >= 2) "${parts[0]}.${parts[1]}".toDoubleOrNull() else null
                }
            )?.let { Math.round(it * 10.0) / 10.0 }
        if (libVersion == null || libVersion !in SUPPORTED_LIB_VERSIONS) {
            return NotLoadedExtension(
                pkgName, extName, versionName, versionCode, signatures,
                "Unsupported lib version $libVersion",
            )
        }

        if (signatures.isEmpty()) {
            return NotLoadedExtension(pkgName, extName, versionName, versionCode, signatures, "Unsigned")
        }
        if (!trustCheck(pkgName, signatures)) {
            return NotLoadedExtension(pkgName, extName, versionName, versionCode, signatures, "Untrusted")
        }

        val classLoader = DelegateLastClassLoaderCompat(appInfo.sourceDir, null, context.classLoader)

        val sourceClasses = metaData.getString(METADATA_SOURCE_CLASS)
        if (sourceClasses.isNullOrBlank()) {
            return NotLoadedExtension(pkgName, extName, versionName, versionCode, signatures, "Missing source class")
        }

        val sources = ArrayList<Source>()
        val rejections = ArrayList<String>()
        for (entry in sourceClasses.split(";")) {
            val sourceClass = entry.trim()
            if (sourceClass.isEmpty()) continue
            val fqn = if (sourceClass.startsWith(".")) pkgName + sourceClass else sourceClass
            try {
                when (val obj = Class.forName(fqn, false, classLoader).getDeclaredConstructor().newInstance()) {
                    is Source -> sources.add(obj)
                    is SourceFactory -> obj.createSources().forEach { created ->
                        if (created is Source) sources.add(created)
                        else rejections.add("$fqn: factory returned ${created.javaClass.name}")
                    }
                    else -> rejections.add("$fqn: unknown source class type")
                }
            } catch (e: Throwable) {
                // Keep loading the remaining entries; one bad class must not kill the package.
                rejections.add("$fqn: ${e.message ?: e.javaClass.simpleName}")
            }
        }
        if (sources.isEmpty()) {
            return NotLoadedExtension(
                pkgName, extName, versionName, versionCode, signatures,
                "No usable sources (${rejections.joinToString("; ")})",
            )
        }

        val contentWarning = when (metaData.getInt(METADATA_CONTENT_WARNING, -1)) {
            1 -> 1 // mixed
            2 -> 2 // nsfw
            else -> if (metaData.getInt(METADATA_NSFW, 0) != 0) 2 else 0
        }

        return LoadedExtension(
            pkgName = pkgName,
            name = extName,
            versionName = versionName,
            versionCode = versionCode,
            libVersion = libVersion,
            lang = sources.map { it.lang }.toSet().singleOrNull() ?: "all",
            contentWarning = contentWarning,
            sources = sources,
            signatures = signatures,
            apkFile = apkFile,
            rejections = rejections,
        )
    }

    private fun versionCodeOf(pkgInfo: PackageInfo): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkgInfo.longVersionCode.toInt()
        } else {
            @Suppress("DEPRECATION")
            pkgInfo.versionCode
        }
    }

    /** Android 13+ getPackageArchiveInfo doesn't fill sourceDir; fix it for dex/assets. */
    private fun ApplicationInfo.fixBasePaths(apkFile: File) {
        if (sourceDir == null) sourceDir = apkFile.absolutePath
        if (publicSourceDir == null) publicSourceDir = apkFile.absolutePath
    }
}
