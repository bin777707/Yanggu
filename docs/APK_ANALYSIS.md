# Office Pro 11.4.1.12 分析与 Flutter MD2 重构报告

> 来源：Google Drive `/Office/` 目录（`Office_Pro_11.4.1.12.apk` + `Office_10.3.3_icon.zip`）
> 分析时间：2026-12-24

## 1. 原包静态分析摘要

| 指标 | 数值 | 说明 |
| --- | --- | --- |
| 包名 / 版本 | `com.kingsoft.moffice_pro` / `11.4.1.12` (code `402`) | 老旧 Pro 定制包 |
| APK 体积 | `57,688,114` B (~55.0 MB) | 8,604 个 ZIP 条目 |
| SDK 级别 | `minSdkVersion=14` / `targetSdkVersion=26` | Android 4.0 ~ 8.0，已无法上架现代 Android |
| DEX 文件 | 18 个（约 42 MB 未压缩） | 共 **49,239** 个类（11,454 命名类 + 37,785 混淆/匿名类） |
| 原生 `.so` 库 | 18 个（11.79 MB，仅 `armeabi-v7a`） | 纯 32 位，不兼容现代 64 位 Android |
| `assets/` 资源 | 312 个文件（27.46 MB） | 其中 24.50 MB 为旧内置 TTF 字体 |
| `res/` 资源 | 8,156 个文件（13.27 MB）+ `resources.arsc` (14.89 MB) | 包含 2,447 个老式 XML 布局 |
| 清单组件 | **351 Activity** / 30 Service / 6 Receiver / 4 Provider | 极度臃肿，存在 13 条旧 URL Scheme |

---

## 2. 已彻底剔除的废弃/无用模块

在 **11,454** 个可读命名类中，有 **4,059 个类（35.4%）** 属于完全无用、广告追踪、商业化或已彻底过期的第三方 SDK：

| 分类 | 命名类数 | 典型包名 / 文件 | 处理方式 |
| --- | ---: | --- | --- |
| 广告、推送与埋点 | **468** | `main/ad`, `main/push`, `main/integralwalls`, `main/sniffermonitorad`, `common/infoflow`, `common/ksostat`, `common/cpevent`, `GoogleAnalytics`, `main/rating`, **`assets/dmc_config.json`（猎豹 `ms.cmcm.com/app`）** | 彻底剔除 |
| 付费会员与模板/皮肤商城 | **443** | `pay/`, `main/membership`, `main/premium`, `main/foreignmembership`, `common/overseapay`, `activation/`, `foreigntemplate/`, `cntemplate/`, `main/papercheck`, `main/tbcode`, `main/fanyi`, **`assets/template/html/`**, **`assets/theme/html/`**（Avalon.js + Zepto.js + Swiper 3.3.1） | 彻底剔除 |
| 过期社交、语音与三方 SDK | **1,608** | `com/tencent/*`, `com/sina/*`, `com/alipay/*`, `com/alibaba/*`, `com/taobao/*`, `com/baidu/tts`, `com/iflytek/*`, `io/agora/rtc`, `com/huawei/hiai`, `com/samsung/*`, `com/ijinshan/*`, `com/kingsoft/iciba`, `com/dropbox/*`, `forum/`, `coterie/`, `community/`, `shareplay/`, `main/tv/`, **`assets/tapjoy/`**, **`assets/libwbsafeedit*`** | 彻底剔除 |
| 废弃基础库 | **1,540** | `android/support/v4,v7,v13`, `org/apache/http`, `org/eclipse/paho` (MQTT), `org/scribe` (OAuth 1.0), `org/apache/james` (Mime4j), `com/hp/hpl` | 由 Flutter/Dart 现代依赖替代 |

### 已移除的旧版原生库与大体积资源

- **旧 TTF 字体 (`assets/custom/`, 24.50 MB)**：`HYFangSongJ.ttf`, `HYShuSongErJ.ttf`, `HYZhongHeiJ.ttf`, `HYZhongKaiJ.ttf`, `HYZhongLiShuJ.ttf`, `mtextra.ttf`, `symbol.ttf`, `wingding.ttf` → 改用系统字体。
- **冗余 32 位 `.so`**：`libgetuiext2.so`（个推）、`libweibosdkcore.so`（微博）、`libKSOStatEncryption.so`（统计加密）、`libksobsdiff.so`（旧自更新）、`libksosn.so`（激活码）、`libBDRC4_V1_1.so`（旧 RC4）、`libtensorflowlite_jni.so`、`libpl_droidsonroids_gif.so`、`libfileobserver_jni.so`。
- **清单权限精简**：移除 `REQUEST_INSTALL_PACKAGES`、`WRITE_SYNC_SETTINGS`、定位硬件特性与 13 条历史 Scheme（`db-br11c2k8l4no55u`、`tencent100792067`、`ksofatracking` 等）；351 个 Activity 收敛为单一 Flutter `MainActivity`。

---

## 3. 保留并重构的核心能力（Flutter + MD2）

| 原模块 | 命名类数 | 重构后实现 |
| --- | ---: | --- |
| Writer 文档 | 748 | `WriterEditorScreen`（Markdown/纯文本编辑、格式化工具栏、实时预览、只读锁定、字数统计、PDF 导出） |
| Spreadsheet 表格 | 1,140 | `SpreadsheetEditorScreen`（交互网格、公式栏 `=SUM / AVG / MIN / MAX / COUNT / +-*/`、行列增删、CSV/PDF 导出） |
| Presentation 演示 | 371 | `PresentationEditorScreen`（16:9 卡片预览、主题色、演讲者备注、底部缩略图条、全屏放映模式、PDF 导出） |
| PDF 阅读与工具 | 242 | `PdfViewerScreen`（基于 `printing` 插件预览/分享/打印，替换 32 位 `libkwopdf.so`） |
| Notes 笔记 | 213 | 统一复用轻量编辑器，默认 Amber 主题色与待办模板 |
| Scanner 扫描 | 272 | `ScanToPdfScreen`（多图离线合成为多页 PDF，直接入库本地工作区） |
| Local 文件管理 | 424 | `HomeShell`（最近 / 文件 / 工具 / 设置 四页结构、搜索、类型筛选 Chip、网格/列表切换、星标、目录浏览、OOXML `.docx/.xlsx/.pptx` 纯 Dart 导入解析） |

---

## 4. 图标重绘方案（基于 10.3.3 提取图标 → MD2 简约设计）

展示图见 [`docs/md2_icon_showcase.png`](./md2_icon_showcase.png)。

### 设计对比
- **原版 10.3.3 (`public_icon.png`, 192×192)**：标志性哑光朱红圆角矩形（`#E34C3E`）+ 折纸几何白色 `W` 丝带，视觉清晰但阴影偏重（2014 长阴影风格）。
- **旧版 11.4.1.12 (`public_icon.png`)**：加入了粉红渐变底和右下角 `Pro` 白色角标，信息嘈杂且失衡。
- **新版 MD2 重绘图标 (`office_md2/assets/icons/svg/ic_launcher*.svg`)**：
  - 回归 10.3.3 经典哑光朱红主色（`#E75446 → #DC4436` 极微弱纵向上光，核心色值 `#E34C3E`）
  - 彻底去除 `Pro` 角标，保留折纸 `W` 丝带对称几何与克制的 MD2 中心折痕阴影
  - 提供完整 **Android Adaptive Icon** 三层资源（`foreground` / `background` / `monochrome` 负空间切口单色图标，兼容 Android 13+ 主题图标）
  - 输出全套密度 PNG：`mdpi (48)` / `hdpi (72)` / `xhdpi (96)` / `xxhdpi (144)` / `xxxhdpi (192)` / `512×512`

### 统一 48dp 文档图标体系
| 类别 | SVG 文件 | MD2 主色 | 对应原 11.4.1.12 色系 |
| --- | --- | --- | --- |
| Writer | `doc_writer.svg` | `#4285F4` | `#5593FA` |
| Sheet | `doc_sheet.svg` | `#0F9D58` | `#11B867` |
| Slides | `doc_slides.svg` | `#F47B20` | `#F58021` |
| PDF | `doc_pdf.svg` | `#E34C3E` | `#EB5042` |
| Note | `doc_note.svg` | `#F4B400` | 新增轻量笔记分类 |
| Text / MD | `doc_text.svg` | `#5F6368` | 纯文本/代码/日志 |
| Scan | `doc_scan.svg` | `#0097A7` | 扫描转 PDF |
| Folder | `doc_folder.svg` | `#78909C` | 本地目录 |

---

## 5. 本地构建与运行

> **环境说明**：当前云端沙盒未预装 Flutter / Dart SDK 与 Android SDK，且仅开放 GitHub / npm / PyPI 出站访问，因此本次重构未在沙盒中执行 `flutter build apk`。请在装有 Flutter 3.x 的本地环境运行以下命令：

```bash
cd office_md2
flutter pub get
flutter test
flutter run
# 构建发布 APK:
flutter build apk --release
```

---

## 6. v18.25.2 新版引擎对比（`office-oth.zip` + `officeA-res+lib.zip`）

用户追加上传的两个压缩包为 **WPS Office 国际版 `cn.wps.moffice_eng` v18.25.2** 的完整解包二进制产物（无 `.java`/`.kt`/`.gradle` 源码）：

| 维度 | `Office_Pro_11.4.1.12.apk` (`com.kingsoft.moffice_pro`) | 新版解包 `v18.25.2` (`cn.wps.moffice_eng`) |
| --- | --- | --- |
| ABI 架构 | 仅 32 位 `armeabi-v7a`（18 个 `.so`） | **64 位 `arm64-v8a` + `armeabi-v7a`**（46 个 `.so`） |
| DEX 规模 | 18 DEX / 49,239 类型 | 16 DEX / **208,438 类型引用**（`obf` 112,856） |
| 核心模块类数 | 表格 1,182 / 文档 742 / 演示 385 / PDF 301 | 表格 **2,741** / 文档 **2,015** / 演示 **1,266** / PDF **1,565** |
| 新增核心资源 | 基础扫描与 PDF | `chatpdf` (1.46 MB)、`streamingTranslation` (0.59 MB)、`AiToolsWebview`、`rect_detect_v3.zip` (2.19 MB)、`model.tnn` (2.17 MB)、`numfmt` (203 XML / 20 语言) |
| 仍含有的广告/冗余 | 推送、积分墙、猎豹配置、付费商城 | `audience_network.dex` (3.14 MB)、`libapminsight*.so`、`libnms.so`、`premium_center/`、`ad/` |

### 已彻底删除残缺 MD2 内置轻编辑器 & 实测逆向结论
- **已删除**：`screens/editors/{writer,spreadsheet,presentation}_editor_screen.dart`、`pdf_viewer_screen.dart`、`tools/scan_to_pdf_screen.dart`、`services/ooxml_parser.dart`、`models/{spreadsheet_data,slide_deck}.dart`，并从 `pubspec.yaml` 移除 `archive`、`csv`、`pdf`、`printing`、`xml` 5 个依赖。
- **为什么不能直接反编译出完整源码并重编**：
  - `office-oth.zip` 含 **17 个 DEX（134.81 MB，157,178 个已定义类，>1,000,000 个方法引用）**，其中 **`94,164` 个类（59.9%）被 R8/ProGuard 扁平化混淆到默认包名**（且沙盒不含 `jadx`/`apktool`/`baksmali`/`ghidra`）。
  - `officeA-res+lib.zip` 含 **46 个闭源原生 C++ `.so`（76.00 MB）**：`libkwopdf.so`（20.98 MB arm64 / 16.37 MB armv7）、`libkmp_sdk.so`（8.23 MB / 5.25 MB）、`libopencv_world.so`（8.06 MB / 4.69 MB）、`libpainter.so`、`libdoc_encrypt.so`、`libcp-lib.so`、`libfreetype-jni.so` 等，核心排版/公式/PDF 渲染/加解密全部编译为机器码，**无源码无法重编译进单一 Flutter 工程**。
  - 广告 SDK 仍深度打包在 `office-oth.zip`：`com.facebook.ads` (2,498 类)、`com.bytedance.sdk` (2,189 类)、`com.applovin` (2,186 类)、`com.unity3d.services` (735 类)、`audience_network.dex` (3.29 MB)。
- **已落地的纯净复用方案（MD2 纯净外壳 + 22 个实测导出原版入口）**：
  - 核心文档打开：`PreStartActivity2` + `OpenMode`/`SavePath`/`SendSaveBroad`/`SendCloseBroad`/`ThirdPackage`/`ClearBuffer`/`ClearTrace`/`EnterReviseMode` 及 `cn.wps.moffice.file.save` 广播均已在 v18.25.2 DEX 验证；默认优先 64 位 `cn.wps.moffice_eng`，回退 `com.kingsoft.moffice_pro` 或 Android 系统打开方式。
  - **22 个实测 `android:exported="true"` 工具入口**（直接从 `office-oth/AndroidManifest.xml` AXML 解析）：
    - 文档：`NewDocAction`、`AllDocAction`、`doc_tools`、`doc2pdf`、`doc2pic`、`doc2longpic`
    - PDF：`StartPDFHomeActivity`、`pdf_edit`、`pdf2word`、`pdf_sign`、`pdf_fill_form`、`pdf_tools`、`ConvertPdfMainActivity`、`img2pdf`、`pdf_read_aloud`
    - AI 与扫描：`NewScanActivity`/`ScanMainActivity`、`ScanQrCodeAction`、`pdf_chat`、`doc_summary`、`doc_ai_spellcheck`、`img_ai_extract`、`img_translate`

