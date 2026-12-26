# Aether — Windows prototype (`fix17-win1`)

A first Windows desktop build attempt on top of the Android baseline
**r17 / fix16** (`Aether-r17-release.apk`, `Aether-source-2026-12-22-fix16.zip`,
tag `v2026.12.22-fix16`). See `../WINDOWS_BUILD.md` for how that mapping was
identified and for the build-attempt log.

## Why this shape

The Android app (`app/`, `ssiv/`) is Android Views/Fragments + Room + Hilt
and cannot be compiled for Windows as-is. The manga-source parsers
(`parsers/`) are deliberately platform-free Kotlin/JVM: the host app only
has to supply a `MangaLoaderContext` (HTTP client, cookies, JS evaluation,
config, bitmaps — see Android's `MangaLoaderContextImpl`). This prototype
supplies a desktop implementation of that context and a minimal Swing
shell, and proves the Windows packaging pipeline. It does **not** port the
Android UI, database, accounts, downloads or reader yet.

## Build

Requires JDK 21 (Gradle/Kotlin) and a JDK 8 visible to Gradle toolchains
(`parsers/` declares `jvmToolchain(8)`, same requirement as the Android
build).

```sh
# runnable fat jar + headless smoke test (--check instantiates every
# parser source locally; no network I/O)
./gradlew fatJar
java -jar build/libs/aether-windows-1.0-fix17-win1-fat.jar --check
```

On Windows, build a native installer (requires a Windows host and the
WiX Toolset for `jpackage --type exe`):

```bat
gradlew.bat jpackageWindows
```

GitHub Actions does both on `windows-latest`:
`.github/workflows/windows-build.yml` uploads a portable zip always and an
`.exe` installer when jpackage/WiX succeeds.

## Prototype limitations

- `evaluateJs` returns `null` (no JS engine on desktop yet; QuickJS-JVM is
  the obvious next step — `parsers/` tests already depend on it).
- Source config returns key defaults only; no persistence.
- Cookie jar is `NO_COOKIES`; no account/login/cloudflare browser flow.
- Swing window only lists sources and instantiates them locally; search,
  details, page loading, image rendering, the library DB and the reader
  are not wired up.
