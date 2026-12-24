# Yanggu

包含 **Office MD2**（基于 `Office_Pro_11.4.1.12.apk` 静态分析精简、以 Flutter + Material Design 2 重构的轻量办公套件，并使用提取的 `Office_10.3.3` 图标重新绘制了 MD2 简约图标体系）。

## 目录结构

- `office_md2/` — Flutter 3 + Material Design 2 (`useMaterial3: false`) 应用源码、测试、Android 精简清单与多密度图标资源
  - `assets/icons/svg/` — 主图标（Squircle / Round / Adaptive FG / BG / Monochrome）与 8 个统一 48dp 文档图标矢量源文件
  - `android/app/src/main/res/` — `mipmap-mdpi` ~ `mipmap-xxxhdpi` 启动图标与 `mipmap-anydpi-v26` 自适应图标配置
- `docs/APK_ANALYSIS.md` — 完整的原包分析、废弃模块剔除清单与重构说明
- `docs/md2_icon_showcase.png` — 10.3.3 原图标 vs 11.4.1.12 旧图标 vs 新版 MD2 图标与文档图标体系对比展示图

## 图标预览

![Office MD2 Icon System](docs/md2_icon_showcase.png)

## 快速启动

```bash
cd office_md2
flutter pub get
flutter test
flutter run
```
