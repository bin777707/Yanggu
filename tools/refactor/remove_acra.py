"""Remove ACRA crash reporting from the Aether source tree.

Each replacement must match exactly once; the script aborts otherwise.
Run from the project root: python3 tools/refactor/remove_acra.py
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
K = "app/src/main/kotlin/app/aether/"


def load(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


def save(rel, text):
    with open(os.path.join(ROOT, rel), "w", encoding="utf-8", newline="") as f:
        f.write(text)
    print("edited", rel)


def edit(rel, pairs):
    text = load(rel)
    for old, new in pairs:
        n = text.count(old)
        if n != 1:
            sys.exit(f"{rel}: expected 1 match, got {n}: {old[:60]!r}")
        text = text.replace(old, new)
    save(rel, text)


def cut_between(rel, start_marker, end_marker, replacement=""):
    """Remove text from start_marker (inclusive) up to end_marker (exclusive)."""
    text = load(rel)
    i = text.count(start_marker)
    j = text.count(end_marker)
    if i != 1 or j != 1:
        sys.exit(f"{rel}: markers matched {i}/{j}")
    a = text.index(start_marker)
    b = text.index(end_marker)
    if b <= a:
        sys.exit(f"{rel}: bad marker order")
    save(rel, text[:a] + replacement + text[b:])


def delete(rel):
    os.remove(os.path.join(ROOT, rel))
    print("deleted", rel)


# --- Files that exist only for ACRA -------------------------------------
delete(K + "core/util/AcraCoroutineErrorHandler.kt")
delete(K + "core/util/AcraScreenLogger.kt")

# --- BaseApp: no ACRA init, no custom data, no attachBaseContext hook -----
rel = K + "core/BaseApp.kt"
edit(rel, [
    ("import org.acra.ACRA\nimport org.acra.ReportField\nimport org.acra.config.dialog\nimport org.acra.data.StringFormat\nimport org.acra.ktx.initAcra\n", ""),
    ("import org.conscrypt.Conscrypt\n", "import org.conscrypt.Conscrypt\n"),
    ("import app.aether.BuildConfig\nimport app.aether.R\n", ""),
    ("import app.aether.core.os.RomCompat\n", ""),
    ("import app.aether.parsers.util.suspendlazy.getOrNull\n", ""),
    ("\t\tif (ACRA.isACRASenderServiceProcess()) {\n\t\t\treturn\n\t\t}\n\t\tAppCompatDelegate", "\t\tAppCompatDelegate"),
    ("\t\tprocessLifecycleScope.launch {\n\t\t\tACRA.errorReporter.putCustomData(\"isOriginalApp\", appValidator.isOriginalApp.getOrNull().toString())\n\t\t\tACRA.errorReporter.putCustomData(\"isMiui\", RomCompat.isMiui.getOrNull().toString())\n\t\t}\n", ""),
])
cut_between(rel, "\toverride fun attachBaseContext(base: Context) {", "\t@WorkerThread\n")
edit(rel, [("import android.content.Context\n", "")]) if "Context" not in load(rel).replace("import android.content.Context\n", "") else None

# --- Coroutines: the process scope no longer routes errors to ACRA -------
edit(K + "core/util/ext/Coroutines.kt", [
    ("import app.aether.core.util.AcraCoroutineErrorHandler\n", ""),
    ("get() = ProcessLifecycleOwner.get().lifecycleScope + AcraCoroutineErrorHandler()",
     "get() = ProcessLifecycleOwner.get().lifecycleScope"),
])

# --- Throwable.report: keep the call sites, drop the upload -------------
edit(K + "core/util/ext/Throwable.kt", [
    ("import org.acra.ktx.sendSilentlyWithAcra\nimport org.acra.ktx.sendWithAcra\n", ""),
    ("fun Throwable.report(silent: Boolean = false) {\n    val exception = CaughtException(this)\n    if (!silent) {\n        exception.sendWithAcra()\n    } else if (!BuildConfig.DEBUG) {\n        exception.sendSilentlyWithAcra()\n    }\n}",
     "/**\n * Crash reporting has been removed. Errors are only printed in debug builds; nothing is sent anywhere.\n */\nfun Throwable.report(silent: Boolean = false) {\n    if (BuildConfig.DEBUG && !silent) {\n        printStackTrace()\n    }\n}"),
])

# --- AppProtectHelper: the crash dialog no longer exists -----------------
edit(K + "main/ui/protect/AppProtectHelper.kt", [
    ("import org.acra.dialog.CrashReportDialog\n", ""),
    ("activity !is ProtectActivity && activity !is CrashReportDialog)", "activity !is ProtectActivity)"),
])

# --- AppModule: drop the screen logger from the lifecycle callback set ---
edit(K + "core/AppModule.kt", [
    ("import app.aether.core.util.AcraScreenLogger\n", ""),
    ("\t\t\tacraScreenLogger: AcraScreenLogger,\n", ""),
    ("\t\t\tacraScreenLogger,\n", ""),
])

# --- Build files, version catalog, ProGuard ------------------------------
edit("app/build.gradle", [
    ("\timplementation libs.acra.http\n\timplementation libs.acra.dialog\n", ""),
])
edit("gradle/libs.versions.toml", [
    ('acra = "5.13.1"\n', ""),
    ('acra-dialog = { module = "ch.acra:acra-dialog", version.ref = "acra" }\n', ""),
    ('acra-http = { module = "ch.acra:acra-http", version.ref = "acra" }\n', ""),
])
edit("app/proguard-rules.pro", [
    ("-keep class org.acra.security.NoKeyStoreFactory { *; }\n", ""),
    ("-keep class org.acra.config.DefaultRetryPolicy { *; }\n", ""),
    ("-keep class org.acra.attachment.DefaultAttachmentProvider { *; }\n", ""),
    ("-keep class org.acra.sender.JobSenderService\n", ""),
])
print("ACRA removal done")
