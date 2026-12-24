# Yanggu

Many things in fork

## Office MD2 Flutter refactor

`office_md2/` contains a Flutter 3.24.5 / Material 2 UI refactor based on the Office-MD2 source package found in Google Drive. It provides a local-first document shell, lightweight editors, and an Android bridge for delegating supported documents to an installed WPS/Office engine.

- The launcher PNGs are the exact assets extracted from `Office_10.3.3_icon.zip`; the redrawn launcher assets were removed.
- Document category SVGs are retained for Writer, Sheet, Slides, PDF, Notes, Text, Scan, and Folder.
- Legacy ad, telemetry, paywall, and third-party SDK components are not ported into the new Flutter shell.
- The legacy APK analysis is available in the `legacy-office-v2586-analysis` GitHub Release. Its jadx output is partial because some classes could not be decompiled.

### Build and checks

The GitHub Actions workflow `.github/workflows/office-md2.yml` bootstraps the Gradle wrapper, then runs:

```bash
cd office_md2
flutter pub get
flutter analyze
flutter test
flutter build apk --release
```

The latest successfully built APK is attached to the [`office-md2-flutter` release](https://github.com/bin777707/Yanggu/releases/tag/office-md2-flutter).
