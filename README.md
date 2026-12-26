# Aether

Aether is a free and open-source manga reader for Android with built-in online content sources.

## Main Features

* Online manga catalogues with many manga sources
* Search manga by name, genres and more filters
* Favorites organized by user-defined categories
* Reading history, bookmarks and incognito mode support
* Download manga and read it offline. Third-party CBZ archives are also supported
* Material You UI, optimized for phones, tablets and desktop
* Standard and Webtoon-optimized customizable reader
* Notifications about new chapters, updates feed and recommendations
* Integration with manga tracking services: Shikimori, AniList, MyAnimeList, Kitsu
* Password / fingerprint-protected access to the app
* Support for Android 6.0+

## Build

Requires JDK 21 and Android SDK Platform 36. Then run from this directory:

```sh
./gradlew :app:assembleDebug
```

### GitHub Actions

`.github/workflows/android-build.yml` builds the APK on GitHub-hosted runners:

* every push and pull request builds `app-debug.apk` (artifact `aether-debug-apk`);
* tags like `v1.2` and manual runs (Actions → Android build → Run workflow) also build
  the release APK (artifact `aether-release-apk`).

Release signing is read from environment variables (or repository secrets in CI):

| Variable | Secret | Default |
| --- | --- | --- |
| `AETHER_KEYSTORE_FILE` | `AETHER_KEYSTORE_BASE64` (base64 of the .jks) | `/home/user/aether-release.jks` |
| `AETHER_KEYSTORE_PASSWORD` | `AETHER_KEYSTORE_PASSWORD` | `aether-release-2026` |
| `AETHER_KEY_ALIAS` | `AETHER_KEY_ALIAS` | `aether` |
| `AETHER_KEY_PASSWORD` | `AETHER_KEY_PASSWORD` | `aether-release-2026` |

Without a keystore the release build produces `app-release-unsigned.apk` instead of failing.

### Windows desktop prototype

`windows-desktop/` contains a first desktop build attempt (snapshot
`fix17-win1`, based on the r17/fix16 Android tree): a standalone
Kotlin/JVM + Swing shell that reuses the platform-free `parsers/`
module through a desktop `MangaLoaderContext`, plus a
`.github/workflows/windows-build.yml` workflow that mirrors the Android
build on `windows-latest` and packages a portable zip / native `.exe`
with `jpackage`. The Android UI, database and reader are **not** ported
yet. See `WINDOWS_BUILD.md` for the branch identification (r17 =
`fix16`, commit `11ff04b…`), what was verified, and the limitations.

## GitHub Actions CI (verified 2026-12-26)

All three workflows build green on this snapshot:

| Workflow | Runner | Trigger | Artifacts |
|---|---|---|---|
| Android build (`.github/workflows/android-build.yml`) | `ubuntu-26.04` | push / PR (debug APK); tag `v*` or manual (also release APK) | `aether-debug-apk`, `aether-release-apk` |
| Windows build (`.github/workflows/windows-build.yml`) | `ubuntu-latest` + `windows-latest` | push / PR (fat jar + `--check` smoke test); manual (also portable zip + jpackage launcher) | `aether-windows-fat-jar`, `aether-windows-portable-zip`, `aether-windows-native` |
| Flutter UI (`.github/workflows/flutter-build.yml`) | `ubuntu-latest` + `windows-latest` | push / PR touching `flutter_app/**` | `aether-flutter-apk`, `aether-flutter-windows` |

One Flutter codebase (`flutter_app/`) builds BOTH the Android APK and the
Windows desktop app; `flutter analyze` and `flutter test` gate both jobs.
Note: `windows-desktop` must declare OkHttp explicitly (`parsers` keeps it
`implementation`, not `api`), and the Windows prototype's fat jar/smoke
test runs on the ubuntu runner for toolchain stability — only the optional
jpackage packaging step needs a Windows host.

### Permanent release (recommended download)

Release **`fix17-build-20261226`** — <https://github.com/bin777707/Yanggu/releases/tag/fix17-build-20261226>
(tag on this branch, published via `android-build.yml` → `publish_github_release=true`
with `flutter_run` / `windows_run`; release assets never expire, unlike artifacts):

| Asset | Content |
|---|---|
| `Aether-android-release.apk` | Native Android (fix17, R8, CI temp-key signed) |
| `Aether-flutter-android.apk` | Flutter UI Android (release) |
| `Aether-flutter-windows.zip` | Flutter UI Windows desktop (portable) |
| `Aether-desktop-fat.jar` | Desktop prototype fat jar (`java -jar`, `--check` self-test) |
| `Aether-source-2026-12-22-fix16.zip` | Pre-Flutter Android source paired with the r17 APK (tag v2026.12.22-fix16) |
| `Aether-source-2026-12-26-fix17.zip` | Pre-Flutter Android source, latest fix17 snapshot (the tree this repo was reconstructed from) |

## License

Licensed under the GNU General Public License v3.0. See [LICENSE](LICENSE).
