# Aether Windows prototype — branch identification & build attempt

Date: 2026-12-26 · Package: `Aether-source-2026-12-26-fix17.zip` (`fix17-win1`)

## 1. Which branch does `Aether-r17-release.apk` correspond to?

**`fix16` — tag `v2026.12.22-fix16`, commit `11ff04b44e66ef96d73c8414e4b5f326332bc3ec`.**

Evidence, in decreasing order of directness:

1. **The APK embeds the exact commit.** `Aether-r17-release.apk` contains
   `META-INF/version-control-info.textproto`:
   `revision: "11ff04b44e66ef96d73c8414e4b5f326332bc3ec"` (AGP embeds the
   VCS revision of the tree it built). Its signing certificate
   (`CN=Aether Test Build`, SHA-256
   `CF:3C:52:99:4E:E2:47:F1:6C:21:BB:3C:68:4A:25:73:27:30:F2:EC:B3:7C:21:28:01:9B:29:D2:A3:53:9F:EF`)
   is valid from 2026-12-22 01:17:29 UTC — minutes before the Drive upload.
2. **Drive pairing in the `Aether保留` folder.** `Aether-r17-release.apk`
   (13,811,399 bytes) was created 2026-12-22T01:23:00.230Z and
   `Aether-source-2026-12-22-fix16.zip` (11,834,284 bytes) at
   01:23:02.089Z — the same upload batch.
3. **Every earlier round in that folder follows r(n) ↔ fix(n−1)**, and the
   Drive descriptions of those rounds state it outright, e.g.
   r15 = "fix14 … tag v2026.12.21-fix14" paired with the fix14 source zip;
   r14 = fix13 (`v2026.12.21-fix13`); r13 = fix12; r9 = fix8
   (commit `2a77f67`); r8 = fix7 (`442d458`); r7 = fix6 (`861c9b5`).
   r17 ↔ fix16 is the next step of the same sequence. The tag name
   `v2026.12.22-fix16` follows the `v<YYYY.MM.DD>-fix<N>` pattern of the
   previous rounds; the commit hash above is embedded in the APK itself,
   not inferred.
4. **The source zip has no `.git`**, so the branch cannot be read from it
   directly — points 1–3 are how it is identified. The zip contains
   3,201 files; `app/build.gradle` in it declares
   `applicationId 'app.aether'`, `versionName '1.0'`, `versionCode 1034`.

Note there is a *different* r17 in the `Aether-Tachiyomi` folder
(`Aether-r17-release-Injekt-Json-fix.apk`, 2026-12-20, 18.7 MB) whose line
continues to r31. That is a parallel numbering (Tachiyomi-extension host
line, larger APKs). The screenshot this round points at the `Aether保留`
folder, so the baseline for this package is the fix16 line above. The
Android app code in this package is unchanged from fix16; this snapshot
adds the Windows prototype only (hence `fix17-win1`, not a new Android
feature release).

## 2. Can this app be built for Windows? Architecture assessment

| Module | Platform | Windows verdict |
| --- | --- | --- |
| `app/` (968 Kotlin files) | Android Views/Fragments, Room, Hilt, WebView — no Compose | Cannot compile for Windows as-is |
| `ssiv/` | Android library (SubsamplingScaleImageView fork) | Android-only |
| `parsers/` (1,358 Kotlin files) | Pure Kotlin/JVM (`java-library`, `jvmToolchain(8)`), KSP-generated `MangaParserSource` registry (1,256 `@MangaSourceParser` entries) | **Reusable as-is on desktop JVM** |

`parsers/` talks to its host only through `MangaLoaderContext`
(HTTP client, cookie jar, JS evaluation, per-source config, bitmap
creation/redraw, user-agent). Android's `MangaLoaderContextImpl`
implements that with OkHttp + WebView + Android Bitmap. A desktop edition
only has to implement the same contract with desktop primitives, which is
what `windows-desktop/` does (`DesktopMangaLoaderContext`: OkHttp,
`NO_COOKIES`, default-valued config, AWT `BufferedImage`/`ImageIO`;
`evaluateJs` returns `null` for now — QuickJS-JVM, already a parsers test
dependency, is the natural upgrade).

## 3. What was added (`fix17-win1`)

- `windows-desktop/` — standalone Gradle composite build (own wrapper,
  mirroring `parsers/`'s standalone build). It is **not** included from
  the root `settings.gradle`, so the Android build is untouched.
  - `DesktopMangaLoaderContext` / `DesktopBitmap` (above).
  - Swing shell (`AetherDesktopFrame`): searchable source list from the
    real `MangaParserSource` enum, per-source details, and a local
    "instantiate parser" test button. No network I/O, no DB.
  - CLI `--check` / `--list`: headless smoke test that enumerates all
    parser sources and instantiates each with the desktop context.
  - `fatJar` task (OS-independent runnable jar) and `jpackageWindows`
    task (native `.exe` installer; Windows host only — jpackage cannot
    cross-compile installers).
- `.github/workflows/windows-build.yml` — mirrors `android-build.yml`
  (JDK 21 + JDK 8 toolchain setup, user-level `gradle.properties`
  pinning, `paths-ignore` for docs) but runs on `windows-latest`:
  builds the fat jar, runs `--check`, and on manual runs also produces a
  portable zip and a jpackage `.exe` (best-effort; needs WiX).
- This file, plus pointer sections in `README.md` /
  `windows-desktop/README.md` / `PROJECT_GUIDE_FOR_CONTINUATION.md`.

## 4. Build attempt log (2026-12-26, Linux sandbox, 1.9 GiB RAM)

The sandbox is Linux, so a native Windows `.exe` **cannot** be produced
here (`jpackage --type exe` is Windows-host-only, and also needs WiX).
What was attempted locally was everything short of that, mirroring
`android-build.yml` step for step:

1. Installed Temurin JDK 21 + JDK 8 into the sandbox cache (the sandbox
   JDK 21 is JRE-only, no `javac`; `parsers/` needs a JDK 8 toolchain,
   exactly like CI).
2. `./gradlew fatJar` in `windows-desktop/` — fixed three real
   prototype bugs found this way (script `exec` receiver, project
   repositories vs `FAIL_ON_PROJECT_REPOS`, JDK 8 toolchain detection).
   The build progressed through `:parsers:buildSrc`, the KSP processor
   and `:parsers:kspKotlin` (which generated the real `MangaParserSource`
   enum), then stalled at `:parsers:compileKotlin`: compiling all
   1,347 parsers+desktop Kotlin files needs well over the sandbox's
   1.9 GiB RAM (the Android CI gives Gradle 4 GiB heap on a much larger
   runner). Direct `kotlinc` compilation of the full module was also
   tried and was killed by the kernel OOM killer (exit 137) after
   ~11 minutes. **This is a sandbox memory limit, not a code error**:
   the same `parsers/` sources compile in the existing Android CI on
   every push.
3. **API-surface harness compile (succeeded).** To still prove the new
   desktop code against the *real* parsers API, the parsers core files
   (85 files: `model/`, `config/`, `bitmap/`, `network/`, `util/`,
   `core/`, `exception/`, top-level API — everything except the 1,256
   `site/` implementations) plus the real KSP-generated
   `MangaParserSource` enum plus all `windows-desktop/` sources were
   compiled with `kotlinc` (Kotlin 2.2.10, JVM 17) against the same
   dependency versions as `parsers/gradle/libs.versions.toml`
   (OkHttp 5.1.0, Okio 3.16.0, coroutines 1.10.2, jsoup 1.21.2,
   org.json 20240303, androidx collection/annotation JVM jars).
   Result: **exit 0, 156 classes**. This caught and fixed one real bug
   in the new code (`ByteArray.asResponseBody` does not exist in
   OkHttp 5; now uses `okio.Buffer().write(...).asResponseBody(...)`,
   the same pattern as Android's `MangaLoaderContextImpl`).
   84 warnings, all pre-existing deprecation warnings in upstream
   parsers API files, none in `windows-desktop/`.
4. **Harness smoke run (succeeded).** The compiled desktop app was run
   with `--check` using a harness-only factory that returns a
   no-network fake parser per source (the site implementations are not
   compiled in the harness — see limitations). Output:
   `1256 parser sources enumerated (broken: 374; MANGA 946, HENTAI 292,
   COMICS 11, OTHER 6, MANHWA 1)`, all 1,256 enum entries instantiated
   through `DesktopMangaLoaderContext.newParserInstance(...)`,
   `CHECK OK`, exit 0. `--list` prints all 1,256 rows; running with no
   args in a headless environment exits 2 with guidance, as designed.
5. **Bitmap runtime test (succeeded).** `createBitmap`,
   `drawBitmap` cropping and `redrawImageResponse` round-trip
   (20×10 PNG → redraw → JPEG) verified on the desktop context.
6. Android regression checks: `python3 tools/check_source.py` —
   **43 tests OK** (the Android tree is untouched except docs).

## 5. What is NOT yet proven (needs a real Windows machine / CI)

- A native Windows `.exe`/`.msi` installer. Run
  `.github/workflows/windows-build.yml` (manual dispatch) on
  `windows-latest`: it builds the fat jar, runs the same `--check`
  smoke test against the **real** parsers module, then packages a
  portable zip and a jpackage `.exe` (best-effort, needs WiX on the
  runner). Locally on Windows: `windows-desktop\gradlew.bat jpackageWindows`.
- Instantiation of the 1,256 real site parsers under
  `DesktopMangaLoaderContext` (the harness used fakes). Expect most to
  construct fine; sources that call `evaluateJs` during use will fail
  until a JS engine is wired in — that is the first follow-up.
- The Swing window on a real display (compiled and logic-reviewed;
  only headless paths were run in the sandbox).
- Any network behaviour (search/details/pages/downloads): not wired
  into the desktop UI yet, by design for this first prototype.

## 6. Next steps toward a usable Windows edition

1. Run the new workflow once on `windows-latest`; fix any
   site-parser instantiation failures it reports (likely JS/config).
2. Wire `evaluateJs` to QuickJS-JVM (`io.webfolder:quickjs` is already
   a parsers test dependency) and add a persistent cookie jar + config
   store (files under `%APPDATA%\Aether`).
3. Add search/details/pages calls (`getList`/`getDetails`/`getPages`
   are suspend functions — drive them with coroutines from the UI) and
   page-image rendering via the existing `redrawImageResponse` path.
4. Replace the Swing shell with Compose Desktop only if/when the
   Android Views UI is retired in favour of a shared UI; until then
   Swing/Java2D keeps the prototype dependency-free.
5. Library DB / favourites / downloads (Room is Android-only; a
   desktop store such as SQLDelight JVM or plain files is a separate
   design decision).

