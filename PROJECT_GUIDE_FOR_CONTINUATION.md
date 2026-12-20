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

## Current handoff

**Mihon-source basics are now BUILT INTO the app and a GitHub-built APK exists (2026-12-17 round 4, "mihon源的基础内容直接做成内置，可以github构建apk我来测试").** The user explicitly authorized git push + GitHub Actions APK builds this round (the old no-push/no-CI rule is superseded for this purpose). Branch `arena/e9705300-aether` is pushed; CI workflow `.github/workflows/android-build.yml` builds debug APKs on every push.

**Build wiring (this round's core):**
- `:tachiyomi-compat` compiles as a real Gradle android-library module (was source-only): clean Kotlin DSL `build.gradle.kts`, deps = `app.aether:aether-parsers` (with org.json exclude), okhttp/okio/coroutines/serialization-json/jsoup/rxjava **1.3.8 + rxandroid 1.2.1** (rx.android.schedulers lives in rxandroid, not rxjava!), injekt-core (jitpack null2264), compileOnly androidx.preference.
- `app/build.gradle` gained `implementation project(':tachiyomi-compat')`.
- `TachiyomiMangaRepository` MOVED to `app/src/main/kotlin/app/aether/compat/tachiyomi/` (same package/FQN) because it extends app-module `CachingMangaRepository`; compat module must NOT import `app.aether.core.*`. Factory in `core/parser/MangaRepository.kt` casts delegate to `eu.kanade.tachiyomi.source.Source` (not CatalogueSource).
- **Built-in demo source** `tachiyomi-compat/.../builtin/BuiltInDemoSource.kt` (基础内容内置): in-memory 8-manga catalog (bilingual titles), 3 chapters × 4 pages, picsum.photos images; identity `ext:aether.builtin/<id>`, id 0x5441434849. Registry merges built-ins FIRST in reload() (`builtInDelegates`), so Tachiyomi系 works with zero plugins installed.
- Real-lib API truth: injekt reified ext is `uy.kohesive.injekt.api.addSingletonFactory` (NOT `uy.kohesive.injekt.`); member `addSingletonFactory(forType, factory)` needs TypeReference.

**CI iteration fixes (compile errors found only by real Gradle — all fixed):**
- build.gradle.kts must be strict Kotlin DSL (`=`, `exclude(group=..., module=...)`, `implementation(...)` parens; use `tasks.withType<KotlinCompile>().configureEach { compilerOptions { jvmTarget = JvmTarget.JVM_11 } }`, no `kotlinOptions`).
- `import app.aether.core.util.ext.combine` only carries 6/7-arity overloads and SHADOWS kotlinx combine 2-5 — files calling combine with ≤5 flows must ALSO `import kotlinx.coroutines.flow.combine` (see ChaptersPagesViewModel/ExploreViewModel).
- Model classes are top-level `LoadedExtension`/`NotLoadedExtension` (sealed parent `TachiyomiExtension`), not `TachiyomiExtension.Loaded`.
- `BasePreferenceFragment` already injects `settings: AppSettings` — subclasses must NOT redeclare.
- OkHttpClient DI bindings are qualified: `@BaseHttpClient` / `@MangaHttpClient` (`core/network/HttpClients.kt`). BaseApp registry init uses `@MangaHttpClient`; RepositoriesFragment download client uses `@BaseHttpClient`.
- badge colors use `androidx.appcompat.R as appcompatR` + `getThemeColor` (material R.attr.colorPrimary does not exist).
- ListItemType when-exhaustiveness: `TypedListSpacingDecoration` gained EXPLORE_SOURCE_FAMILY branch.

**Verification state:** `:app:testDebugUnitTest :app:assembleDebug` GREEN on CI (run 50000848353, 17m). Local harness `tools/compile-check/check_compat.sh` 0 errors. check_source 20/20.

**RELEASE-ONLY CRASH FIX (user: "点击任何你做的功能直接崩溃"):** release build has `minifyEnabled true` + `shrinkResources true`. Fragments opened ONLY via class-name strings (preference `android:fragment` XML / `pref.fragment = "..."`) are invisible to R8 and get shrunk → ClassNotFoundException on click. The repo already kept 3 such fragments manually in `app/proguard-rules.pro`; the fix adds `-keep class app.aether.settings.tachiyomi.** { *; }` plus the whole extension-host ABI surface (`app.aether.compat.tachiyomi.**`, `eu.kanade.tachiyomi.**`, `tachiyomi.core.**`, `mihon.core.**`, `rx.**`, `uy.kohesive.injekt.**`) because extension APKs link those by name at runtime. ANY future reflectively-instantiated fragment needs the same keep. Debug builds were unaffected (no R8) — always sanity-test the MINIFIED release build.

**APK delivery mechanics (IMPORTANT):** GitHub Actions artifacts are NOT downloadable from this sandbox (Azure blob host blocked). Use the workflow's `publish_apk_to_repository` dispatch input — it commits `Aether-r3-release.apk` to the branch, then `git pull` gets it. `publish_github_release=true` + `release_tag=...` publishes a GitHub pre-release with the APK as asset (phone-friendly link). Concurrency group cancels overlapping runs on the same ref — one dispatch at a time.

**Prior rounds still in effect:** image-header bridging (CommonHeadersInterceptor + MangaSourceHeaderInterceptor + Registry.headersFor), install-auto-trust, plugin search (PLUGIN_LIST_CAP=300), source-list tap → router.openList, settings UI (Tachiyomi 系图源 / 导入图源仓库 / 插件管理 / 链接 Mihon card with 已启用✦ pill / 未启用 plate), explore Aether系/Tachiyomi系 toggle.

## Delivery hygiene

- The user requests a source archive each round, placed in the same Google Drive folder as the input source archive, and asks to avoid APK/build outputs.
- Exclude `.gradle/`, any `build/`, `app/build/`, `.git/`, and other generated caches from source archives. Keep workspace use lean and remove temporary archives after Drive upload if unnecessary.
- Do not compile the application unless explicitly requested. Prefer XML parsing, source-level syntax checks, and careful diff/review.
