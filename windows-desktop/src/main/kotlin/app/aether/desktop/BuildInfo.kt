package app.aether.desktop

/**
 * Build identity for the Windows prototype.
 *
 * The Android baseline is the r17 APK from the "Aether保留" Drive folder.
 * That folder pairs every APK with the source snapshot it was built from
 * (r15 <-> fix14, r14 <-> fix13, r9 <-> fix8, ... -- the Drive file
 * descriptions for those rounds state the tag explicitly, e.g.
 * "tag v2026.12.21-fix14"), and r17 was uploaded together with
 * Aether-source-2026-12-22-fix16.zip. So the corresponding branch/tag
 * for Aether-r17-release.apk is fix16 (tag v2026.12.22-fix16).
 *
 * The exact commit is not guesswork: the r17 APK embeds AGP's
 * META-INF/version-control-info.textproto with
 * revision 11ff04b44e66ef96d73c8414e4b5f326332bc3ec, and its signer
 * certificate (CN=Aether Test Build) was created minutes before the
 * Drive upload. The source zips in this line carry no .git directory,
 * so that embedded revision plus the fix16 pairing above is how the
 * branch/tag is identified.
 *
 * This Windows package is the next snapshot on top of that baseline,
 * hence "fix17-win1": fix17 in the Android line's numbering, plus the
 * first Windows prototype. See WINDOWS_BUILD.md at the repo root.
 */
object BuildInfo {

	const val WINDOWS_VERSION = "1.0-fix17-win1"
	const val BASE_APK_NAME = "Aether-r17-release.apk"
	const val BASE_SOURCE_ZIP = "Aether-source-2026-12-22-fix16.zip"
	const val BASE_BRANCH = "fix16"
	const val BASE_TAG = "v2026.12.22-fix16"

	/** APK META-INF/version-control-info.textproto revision. */
	const val BASE_COMMIT = "11ff04b44e66ef96d73c8414e4b5f326332bc3ec"
	const val BASE_COMMIT_SHORT = "11ff04b"

	/** app/build.gradle in the fix16 baseline. */
	const val ANDROID_APPLICATION_ID = "app.aether"
	const val ANDROID_VERSION_NAME = "1.0"
	const val ANDROID_VERSION_CODE = 1034

	const val SOURCE_ARCHIVE_NAME = "Aether-source-2026-12-26-fix17.zip"
}
