# Aether Flutter UI

Android + Windows 双平台Flutter 界面层（基于现 Android 版样式 + 《工具类软件-设计总结分册》规则）。

完整说明（配色/动效令牌、信息架构对照、双平台差异、构建方法、桥接路线、验证状态）见 **[README_FLUTTER_UI.md](README_FLUTTER_UI.md)**。

快速验证：

```bash
flutter pub get
flutter analyze
flutter test
flutter build apk --release        # Android
flutter build windows --release    # Windows
```

CI：`.github/workflows/flutter-build.yml`（Android + Windows 双构建，锁定 Flutter 3.50.4）。
