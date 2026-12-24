# Office Flutter

A clean-room Flutter 3 / Material 3 interface inspired by the requested Office workflow. It supports local file picking, file search and filters, favorites, simple document creation, lightweight text editing, and light/dark themes. It is not a full Microsoft Office compatibility suite.

## Requirements

- Flutter 3.24.5 (the version pinned in CI; Dart 3.5+)
- Android SDK 35 for compilation and a Java 17 JDK for release builds

## Run

```sh
flutter pub get
flutter run
```

## Verify and build

```sh
flutter analyze
flutter test
flutter build apk --release
```

The release APK is written to `build/app/outputs/flutter-apk/app-release.apk`. This project deliberately keeps build outputs and the APK out of Git.
