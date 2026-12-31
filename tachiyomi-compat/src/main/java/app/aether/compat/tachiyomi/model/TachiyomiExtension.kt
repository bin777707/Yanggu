package app.aether.compat.tachiyomi.model

/*
 * Loaded/not-loaded extension states for the Tachiyomi compatibility runtime.
 */

import eu.kanade.tachiyomi.source.Source
import java.io.File

sealed class TachiyomiExtension {
    abstract val pkgName: String
    abstract val name: String
    abstract val versionName: String
    abstract val versionCode: Int
    abstract val signatures: List<String>
}

data class LoadedExtension(
    override val pkgName: String,
    override val name: String,
    override val versionName: String,
    override val versionCode: Int,
    val libVersion: Double,
    val lang: String,
    /** 0 = safe, 1 = mixed, 2 = nsfw */
    val contentWarning: Int,
    val sources: List<Source>,
    override val signatures: List<String>,
    val apkFile: File,
    /** Entry classes that failed to instantiate; kept for diagnostics. */
    val rejections: List<String> = emptyList(),
) : TachiyomiExtension()

data class NotLoadedExtension(
    override val pkgName: String,
    override val name: String,
    override val versionName: String,
    override val versionCode: Int,
    override val signatures: List<String>,
    val reason: String,
) : TachiyomiExtension()
