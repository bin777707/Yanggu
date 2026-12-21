"""Remove the in-app update feature (version check, APK download/install, changelog, startup check)
and the permissions/strings/constants that only it used.

Every replacement asserts its match count; the script aborts on the first mismatch.
Run from the project root: python3 tools/refactor/remove_app_update.py
"""
import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "app/src/main")
K = os.path.join(SRC, "kotlin/app/aether")


def p(rel):
    return os.path.join(ROOT, rel)


def load(rel):
    with open(p(rel), encoding="utf-8") as f:
        return f.read()


def save(rel, text):
    with open(p(rel), "w", encoding="utf-8", newline="") as f:
        f.write(text)


def rep(rel, old, new="", count=1):
    text = load(rel)
    n = text.count(old)
    if n != count:
        sys.exit(f"{rel}: expected {count} match(es), got {n}: {old[:70]!r}")
    save(rel, text.replace(old, new))


def rx(rel, pattern, new="", count=1, flags=re.S):
    text = load(rel)
    out, n = re.subn(pattern, lambda m: new, text, flags=flags)
    if n != count:
        sys.exit(f"{rel}: regex expected {count}, got {n}: {pattern[:70]!r}")
    save(rel, out)


# ------------------------------------------------------------------ 1. delete files
DELETE = [
    "kotlin/app/aether/core/github/AppUpdateRepository.kt",
    "kotlin/app/aether/core/github/AppVersion.kt",
    "kotlin/app/aether/core/github/VersionId.kt",
    "kotlin/app/aether/settings/about/AppUpdateActivity.kt",
    "kotlin/app/aether/settings/about/AppUpdateViewModel.kt",
    "kotlin/app/aether/settings/about/AboutSettingsViewModel.kt",
    "kotlin/app/aether/settings/about/changelog/ChangelogFragment.kt",
    "kotlin/app/aether/settings/about/changelog/ChangelogViewModel.kt",
    "res/layout/activity_app_update.xml",
    "res/layout/fragment_changelog.xml",
    "res/drawable/ic_app_update.xml",
]
for rel in DELETE:
    path = os.path.join(SRC, rel)
    if not os.path.exists(path):
        sys.exit(f"missing: {rel}")
    os.remove(path)
for d in [
    os.path.join(K, "core/github"),
    os.path.join(K, "settings/about/changelog"),
]:
    if os.path.isdir(d) and not os.listdir(d):
        os.rmdir(d)

# ------------------------------------------------------------------ 2. manifest
M = "app/src/main/AndroidManifest.xml"
rx(M, r'\t\t<activity\n\t\t\tandroid:name="app\.aether\.settings\.about\.AppUpdateActivity"\n[^>]*/>\n', "")
rx(M, r'\t<uses-permission\n\t\tandroid:name="android\.permission\.REQUEST_INSTALL_PACKAGES"\n\t\ttools:ignore="[^"]*" />\n', "")
rx(M, r'\t<uses-permission android:name="android\.permission\.(REQUEST_DELETE_PACKAGES|GET_ACCOUNTS|MANAGE_ACCOUNTS|USE_CREDENTIALS)" />\n', "", count=4)

# ------------------------------------------------------------------ 3. AppSettings
S = "app/src/main/kotlin/app/aether/core/prefs/AppSettings.kt"
rep(S, "\tval isUnstableUpdatesAllowed: Boolean\n\t\tget() = prefs.getBoolean(KEY_UPDATES_UNSTABLE, false)\n\n", "")
rep(S, '\t\tconst val KEY_UPDATES_UNSTABLE = "updates_unstable"\n', "")

# ------------------------------------------------------------------ 4. About screen: version only
save("app/src/main/kotlin/app/aether/settings/about/AboutSettingsFragment.kt", '''package app.aether.settings.about

import android.os.Bundle
import androidx.preference.Preference
import app.aether.BuildConfig
import app.aether.R
import app.aether.core.prefs.AppSettings
import app.aether.core.ui.BasePreferenceFragment

class AboutSettingsFragment : BasePreferenceFragment(R.string.about) {

\toverride fun onCreatePreferences(savedInstanceState: Bundle?, rootKey: String?) {
\t\taddPreferencesFromResource(R.xml.pref_about)
\t\tfindPreference<Preference>(AppSettings.KEY_APP_VERSION)?.run {
\t\t\ttitle = getString(R.string.app_version, BuildConfig.VERSION_NAME)
\t\t}
\t}
}
''')
save("app/src/main/res/xml/pref_about.xml", '''<?xml version="1.0" encoding="utf-8"?>
<PreferenceScreen
\txmlns:android="http://schemas.android.com/apk/res/android"
\tandroid:title="@string/about">

\t<Preference
\t\tandroid:key="app_version"
\t\tandroid:persistent="false"
\t\tandroid:selectable="false" />

</PreferenceScreen>
''')

# ------------------------------------------------------------------ 5. error dialog: no update button
E = "app/src/main/kotlin/app/aether/core/ui/dialog/ErrorDetailsDialog.kt"
rep(E, "\t@Inject\n\tlateinit var appUpdateRepository: AppUpdateRepository\n\n", "")
rep(E, "import app.aether.core.github.AppUpdateRepository\n", "")
rep(E, """\t\t\tif (appUpdateRepository.isUpdateAvailable) {
\t\t\t\tR.string.error_disclaimer_app_outdated
\t\t\t} else if (exception.isReportable()) {
\t\t\t\tR.string.error_disclaimer_report
\t\t\t} else {
\t\t\t\t0
\t\t\t},""", """\t\t\tif (exception.isReportable()) {
\t\t\t\tR.string.error_disclaimer_report
\t\t\t} else {
\t\t\t\t0
\t\t\t},""")
rep(E, """\t\tif (appUpdateRepository.isUpdateAvailable) {
\t\t\tbuilder.setPositiveButton(R.string.update) { _, _ ->
\t\t\t\trouter.openAppUpdate()
\t\t\t\tdismiss()
\t\t\t}
\t\t} else if (exception.isReportable()) {""", """\t\tif (exception.isReportable()) {""")

# ------------------------------------------------------------------ 6. main screen
MV = "app/src/main/kotlin/app/aether/main/ui/MainViewModel.kt"
rep(MV, "import app.aether.core.github.AppUpdateRepository\n", "")
rep(MV, "\tprivate val appUpdateRepository: AppUpdateRepository,\n", "")
rep(MV, "\tval appUpdate = appUpdateRepository.observeAvailableUpdate()\n\n", "")
rep(MV, "\t\tlaunchJob {\n\t\t\tappUpdateRepository.fetchUpdate()\n\t\t}\n", "")

MA = "app/src/main/kotlin/app/aether/main/ui/MainActivity.kt"
rep(MA, "\t\tviewModel.appUpdate.observe(this, MenuInvalidator(this))\n", "")
rep(MA, "import app.aether.core.ui.util.MenuInvalidator\n", "")

MP = "app/src/main/kotlin/app/aether/main/ui/MainMenuProvider.kt"
rep(MP, "\t\t\thasUpdate = viewModel.appUpdate.value != null,\n", "")
rep(MP, "\t\t\tonUpdate = { router.openAppUpdate() },\n", "")

AP = "app/src/main/kotlin/app/aether/account/ui/AccountPanel.kt"
rep(AP, "\tprivate val hasUpdate: Boolean,\n", "")
rep(AP, "\tprivate val onUpdate: () -> Unit,\n", "")
rep(AP, "\t\tbinding.rowUpdate.visibility = if (hasUpdate) View.VISIBLE else View.GONE\n", "")
rep(AP, """\t\tbinding.rowUpdate.setOnClickListener {
\t\t\tpopup.dismiss()
\t\t\tonUpdate()
\t\t}
""", "")

PL = "app/src/main/res/layout/popup_account_panel.xml"
rx(PL, r'\t\t<LinearLayout\n\t\t\tandroid:id="@\+id/row_update"\n.*?\t\t</LinearLayout>\n\n', "")

R_NAV = "app/src/main/kotlin/app/aether/core/nav/AppRouter.kt"
rep(R_NAV, "import app.aether.settings.about.AppUpdateActivity\n", "")
rep(R_NAV, "    fun openAppUpdate() = startActivity(AppUpdateActivity::class.java)\n", "")

# tools-only references to the deleted icon
for rel in ["app/src/main/res/layout/item_info.xml", "app/src/main/res/layout/view_tip.xml"]:
    rx(rel, r'\n\s*tools:drawableStartCompat="@drawable/ic_app_update"', "")

# ------------------------------------------------------------------ 7. constants and strings
for path in glob.glob(os.path.join(ROOT, "app/src/*/res/values*/constants.xml")):
    text = open(path, encoding="utf-8").read()
    out, n = re.subn(r'\n\s*<string name="github_updates_repo"[^>]*>[^<]*</string>', "", text)
    if n:
        open(path, "w", encoding="utf-8", newline="").write(out)

CANDIDATES = [
    "app_update_available", "check_for_updates", "allow_unstable_updates",
    "allow_unstable_updates_summary", "changelog", "changelog_summary",
    "no_update_available", "new_version_s", "error_disclaimer_app_outdated",
]
code_files = glob.glob(os.path.join(SRC, "kotlin/**/*.kt"), recursive=True)
xml_files = glob.glob(os.path.join(SRC, "res/**/*.xml"), recursive=True)
remove_keys = []
for key in CANDIDATES:
    pat = re.compile(r"R\.string\.%s\b|@string/%s\b" % (key, key))
    used = any(pat.search(open(f, encoding="utf-8").read()) for f in code_files + xml_files)
    if not used:
        remove_keys.append(key)
print("removing string keys:", remove_keys)
for path in glob.glob(os.path.join(SRC, "res/values*/strings.xml")):
    text = open(path, encoding="utf-8").read()
    for key in remove_keys:
        text = re.sub(r'\n\s*<string name="%s"[^>]*>.*?</string>' % key, "", text, count=1, flags=re.S)
    open(path, "w", encoding="utf-8", newline="").write(text)

print("app update removal: static edits applied")
