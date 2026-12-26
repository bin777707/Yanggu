# Aether project guide for follow-up work

This file is a compact handoff to avoid re-reading the full repository each round. Update the **Current handoff** section whenever changes are made.

## Project map

- Android app source: `app/src/main/kotlin/app/aether/`; resources in `app/src/main/res/`.
- Parser/source plugins and shared parser interfaces: `parsers/`.
- Image/page rendering library: `ssiv/`.
- Gradle version catalog: `gradle/libs.versions.toml`; Android app build config: `app/build.gradle`.
- Room database, schema and DAO code: `app/src/main/kotlin/app/aether/core/db/`, schemas in `app/schemas/`.
- CI build workflow: `.github/workflows/android-build.yml`.
- Account feature: `app/src/main/kotlin/app/aether/account/`; toolbar entry/panel in `main/ui/MainMenuProvider.kt`, `MainActivity.kt`, `AccountSidebar.kt`.
- Avatar picking/cropping: `account/ui/AccountActivity.kt`, `AvatarCropActivity.kt`, and `AvatarCropView.kt`; account avatar persistence is in `account/data/AccountRepository.kt`.
- Download scheduling dialog: `download/ui/dialog/DownloadDialogFragment.kt`, `DownloadDialogViewModel.kt`, and `app/src/main/res/layout/dialog_download.xml`.
- Sequential download queue and grouping: `download/ui/worker/DownloadQueue.kt`, `DownloadWorker.kt`, `download/ui/list/DownloadsViewModel.kt`, `DownloadGroupAD.kt`, and `DownloadSwipeReveal.kt`.
- Settings root ordering: `app/src/main/res/xml/pref_root.xml`.

## Architecture notes

- Hilt provides repositories, Room database, and view models. UI activities/fragments generally observe `BaseViewModel` state using the project's `observe` helpers.
- Room entities/DAOs and DB migrations must be changed together; inspect `MangaDatabase` and its migrations before changing entity schemas. Add updated schema JSON under `app/schemas/` when applicable.
- `AccountSession` stores one app-wide active account ID. It currently maps the default account to legacy storage roots and other accounts to `<storage root>/accounts/<id>/`.
- User data tables (history/favourites/bookmarks/categories/preferences/tracks/track_logs/local_index) now carry `account_id` (migration 29→30) and every DAO query filters/writes by `AccountSession.activeId`. Because their primary keys are manga-based and the shared tables hold only the active account's rows, account switching uses an encrypted per-account snapshot (`account.bin`, `AccountVault` + `AccountDataSwitcher`): the outgoing account's rows are snapshotted then wiped, the incoming account's snapshot is restored. Source configuration (`manga_sources`) and the manga cache (`manga`) remain shared. All list flows follow `activeIdFlow` so they re-query on switch. This is source-level work only — it has NOT been compiled or device-tested; verify with a full build and account-switch/restore scenarios before claiming it is complete.
- Statistics rows already have `account_id`; null account selection means aggregate overview. Authorization must be enforced in UI and in state initialization, not merely hidden from a menu.
- Backup sections include categories, favourites, enabled sources, statistics and now `ACCOUNT_VAULT` (the active account's encrypted `account.bin`). A restore whose vault is password-protected requires the password the backup was encrypted with (`RestoreViewModel.verifyBackupPassword`) before it starts; the password-hash gate remains for backups without a vault. Verify source/favourite ownership before describing this as complete account-scoped export.
- Local manga paths are mediated by `AccountSession` via `LocalMangaRepository` and `MigrateLocalMangaUseCase`; moving legacy default-account files must account for all configured storage roots/SAF behavior and avoid moving the `accounts/` container itself.
- Sequential downloads are one-at-a-time per source. The selected manga list's order is significant; keep it ordered from the visible list into `DownloadWorker.Scheduler.schedule()` and then into each source queue. `sequenceOrder` is persisted in the queue JSON and worker tag, and expanded group rows are sorted by it.

## Current handoff (2026-12-16)

- Fixed the avatar-picker handoff: the selected `content://` URI is now explicitly forwarded to the crop activity with read permission and `ClipData`; the cropped result uses the app's existing `FileProvider` rather than a `file://` URI. The temporary cache file path is accepted only when it resolves to an `avatar_crop_*.jpg` directly in the app cache, then removed after the repository copies the image.
- Removed the explicit end margin from the toolbar avatar action view so it sits at the toolbar's normal right-side action inset.
- Removed the global overlay bar feature, its appearance settings/resources and attach path. The back-disable help text now tells users to leave via system Home/app switcher. The independent account-sidebar speed choice remains available under Appearance > Main screen (Fast / Normal / Slow) and is wired to the dialog window animation resources.
- Download swipe deletion is no longer attached to the outer downloads list. Only individual tasks inside expanded sequential groups receive the left-swipe reveal; their delete action uses the theme error color and a card-matching corner radius. Tapping the revealed card closes it, and detaching a revealed row clears stale swipe state.
- Fixed sequential creation order for multi-selection: list/search selection collectors now return visible-order lists instead of hash-ordered sets. The scheduler snapshots that order, and `DownloadQueue` explicitly groups in insertion order per source and persists the assigned `sequenceGroup`/`sequenceOrder`. Also aligned the sequential and start-download switches in the dialog using matching list insets.
- Anti-right-swipe behavior was reviewed but intentionally left unchanged: `BaseActivity.applyGestureExclusion()` requests full-height strips on both edges. Android limits gesture-exclusion regions (commonly to a bounded edge area), and this broad approach can interfere with normal edge gestures; do not widen it or claim it guarantees blocking on every Android version. A more targeted design would need device/gesture testing.
- No Android/Gradle/APK build or device test was run (source-only by request). Source-level structural checks passed: `python -X utf8 tools/check_source.py` (43 checks) and XML parsing for all 580 Android source XML files.
- Download group card left-swipe reveal fixed: `DownloadsActivity.kt` `onChildDraw` no longer throws the card off-screen (`-Float.MAX_VALUE`); left-swipe is capped at `-144dp` and held at the buttons-revealed position. `clearView` keeps the card at `-144dp` when `DownloadGroupModel.isRevealed == true`, and only slides back to `0f` when not revealed; right-swipe is allowed only after reveal to restore, and is blocked before reveal. Once fully pulled out, no further left-swipe is possible; the pause/cancel buttons can be tapped, or right-swipe restores.

## Earlier handoff context

- The prior round moved the Settings `exit_app` preference to the bottom; hid the toolbar avatar view until the active account loads; added a primary-account password gate before a non-primary account can select the all-account statistics overview; and bounded the download dialog window to screen dimensions so its scrollable options should not push cancel/save buttons off-screen.
- The statistics screen initializes the account selector to the active account. Primary-account ID is `AccountEntity.LOCAL_ACCOUNT_ID`.
- A Gradle build was inadvertently started and stopped immediately at the user's request. Do not run builds/APK tasks unless explicitly requested; syntax/resource checks and source packaging are preferred.
- Still unresolved/high-risk scope: full account isolation for favourites and source enabled state; account-switch-wide data refresh; migration of default-account manga into a per-account folder after naming; full verification of export semantics. These require broad database/path changes, so inspect all DAOs/call-sites and migrations before implementing.

## Current handoff (2026-12-16 r5 bug-list work)

- Implemented the requested account-panel cleanup: the profile header opens account management, the duplicate Manage Account row and switch chevron are removed, a localized “Reading ✦” status pill is shown, page options are deduplicated, and a right-swipe dismiss gesture is supported.
- Added a per-account daily reading-activity heatmap (last 53 weeks) to both phone and landscape statistics layouts. The chart query filters by selected account; the existing UI still requires the primary-account password before the cross-account overview.
- Backup statistics export now includes only the active account’s statistics rather than all accounts’ rows. Other existing backup sections remain shared/global because their database entities do not yet have account ownership.
- Sequential download batch cards now reveal Pause and Cancel actions on left swipe; actions apply to all eligible tasks in that batch. This replaces the old expectation of swipe-to-delete, and still does not add delete to in-progress tasks.
- Completed the missing Chinese translations referenced by Settings XML and applied rounded popup-menu surfaces.
- Structural regression checks now pass 20/20; all 580 Android source XML files parse; a SQLite fixture confirmed account-filtered daily aggregation.
- A local Gradle build could not start because this sandbox has no Java runtime/JAVA_HOME. GitHub Actions run `49840214223` passed the 20 source checks, `:app:testDebugUnitTest`, debug APK assembly, and release APK assembly. Its artifact could not be downloaded into this sandbox because the artifact-host request returned EOF; the workflow now has a GitHub pre-release publishing job so the runner can attach it directly.
- Explicit remaining scope from the bug list: exported backup archives are not yet cryptographically password-encrypted; non-statistics backup data is still shared rather than partitioned per account; account-scoped isolation of favourites/sources/history and stale tabs after account switch needs broader DB/navigation changes and device-level verification. Do not state these items are fully fixed.

## Current handoff (2026-12-19 local bookmarks/pages)

- Local-first reading fixes for downloaded manga, bookmarks, history and favourites. Full notes in `LOCAL_BOOKMARKS_PAGES_CHANGES.md`. **Not compiled and not device-tested.**
- **浏览页每列显示数量缺失修复**：浏览页（Explore）失去了每列显示多少项的可调设置；列数固定为 `屏宽 / 120dp`，无法通过设置调整。已将 `explore_grid_width` 与 `gridSize` 绑定：`SpanSizeResolver.setScaleFactor` 接收 `gridSize/100f`（0.5–2.0 范围），在 `invalidateInternal` 中用于动态计算 span count；`ExploreViewModel` 新增 `gridScale` 流观测 `KEY_GRID_SIZE`；`ExploreFragment` 初始化 `spanSizeResolver` 并实时同步 scaleFactor。`check_source.py` 新增 1 断言，通过 43 tests / OK。
- `LocalMangaParser`: page-file contract is `<branch hash>_<4-digit chapter ordinal><4-digit page>` (e.g. `-1234567_00030001.jpg`), not the old 3-segment regex. `PAGE_ENTRY_REGEX = Regex("^(-?\\d+)_(\\d{4})(\\d{4})$")`; `pageEntryOrdinal` reads group 2 (the chapter ordinal); `chapterOrdinal` is `suspend` and counts same-branch chapters up to the target chapter (1-based, matching `DownloadWorker` + `addPage`), called before `runInterruptible`; covers (`cover.ext` / `00000000_00000000.ext`) are excluded because their ordinal is 0. `getPages` is a block function; `entriesForChapter` takes `ordinal: Int?` and works on `Sequence<Path>`. `indexedChapters` is hoisted out of the per-entry fallback filter.
- `LocalMangaParser`: page-file contract is `<branch hash>_<4-digit chapter ordinal><4-digit page>` (e.g. `-1234567_00030001.jpg`), not the old 3-segment regex. `PAGE_ENTRY_REGEX = Regex("^(-?\\d+)_(\\d{4})(\\d{4})$")`; `pageEntryOrdinal` reads group 2 (the chapter ordinal); `chapterOrdinal` is `suspend` and counts same-branch chapters up to the target chapter (1-based, matching `DownloadWorker` + `addPage`), called before `runInterruptible`; covers (`cover.ext` / `00000000_00000000.ext`) are excluded because their ordinal is 0. `getPages` is a block function; `entriesForChapter` takes `ordinal: Int?` and works on `Sequence<Path>`. `indexedChapters` is hoisted out of the per-entry fallback filter.
- `HistoryLocalObserver` gained `observeLast()`, `observeAll()` and `observeAll(limit: Int)` using `mapPreferLocal()`; `HistoryRepository` delegates those three flows to it (previously they returned remote instances for downloaded books). Its `preferLocalVariants()` now uses `Dispatchers.IO.limitedParallelism(6)`.
- `FavouritesRepository.observeCategoriesWithCovers()`: raw rows are collected in a transaction, and `preferLocalCovers()` runs after the transaction commits (previously inside it, where the first index build could nest/occupy the transaction). `preferLocalVariants()` and `preferLocalCovers()` use `Dispatchers.IO.limitedParallelism(6)`.
- Dead `LocalMangaIndexDao.findLocalPath` removed (duplicate of `findPath`, no call sites).
- `LocalBookmarkPages.kt` (previous batch, unchanged here): when `manga.isLocal`, bookmark `imageUrl`s are replaced in memory with local page URLs; DB rows are not touched. Consumers and earlier local-first UI/reader changes are listed in `LOCAL_BOOKMARKS_PAGES_CHANGES.md`.
- Known costs, not addressed: `chapterOrdinal` re-parses the whole index on every `getPages`; fallback matching is `O(entries × chapters)`; favourites/history local lookup can trigger a full index rebuild on first access. `MangaIndex.sortChaptersByName()` updates `number` but not the stored `entries` pattern. `check_source.py` passes 42 tests, source-level only.

## Current handoff (2026-12-26 fix17-win1 Windows prototype)

- Baseline identified for `Aether-r17-release.apk` (folder `Aether保留`): branch/tag **fix16 / `v2026.12.22-fix16`**, exact commit **`11ff04b44e66ef96d73c8414e4b5f326332bc3ec`** embedded in the APK's `META-INF/version-control-info.textproto` (signer `CN=Aether Test Build`, valid from 2026-12-22 01:17:29 UTC; r17 and `Aether-source-2026-12-22-fix16.zip` uploaded 2 s apart, continuing the folder's r(n)↔fix(n−1) pairing). Do not confuse with the parallel `Aether-Tachiyomi` folder's own r17 (Injekt line, continues to r31). Full evidence in `WINDOWS_BUILD.md`. Source zips contain no `.git`, so future branch identification should again read the APK's `version-control-info.textproto`.
- Added a standalone `windows-desktop/` prototype (own Gradle wrapper + settings, composite-builds `../parsers` exactly like the Android build; **not** included from root `settings.gradle`, Android build unchanged): `DesktopMangaLoaderContext` (OkHttp, `NO_COOKIES`, default config, AWT bitmaps, `evaluateJs` returns null), Swing source-list shell, `--check`/`--list` headless smoke modes, `fatJar` + Windows-only `jpackageWindows` tasks. Added `.github/workflows/windows-build.yml` mirroring `android-build.yml` on `windows-latest` (JDK 21 + JDK 8 toolchain, portable zip + best-effort jpackage `.exe` on manual runs).
- Verification in the 1.9 GiB Linux sandbox: full Gradle `fatJar` reached `:parsers:compileKotlin` (buildSrc/KSP done) then stalled on memory; direct full-module `kotlinc` was OOM-killed (exit 137). A harness compile of the parsers API subset (85 files) + real KSP-generated `MangaParserSource` enum + all desktop sources succeeded (Kotlin 2.2.10; caught/fixed an OkHttp 5 `ByteArray.asResponseBody` bug in the new code); harness `--check` enumerated 1,256 sources (374 broken) and instantiated all via a fake-parser factory; bitmap/redraw runtime test passed; `tools/check_source.py` 43 tests OK. Real site-parser instantiation and the native `.exe` still need a `windows-latest` run — do not claim them done.
- Android `app/`/`ssiv/` code is unchanged from fix16 in this snapshot; only `windows-desktop/`, the new workflow, `WINDOWS_BUILD.md` and doc pointers were added.

## Delivery hygiene

- The user requests a source archive each round, placed in the same Google Drive folder as the input source archive, and asks to avoid APK/build outputs.
- Exclude `.gradle/`, any `build/`, `app/build/`, `.git/`, and other generated caches from source archives. Keep workspace use lean and remove temporary archives after Drive upload if unnecessary.
- Do not compile the application unless explicitly requested. Prefer XML parsing, source-level syntax checks, and careful diff/review.
