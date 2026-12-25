# Yanggu · Office 老包现代化重构建

基于 Google Drive `Office/` 目录中的无源码老程序，做**二进制级安全剔除 + 重构建**，
提升对高版本 Android（14 / 15 / 16）的兼容性，并清理彻底无用的历史残留。

## 当前产物

| 产物 | 说明 |
| --- | --- |
| **Office-10.3.3-Modern.apk** | `cn.wps.moffice_eng` v10.3.3（2018 原包）的现代化重构建版 |

- 构建方式：GitHub Actions 工作流 [`repack_office_v10.yml`](.github/workflows/repack_office_v10.yml)
- 分析报告：[`docs/APK_ANALYSIS_10.3.3.md`](docs/APK_ANALYSIS_10.3.3.md)
- 下载：[GitHub Release `office-10.3.3-modern`](https://github.com/bin777707/Yanggu/releases/tag/office-10.3.3-modern)

## 重构建做了什么

1. **targetSdk 23 → 28**：原包在 Android 15+ 已被系统拒绝安装（`INSTALL_FAILED_DEPRECATED_SDK_VERSION`）；28 通过 14/15/16 安装门槛，且存储等运行行为与原版完全一致（避开 30 包可见性 / 31 PendingIntent / 34 前台服务类型等老代码雷区）。
2. **剔除 98 个废弃组件**（广告 / 推送 / 埋点 / 云服务 / 登录 / 付费 / 模板商城 / 分享 SDK）与 **13 项联网计费权限**（含 `INTERNET`，系统级纯离线）。
3. **剔除 4 个死 32 位 SDK 原生库**（个推 / 微博 / 百度 RC4 / 统计加密）与全部广告资产；核心文档引擎 15 个 dex 与 PDF / 加密 / 扫描 / 字体原生库字节级不动。
4. **resources.arsc 语言裁剪**：仅保留默认 + 中文 + 英文（11.38 MB → 2.78 MB），资源 ID 不变。
5. **注入崩溃防护**：`SafeApplication`（安全委托原版 `cn.wps.moffice.OfficeApp`）+ `CrashInitProvider` + `:crash` 独立诊断日志界面，启动异常可一键复制日志。
6. `zipalign` + `apksigner`（v1+v2+v3）重签名，`aapt2`/`pyaxmlparser` 双重校验。

## 本地开发

```bash
python3 -m venv .venv && .venv/bin/pip install pyaxmlparser
# 结构验证（无需 Android SDK）：
.venv/bin/python repack_v10/repack_v10.py \
  --apk google_drive/Office_10.3.3.apk \
  --out dist/Office-10.3.3-Modern.staged.apk --dex /tmp/dummy.dex --stage-only
# 完整构建（需 ANDROID_HOME build-tools + JDK）：
python3 repack_v10/repack_v10.py --apk Office_10.3.3.apk --out dist/Office-10.3.3-Modern.apk
```

## 安装须知

- 重新签名后**必须先卸载**手机上的旧版 Office / WPS（签名不同无法覆盖安装）。
- 核心原生库为 32 位 `armeabi`：arm64-v8a 设备经 32 位兼容层运行；**64 位专用机型**（如 Pixel 7+）上原生相关功能（PDF / 文档加密 / 扫描）受限，属无源码无法重编译的硬限制。
