# Route B：纯本地纯净离线单 APK 重打包工具（WPS v18.25.2）

> 核心原则：**不动 WPS v18.25.2 核心文档引擎（`classes.dex`~`classes16.dex` 与全部 23 个 `arm64-v8a` `.so`）**，仅围绕核心文件重构纯净 MD2 首页 UI 并系统级断网去广告。

## 自动完成的处理
1. **合并两个解包归档**：`office-oth.zip` + `officeA-res+lib.zip` → 单一 APK。
2. **体积瘦身与去广告冗余**：
   - 移除 32 位 `lib/armeabi-v7a/*.so`（**-31.45 MB**），保留全部 23 个 64 位 `arm64-v8a/*.so`；
   - 移除 Meta `assets/audience_network.dex`（3.29 MB）、`user_pop_banner.json`、`premium_center/`、`AiToolsWebview/`、`chatpdf/`、`normalTranslate/`、`streamingTranslation/`、`help/`、`billing.properties`、`play-services-ads*`、`firebase-*`；
   - 保留离线核心资产：`rect_detect_v3.zip`、`model.tnn`、`numfmt/`、`builtinNumber/`、`dict/`、`custom/`、`styles.xml`。
3. **系统级纯离线 + 去组件**（修改 `AndroidManifest.xml`）：
   - 移除 **23 项**联网/广告/计费/推送/悬浮窗权限（含 `INTERNET`，由 Android 内核强制 100% 离线）；
   - 移除 **102 项**广告/统计/推送/计费 `activity` / `service` / `receiver` / `provider`；
   - 禁用原版带广告首页 `PreStartActivity` 的 `LAUNCHER` 入口。
4. **注入纯净 MD2 原生首页 `CleanHomeActivity`（编译为 `classes17.dex`）**：
   - 零外部依赖（纯 Android Framework），不与 WPS 内部 AndroidX / 资源 ID 冲突；
   - 支持本地文件扫描（`Documents` / `Download` / 应用工作区）、SAF 导入、类型筛选、搜索、深色模式；
   - 点击文档直接拉起**同一 APK 内**的 `cn.wps.moffice.documentmanager.PreStartActivity2`；
   - 「离线工具」页直连 11 个实测导出的离线核心模块（新建、智能扫描 v3、PDF 主页/编辑/签名/填表、文档转 PDF/长图、图片转 PDF、扫码、全部文件）。
5. **替换桌面图标**：使用选定的 `#E95144` 折纸 W MD2 图标（`ic_launcher_yanggu`），应用名设为 `Office`。

## 本地一键打包
需要：Python 3、`java` 17、`apktool`、Android SDK（`platforms;android-34` + `build-tools;34.0.0`）：
```bash
python3 repack_v18/repack_offline_v18.py \
  --oth google_drive/office-oth.zip \
  --reslib google_drive/officeA-res+lib.zip \
  --out dist/Office-Pure-Offline-v18.25.2-arm64.apk
```

## GitHub Actions 一键构建并直接传进 Google Drive
在仓库 **Settings → Secrets and variables → Actions** 配置好 `GDRIVE_CLIENT_ID`、`GDRIVE_CLIENT_SECRET`、`GDRIVE_REFRESH_TOKEN` 后，手动触发 **`Repack Pure-Offline Single APK (Route B - WPS v18.25.2)`** 即可自动拉取原包、瘦身重打包签名，并直接上传回 **`Office/产物`**。

## 重要说明（真机测试提醒）
- 重签名并剥离 `INTERNET` 权限后，**纯本地编辑/保存/导出/扫描**可离线运行；依赖云端或登录鉴权的功能会自动失效（符合纯离线预期）。
- 如 WPS 内部 `KApplication` 对自身包名签名或某个已移除组件有强校验，安装启动后需结合 `adb logcat` 做一轮真机兼容性微调。
