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
- Existing manga/history/favourites/source configuration largely remains in one shared Room DB. Do not claim account isolation until every relevant DAO/query and migration has been converted or a separate-db approach is implemented and tested.
- Statistics rows already have `account_id`; null account selection means aggregate overview. Authorization must be enforced in UI and in state initialization, not merely hidden from a menu.
- Backup sections include categories, favourites, enabled sources, and statistics; restore currently associates restored stats with the active account. Verify source/favourite ownership before describing this as complete account-scoped export.
- Local manga paths are mediated by `AccountSession` via `LocalMangaRepository` and `MigrateLocalMangaUseCase`; moving legacy default-account files must account for all configured storage roots/SAF behavior and avoid moving the `accounts/` container itself.
- Sequential downloads are one-at-a-time per source. The selected manga list's order is significant; keep it ordered from the visible list into `DownloadWorker.Scheduler.schedule()` and then into each source queue. `sequenceOrder` is persisted in the queue JSON and worker tag, and expanded group rows are sorted by it.

## Current handoff (2026-12-16)

- Fixed the avatar-picker handoff: the selected `content://` URI is now explicitly forwarded to the crop activity with read permission and `ClipData`; the cropped result uses the app's existing `FileProvider` rather than a `file://` URI. The temporary cache file path is accepted only when it resolves to an `avatar_crop_*.jpg` directly in the app cache, then removed after the repository copies the image.
- Removed the explicit end margin from the toolbar avatar action view so it sits at the toolbar's normal right-side action inset.
- Removed the global overlay bar feature, its appearance settings/resources and attach path. The back-disable help text now tells users to leave via system Home/app switcher. The independent account-sidebar speed choice remains available under Appearance > Main screen (Fast / Normal / Slow) and is wired to the dialog window animation resources.
- Download swipe deletion is no longer attached to the outer downloads list. Only individual tasks inside expanded sequential groups receive the left-swipe reveal; their delete action uses the theme error color and a card-matching corner radius. Tapping the revealed card closes it, and detaching a revealed row clears stale swipe state.
- Fixed sequential creation order for multi-selection: list/search selection collectors now return visible-order lists instead of hash-ordered sets. The scheduler snapshots that order, and `DownloadQueue` explicitly groups in insertion order per source and persists the assigned `sequenceGroup`/`sequenceOrder`. Also aligned the sequential and start-download switches in the dialog using matching list insets.
- Anti-right-swipe behavior was reviewed but intentionally left unchanged: `BaseActivity.applyGestureExclusion()` requests full-height strips on both edges. Android limits gesture-exclusion regions (commonly to a bounded edge area), and this broad approach can interfere with normal edge gestures; do not widen it or claim it guarantees blocking on every Android version. A more targeted design would need device/gesture testing.
- No Android/Gradle/APK build or device test was run (source-only by request). Source-level structural checks passed: `python3 tools/check_source.py` (13 checks) and XML parsing for all 578 Android resource XML files.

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

## Delivery hygiene

- The user requests a source archive each round, placed in the same Google Drive folder as the input source archive, and asks to avoid APK/build outputs.
- Exclude `.gradle/`, any `build/`, `app/build/`, `.git/`, and other generated caches from source archives. Keep workspace use lean and remove temporary archives after Drive upload if unnecessary.
- Do not compile the application unless explicitly requested. Prefer XML parsing, source-level syntax checks, and careful diff/review.
