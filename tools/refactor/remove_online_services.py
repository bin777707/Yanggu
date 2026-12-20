"""Remove online services from the Aether source tree:
tracker login (AniList, Kitsu, MAL, Shikimori), Discord RPC, sync (SyncController, sync
accounts, sync adapters, sync settings), and the online stats switch (stats_on).

Local new-chapter tracking (app.aether.tracker) and local reading statistics are kept.
Every replacement must match the expected number of times; the script aborts otherwise.
Run from the project root: python3 tools/refactor/remove_online_services.py
"""
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
K = "app/src/main/kotlin/app/aether/"
RES = "app/src/main/res/"
MANIFEST = "app/src/main/AndroidManifest.xml"


def path(rel):
    return os.path.join(ROOT, rel)


def load(rel):
    with open(path(rel), encoding="utf-8") as f:
        return f.read()


def save(rel, text):
    with open(path(rel), "w", encoding="utf-8", newline="") as f:
        f.write(text)


def rep(rel, old, new="", count=1):
    text = load(rel)
    n = text.count(old)
    if n != count:
        sys.exit(f"{rel}: expected {count} match(es), got {n}: {old[:70]!r}")
    save(rel, text.replace(old, new))


def rx(rel, pattern, new="", count=1):
    text = load(rel)
    out, n = re.subn(pattern, lambda m: new, text, flags=re.S)
    if n != count:
        sys.exit(f"{rel}: regex expected {count} match(es), got {n}: {pattern[:70]!r}")
    save(rel, out)


def rm_lines(rel, needle, count=1):
    """Remove every full line that contains `needle`."""
    lines = load(rel).splitlines(keepends=True)
    kept = [l for l in lines if needle not in l]
    removed = len(lines) - len(kept)
    if removed != count:
        sys.exit(f"{rel}: line {needle[:60]!r} removed {removed}, expected {count}")
    save(rel, "".join(kept))


def xml_remove(rel, marker):
    """Remove the XML element whose opening tag contains `marker` (must occur once)."""
    text = load(rel)
    if text.count(marker) != 1:
        sys.exit(f"{rel}: marker {marker!r} count {text.count(marker)}")
    i = text.index(marker)
    start = text.rfind("<", 0, i)
    tag = re.match(r"<([\w.]+)", text[start:]).group(1)
    gt = text.index(">", i)
    if text[gt - 1] == "/":
        end = gt + 1
    else:
        close = f"</{tag}>"
        end = text.index(close, gt) + len(close)
    ls = text.rfind("\n", 0, start) + 1
    if text[ls:start].strip() == "":
        start = ls
    if end < len(text) and text[end] == "\n":
        end += 1
    save(rel, text[:start] + text[end:])


def delete_file(rel):
    os.remove(path(rel))


def delete_dir(rel):
    shutil.rmtree(path(rel))


# ---------------------------------------------------------------- deletions
for d in [
    K + "scrobbling",
    K + "sync",
    K + "settings/discord",
    K + "details/ui/scrobbling",
]:
    delete_dir(d)
for f in [
    K + "settings/SyncSettingsFragment.kt",
    K + "backups/data/model/ScrobblingBackup.kt",
    K + "core/exceptions/SyncApiException.kt",
]:
    delete_file(f)
for f in [
    "authenticator_sync.xml", "sync_favourites.xml", "sync_history.xml",
    "pref_sync.xml", "pref_sync_header.xml", "pref_discord.xml",
    "activity_sync_auth.xml", "activity_kitsu_auth.xml", "activity_scrobbler_config.xml",
    "item_scrobbling_info.xml", "item_scrobbling_manga.xml", "sheet_scrobbling.xml",
    "sheet_scrobbling_selector.xml", "opt_scrobbling.xml",
]:
    for sub in ["xml", "layout", "menu"]:
        p = os.path.join(RES, sub, f)
        if os.path.exists(path(p)):
            delete_file(p)
            print("deleted", p)

# ------------------------------------------------------------- manifest
for marker in [
    'android:name="app.aether.sync.ui.SyncAuthActivity"',
    'android:name="app.aether.scrobbling.common.ui.config.ScrobblerConfigActivity"',
    'android:name="app.aether.scrobbling.kitsu.ui.KitsuAuthActivity"',
    'android:name="app.aether.scrobbling.discord.ui.DiscordAuthActivity"',
    'android:name="app.aether.sync.ui.SyncAuthenticatorService"',
    'android:name="app.aether.sync.ui.favourites.FavouritesSyncService"',
    'android:name="app.aether.sync.ui.history.HistorySyncService"',
    'android:name="app.aether.sync.ui.favourites.FavouritesSyncProvider"',
    'android:name="app.aether.sync.ui.history.HistorySyncProvider"',
]:
    xml_remove(MANIFEST, marker)
rm_lines(MANIFEST, 'android:host="sync-settings"')
for perm in ["AUTHENTICATE_ACCOUNTS", "READ_SYNC_STATS", "READ_SYNC_SETTINGS", "WRITE_SYNC_SETTINGS"]:
    rm_lines(MANIFEST, f"android.permission.{perm}")

# ------------------------------------------------------------- database
DB = K + "core/db/MangaDatabase.kt"
rep(DB, "import app.aether.scrobbling.common.data.ScrobblingDao\n", "")
rep(DB, "import app.aether.scrobbling.common.data.ScrobblingEntity\n", "")
rep(DB, "BookmarkEntity::class, ScrobblingEntity::class,\n", "BookmarkEntity::class,\n")
rep(DB, "\tabstract fun getScrobblingDao(): ScrobblingDao\n\n", "")
rep(DB, "const val DATABASE_VERSION = 27", "const val DATABASE_VERSION = 28")
rep(DB, "import app.aether.core.db.migrations.Migration26To27\n",
    "import app.aether.core.db.migrations.Migration26To27\nimport app.aether.core.db.migrations.Migration27To28\n")
rep(DB, "\tMigration26To27(),\n", "\tMigration26To27(),\n\tMigration27To28(),\n")
save(K + "core/db/migrations/Migration27To28.kt", """package app.aether.core.db.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

class Migration27To28 : Migration(27, 28) {

\toverride fun migrate(db: SupportSQLiteDatabase) {
\t\tdb.execSQL("DROP TABLE IF EXISTS `scrobblings`")
\t}
}
""")
rep(K + "core/db/dao/MangaDao.kt",
    "\t\t\tAND NOT EXISTS(SELECT * FROM scrobblings WHERE scrobblings.manga_id == manga.manga_id)\n", "")

# ------------------------------------------------------------- backups
BR = K + "backups/data/BackupRepository.kt"
rep(BR, "import app.aether.backups.data.model.ScrobblingBackup\n", "")
rx(BR, r"                BackupSection\.SCROBBLING -> output\.writeJsonArray\(.*?\n                \)\n\n")
rx(BR, r"                    BackupSection\.SCROBBLING -> input\.readJsonArray.*?\n                    \}\n\n")
rm_lines(K + "backups/domain/BackupSection.kt", 'SCROBBLING("scrobbling"),')
rm_lines(K + "backups/ui/restore/BackupSectionModel.kt", "BackupSection.SCROBBLING -> R.string.tracking")

# ------------------------------------------------------------- stats switch
rx(K + "core/prefs/AppSettings.kt", r"\tval isStatsEnabled: Boolean\n\t\tget\(\) = prefs\.getBoolean\(KEY_STATS_ENABLED, false\)\n\n")
rm_lines(K + "core/prefs/AppSettings.kt", 'const val KEY_STATS_ENABLED = ')
rx(K + "stats/domain/StatsCollector.kt", r"\t\tif \(!settings\.isStatsEnabled\) \{\n\t\t\treturn\n\t\t\}\n")
rx(K + "details/domain/ReadingTimeUseCase.kt",
   r"\t\tvar time = if \(settings\.isStatsEnabled\) \{\n.*?\n\t\t\}\n",
   "\t\tvar time = TimeUnit.MILLISECONDS.toSeconds(statsRepository.getTimePerPage(mangaId)).toInt()\n")
rx(K + "history/ui/HistoryListViewModel.kt",
   r"\tval isStatsEnabled = settings\.observeAsStateFlow\(.*?\n\t\)\n",
   "\tval isStatsEnabled = MutableStateFlow(true)\n")
rx(K + "stats/data/StatsRepository.kt",
   r"\tfun observeHasStats.*?\.distinctUntilChanged\(\)\n",
   "\tfun observeHasStats(mangaId: Long): Flow<Boolean> = db.getStatsDao().observeRowCount(mangaId).map { it > 0 }.distinctUntilChanged()\n")

# ------------------------------------------------------------- tracker login
AS = K + "core/prefs/AppSettings.kt"
for c in ["KEY_SHIKIMORI", "KEY_ANILIST", "KEY_MAL", "KEY_KITSU"]:
    rm_lines(AS, f"const val {c} = ")
rm_lines(AS, 'const val KEY_SYNC = ')
rm_lines(AS, 'const val KEY_SYNC_SETTINGS = ')
rx(AS, r"\tval isDiscordRpcEnabled.*?KEY_DISCORD_TOKEN, value\?\.nullIfEmpty\(\)\) \}\n\n")
rm_lines(AS, "const val KEY_DISCORD_RPC = ")
rm_lines(AS, "const val KEY_DISCORD_RPC_SKIP_NSFW = ")
rm_lines(AS, "const val KEY_DISCORD_TOKEN = ")

# Navigation / router
R = K + "core/nav/AppRouter.kt"
for imp in [
    "import android.accounts.Account\n",
    "import app.aether.details.ui.scrobbling.ScrobblingInfoSheet\n",
    "import app.aether.scrobbling.common.domain.model.ScrobblerService\n",
    "import app.aether.scrobbling.common.ui.config.ScrobblerConfigActivity\n",
    "import app.aether.scrobbling.common.ui.selector.ScrobblingSelectorSheet\n",
]:
    rep(R, imp, "")
rx(R, r"    fun openDiscordSettings\(\) \{\n.*?\n    \}\n\n")
rx(R, r"    fun openScrobblerSettings.*?\n    \}\n\n")
rx(R, r"    @CheckResult\n    fun openSystemSyncSettings.*?\n    \}\n\n")
rx(R, r"    fun showScrobblingSelectorSheet.*?\n    \}\n\n")
rx(R, r"    fun showScrobblingInfoSheet.*?\n    \}\n\n")
rx(R, r"        fun discordSettingsIntent\(context: Context\) =\n.*?\n\n")
for c in ["const val ACTION_MANAGE_DISCORD = ", "private const val ACCOUNT_KEY = ",
          "private const val ACTION_ACCOUNT_SYNC_SETTINGS = ",
          "private const val EXTRA_SHOW_FRAGMENT_ARGUMENTS = "]:
    rm_lines(R, c)

# Settings host
SA = K + "settings/SettingsActivity.kt"
rep(SA, "import app.aether.settings.discord.DiscordSettingsFragment\n", "")
rm_lines(SA, "AppRouter.ACTION_MANAGE_DISCORD -> DiscordSettingsFragment()")
rm_lines(SA, "HOST_SYNC_SETTINGS -> SyncSettingsFragment()")
rm_lines(SA, 'private const val HOST_SYNC_SETTINGS = ')
SSH = K + "settings/search/SettingsSearchHelper.kt"
rep(SSH, "import app.aether.settings.discord.DiscordSettingsFragment\n", "")
rx(SSH, r"        preferenceManager\.inflateTo\(\n            result,\n            R\.xml\.pref_discord,.*?\n        \)\n")

# Welcome sheet: the sync chip goes away
WS = K + "main/ui/welcome/WelcomeSheet.kt"
rep(WS, "import android.accounts.AccountManager\n", "")
rx(WS, r"\t\t\tR\.id\.chip_sync -> \{\n.*?\n\t\t\t\}\n\n")
xml_remove(RES + "layout/sheet_welcome.xml", 'android:id="@+id/chip_sync"')

# Services settings: keep suggestions only
save(RES + "xml/pref_services.xml", """<?xml version="1.0" encoding="utf-8"?>
<PreferenceScreen
\txmlns:android="http://schemas.android.com/apk/res/android"
\txmlns:app="http://schemas.android.com/apk/res-auto"
\tandroid:title="@string/services">

\t<PreferenceScreen
\t\tandroid:fragment="app.aether.settings.SuggestionsSettingsFragment"
\t\tandroid:key="suggestions"
\t\tandroid:title="@string/suggestions" />

\t<SwitchPreferenceCompat
\t\tandroid:defaultValue="true"
\t\tandroid:key="related_manga"
\t\tandroid:summary="@string/related_manga_summary"
\t\tandroid:title="@string/related_manga" />

\t<SwitchPreferenceCompat
\t\tandroid:defaultValue="true"
\t\tandroid:key="reading_time"
\t\tandroid:summary="@string/reading_time_estimation_summary"
\t\tandroid:title="@string/reading_time_estimation" />

</PreferenceScreen>
""")
save(K + "settings/ServicesSettingsFragment.kt", """package app.aether.settings

import android.content.SharedPreferences
import android.os.Bundle
import android.view.View
import androidx.preference.Preference
import app.aether.R
import app.aether.core.prefs.AppSettings
import app.aether.core.ui.BasePreferenceFragment

class ServicesSettingsFragment : BasePreferenceFragment(R.string.services),
\tSharedPreferences.OnSharedPreferenceChangeListener {

\toverride fun onCreatePreferences(savedInstanceState: Bundle?, rootKey: String?) {
\t\taddPreferencesFromResource(R.xml.pref_services)
\t}

\toverride fun onViewCreated(view: View, savedInstanceState: Bundle?) {
\t\tsuper.onViewCreated(view, savedInstanceState)
\t\tbindSuggestionsSummary()
\t\tsettings.subscribe(this)
\t}

\toverride fun onDestroyView() {
\t\tsettings.unsubscribe(this)
\t\tsuper.onDestroyView()
\t}

\toverride fun onSharedPreferenceChanged(prefs: SharedPreferences?, key: String?) {
\t\twhen (key) {
\t\t\tAppSettings.KEY_SUGGESTIONS -> bindSuggestionsSummary()
\t\t}
\t}

\tprivate fun bindSuggestionsSummary() {
\t\tfindPreference<Preference>(AppSettings.KEY_SUGGESTIONS)?.setSummary(
\t\t\tif (settings.isSuggestionsEnabled) R.string.enabled else R.string.disabled,
\t\t)
\t}
}
""")

# Details screen
DA = K + "details/ui/DetailsActivity.kt"
for imp in [
    "import app.aether.details.ui.scrobbling.ScrobblingItemDecoration\n",
    "import app.aether.details.ui.scrobbling.ScrollingInfoAdapter\n",
    "import app.aether.scrobbling.common.domain.model.ScrobblingInfo\n",
]:
    rep(DA, imp, "")
rep(DA, "\t\tviewBinding.buttonScrobblingMore.setOnClickListener(this)\n", "")
rep(DA, "\t\tviewModel.scrobblingInfo.observe(this, ::onScrobblingInfoChanged)\n", "")
rx(DA, r"\t\t\tR\.id\.button_scrobbling_more -> \{\n.*?\n\t\t\t\}\n\n")
rx(DA, r"\tprivate fun onScrobblingInfoChanged.*?\n\t\}\n\n")

DMP = K + "details/ui/DetailsMenuProvider.kt"
rm_lines(DMP, "menu.findItem(R.id.action_scrobbling).isVisible")
rx(DMP, r"\t\t\tR\.id\.action_scrobbling -> \{\n.*?\n\t\t\t\}\n\n")

DVM = K + "details/ui/DetailsViewModel.kt"
for imp in [
    "import app.aether.scrobbling.common.domain.Scrobbler\n",
    "import app.aether.scrobbling.common.domain.model.ScrobblingInfo\n",
    "import app.aether.scrobbling.common.domain.model.ScrobblingStatus\n",
]:
    rep(DVM, imp, "")
rep(DVM, "\tprivate val scrobblers: Set<@JvmSuppressWildcards Scrobbler>,\n", "")
rx(DVM, r"\tval isScrobblingAvailable.*?(?=\tval relatedManga)")
rx(DVM, r"\tfun updateScrobbling.*?(?=\tfun removeFromHistory)")
rx(DVM, r"\n\tprivate fun getScrobbler.*?\n\t\}\n")

DI = K + "details/domain/DetailsInteractor.kt"
rep(DI, "import app.aether.scrobbling.common.domain.Scrobbler\n", "")
rep(DI, "import app.aether.scrobbling.common.domain.model.ScrobblingInfo\n", "")
rep(DI, "\tprivate val scrobblers: Set<@JvmSuppressWildcards Scrobbler>,\n", "")
rx(DI, r"\tfun observeScrobblingInfo.*?(?=\tfun observeIncognitoMode)")

# History, reader, migration
HR = K + "history/data/HistoryRepository.kt"
rep(HR, "import app.aether.scrobbling.common.domain.Scrobbler\n", "")
rep(HR, "import app.aether.scrobbling.common.domain.tryScrobble\n", "")
rep(HR, "\tprivate val scrobblers: Set<@JvmSuppressWildcards Scrobbler>,\n", "")
rep(HR, "\t\t\tscrobblers.forEach { it.tryScrobble(manga, chapterId) }\n", "")

RVM = K + "reader/ui/ReaderViewModel.kt"
rep(RVM, "import app.aether.scrobbling.discord.ui.DiscordRpc\n", "")
rep(RVM, "    private val discordRpc: DiscordRpc,\n", "")
rep(RVM, "    fun onStop() {\n        discordRpc.clearRpc()\n    }\n\n    fun onIdle() {\n        discordRpc.setIdle()\n    }\n\n", "")
rep(RVM, "            discordRpc.updateRpc(m.toManga(), newState)\n", "")
RA = K + "reader/ui/ReaderActivity.kt"
rep(RA, "    override fun onStop() {\n        super.onStop()\n        viewModel.onStop()\n    }\n\n", "")
rep(RA, "        viewModel.onIdle()\n", "")

MU = K + "alternatives/domain/MigrateUseCase.kt"
rep(MU, "import app.aether.scrobbling.common.domain.Scrobbler\n", "")
rep(MU, "import app.aether.scrobbling.common.domain.model.ScrobblingStatus\n", "")
rep(MU, "\tprivate val scrobblers: Set<@JvmSuppressWildcards Scrobbler>,\n", "")
rx(MU, r"\t\t\t// scrobbling\n.*?(?=\t\t\}\n\t\tprogressUpdateUseCase\(newManga\))")

# Exceptions and app-level wiring
rep(K + "core/util/ext/Throwable.kt", "import app.aether.core.exceptions.SyncApiException\n", "")
rep(K + "core/util/ext/Throwable.kt", "import app.aether.scrobbling.common.domain.ScrobblerAuthRequiredException\n", "")
rx(K + "core/util/ext/Throwable.kt",
   r"    is ScrobblerAuthRequiredException -> resources\.getString\(\n.*?\n    \)\n\n")
rep(K + "core/util/ext/Throwable.kt", "    is SyncApiException,\n", "")

ER = K + "core/exceptions/resolve/ExceptionResolver.kt"
rep(ER, "import app.aether.scrobbling.common.domain.ScrobblerAuthRequiredException\n", "")
rep(ER, "import app.aether.scrobbling.common.ui.ScrobblerAuthHelper\n", "")
rx(ER, r"            is ScrobblerAuthRequiredException -> \{\n.*?\n            \}\n\n")
rep(ER, "            is ScrobblerAuthRequiredException,\n", "")
rm_lines(ER, "scrobblerAuthHelperProvider", count=4)

AM = K + "core/AppModule.kt"
rep(AM, "import app.aether.sync.domain.SyncController\n", "")
rep(AM, "\t\t\tsyncController: SyncController,\n", "")
rep(AM, "\t\t\tsyncController,\n", "")

print("online services removal: static edits applied")
