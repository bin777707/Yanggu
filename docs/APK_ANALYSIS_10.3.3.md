# Office 10.3.3（cn.wps.moffice_eng）分析与现代化重构建报告

> 来源：Google Drive `/Office/Office_10.3.3.apk`
> 分析时间：2026-12-25 · SHA-256 `cf2034b8c1a0a22bbc16ab97103ea0506231702eca6f827f21a35164656a8fd9`（33,530,048 B）

## 1. 原包静态分析摘要

| 指标 | 数值 | 说明 |
| --- | --- | --- |
| 包名 / 版本 | `cn.wps.moffice_eng` / `10.3.3`（code `198`） | 2018-05-04 构建（buildTools 25 / Android 7.1.1） |
| SDK 级别 | `minSdkVersion=14` / **`targetSdkVersion=23`** | Android 15+ 起**拒绝安装**（门槛 ≥24） |
| DEX | 15 个（约 31 MB） | 核心文档引擎，全部字节级保留 |
| 原生 `.so` | **9 个，仅 `lib/armeabi`（32 位 ARM，7.3 MB）** | 无任何 arm64-v8a 库 |
| `resources.arsc` | 11.38 MB | 173 个语言块（含大量外语） |
| `res/` | 5,954 个文件（未混淆命名） | 未使用 AndResGuard |
| `assets/` | numfmt 169 / template 72 / theme 17 / 其它 | 含广告与在线商城残留 |
| 清单组件 | **235 Activity / 17 Service / 7 Receiver / 4 Provider** | 大量广告、推送、云、付费组件 |
| 权限 | 18 项 | 含 INTERNET / 定位 / 悬浮窗 / 计费 / 账户 |
| `sharedUserId` | `cn.wps.moffice.share` | 换签名后必须剥除 |
| 主入口 | `cn.wps.moffice.documentmanager.PreStartActivity` | 保留（其上挂 `ksofatracking` 追踪深链） |

dex 字符串扫描命中的第三方 SDK：`mopub`、`facebook`、`sina/weibo`、`baidu`、`alipay`、`tencent (mm/tauth/open)`、`iflytek`、`qihoo`、`xiaomi/oppo/vivo/huawei` 推送、`tapjoy`、`gms/vending` 等——**全部为 2018 年前后的广告/登录/推送生态残留**。

## 2. targetSdk 决策（高版本安卓兼容核心）

| Android | API | 安装门槛（系统级） | 说明 |
| --- | --- | --- | --- |
| 14 | 34 | ≥ 23 | 原包 23 **恰好压线** |
| 15 | 35 | **≥ 24** | **原包被拒** `INSTALL_FAILED_DEPRECATED_SDK_VERSION` |
| 16 | 36 | ≥ 24 | 同上 |

**选定 targetSdk = 28**，理由：
- 通过 14/15/16 安装门槛，并为后续门槛抬升留余量；
- ≤28 在所有 Android 版本上**自动沿用传统存储行为**，与原版完全一致（无需 `requestLegacyExternalStorage`）；
- 避开 30（包可见性，影响分享/打开方式解析）、31（PendingIntent 可变性、组件 exported 强制、精确闹钟）、34（前台服务类型）三大老代码崩溃雷区——这些都需要改 dex 才能根治，无源码下抬高只会增加崩溃面；
- 同时回填 7 处 `android:exported="true"`（保持原默认语义），为将来任何进一步抬升铺路。

## 3. 原生库处置（v8a 架构现实与取舍）

| 库 | 大小 | dex 中 loadLibrary 引用 | 处置 |
| --- | ---: | --- | --- |
| `libkwopdf.so` | 5.11 MB | 有 | **保留**（PDF 引擎） |
| `libscanner.so` | 973 KB | 有 | **保留**（扫描） |
| `libdoc_encrypt.so` | 644 KB | 有 | **保留**（文档密码打开） |
| `libfreetype-jni.so` | 464 KB | 有 | **保留**（字体渲染） |
| `libOoxmlDecrypt.so` | 37 KB | 有 | **保留**（OOXML 解密） |
| `libKSOStatEncryption.so` | 243 KB | **0（死残留）** | 剔除 |
| `libgetuiext2.so` | 42 KB | **0（Getui SDK 不在 dex 中）** | 剔除 |
| `libweibosdkcore.so` | 26 KB | 有（组件已删，路径不可达） | 剔除 |
| `libBDRC4_V1_1.so` | 13 KB | 有（百度分享组件已删） | 剔除 |

**v8a 兼容性结论**：全部原生库为 32 位 `armeabi`，无源码无法重编译为 arm64。
- arm64-v8a 设备（含 32 位兼容层的绝大多数）：整包正常运行；
- **64 位专用机型**（Pixel 7+ 等）：安装与 Java 界面正常，依赖原生库的功能（PDF / 加密 / 扫描 / 字体）受限——属硬限制，已在 Release 说明中如实标注；
- 剔除 4 个废弃 SDK 库正是为了减少不可达的 `UnsatisfiedLinkError` 触面。
- 保留的 `.so` 改用 DEFLATE-9 压缩（`extractNativeLibs` 默认 true，安装时照常释放）。

## 4. 权限处置（18 → 5）

**剔除 13 项**：`INTERNET`、`ACCESS_NETWORK_STATE`、`ACCESS_WIFI_STATE`、`CHANGE_NETWORK_STATE`、`CHANGE_WIFI_STATE`、`GET_ACCOUNTS`、`MANAGE_ACCOUNTS`、`SYSTEM_ALERT_WINDOW`、`ACCESS_FINE_LOCATION`、`com.android.vending.BILLING`、`com.huawei.hwid.permission.ACCESS`、`INSTALL_SHORTCUT`、`UNINSTALL_SHORTCUT`（后两者为已废弃的桌面快捷方式广播权限）。移除 `INTERNET` 后由 Android 内核强制 100% 离线，广告/统计/推送即使有残留代码也无法联网。

**保留 5 项**：`WRITE_EXTERNAL_STORAGE`、`READ_EXTERNAL_STORAGE`（本地文件读写）、`CAMERA`（扫描）、`WAKE_LOCK`（渲染）、`READ_PHONE_STATE`（声明但运行时可拒，保留以避免老代码未知调用路径抛 `SecurityException`；无网环境下无实际数据外发）。

## 5. 组件处置（235+17+7 → 153+8+1）

**精确剔除 98 个**（逐一与解码清单核对过的显式名单，非模糊关键词）：

| 类别 | 数量 | 典型 |
| --- | ---: | --- |
| 广告 / 插屏 / 信息流 / 积分墙 | 19 | `InterstitialAdActivity`、`MobVistaTemp*`、`IntegralWalls*`、`WonderFulContentActivity`、`PushReadWebActivity` |
| 推送（华为 / 个推残留 / 穿透消息） | 9 | `PusherService`、`HuaWeiPushEventReceiver`、`PushPenetrateMsgReceiver`、`HWQuickActionService` |
| 云服务 / 网盘 / Dropbox / 漫游 | 21 | `CloudStorageActivity`、`WPSCloudDocsOpenActivity`、`DropboxLoginTransferActivity`、`HistoryVersionActivity` |
| 登录 / 授权（腾讯 QQ、小米、华为、谷歌、强制登录） | 11 | `com.tencent.tauth.AuthActivity`（含 `tencent100360965` 深链）、`GoogleSignInActivity`、`HuaweiLoginActivity` |
| 付费 / 会员 / 积分 / 钱包 | 15 | `PremiumActivity`、`WXPayEntryActivity`、`AlipayAuth`、`MyWalletActivity` |
| 在线模板 / 主题商城 | 8 | `foreigntemplate.ext.*`、`TemplateOnLineHomeActivity` |
| SharePlay 投屏协作（在线） | 6 | `SharePlayIndexActivity`、`StartPcControlerActivity`（含 3 条 `ksoapp` 深链） |
| 自更新 / 崩溃上传 / 反馈上传 / 下载中心 | 7 | `AppUpdateService`、`CrashLogSenderService`、`DownloadService` |
| 微博分享 SDK 入口 | 2 | `WeiboSdkBrowser`、`WBEntryActivity` |
| 其它（论坛、文件雷达提示浮层等） | — | `ForumHomeActivity`、`FloatTipsActivity` |

**保留原则**：编辑器活动（Writer/Spreadsheet/PDF/Presenter 全部 multiactivity）、文件浏览、扫描、压缩、口令、备份、拼写、TTS、4 个存储 Provider、`PreStartActivity` 主入口（仅摘除其 `ksofatracking` 追踪 intent-filter，MAIN/LAUNCHER 与 `moffice://` 深链原样保留）。

**注入 2 个**：`CrashInitProvider`（initOrder=999999，先于一切安装崩溃捕获）、`CrashReportActivity`（`:crash` 独立进程，零 WPS 初始化的诊断日志查看器，一键复制 Log）。

## 6. 资源与资产剔除

- **resources.arsc**：173 个外语 TYPE 块删除（保留默认 + `en*` + `zh*`），全局字符串池 113,622 → 16,121 条，**11.38 MB → 2.78 MB（-8.6 MB）**，全部资源 ID 不变。
- **资产**（99 个文件 / 2.68 MB 原始体积）：`dmc_config.json`（猎豹广告配置）、`tapjoy/`、`pushresources/`（摇一摇推送）、微博分享图与 `libwbsafeedit/`、QQ 分享配置、`template/html/` + `theme/html/`（在线商城 WebView，32+17 文件）、外语模板 `ar/iw/ja-JP/ru-RU`、旧签名 `META-INF/`。
- 保留：`numfmt/`、`builtinNumber/`、`dict/`（离线词典）、`custom/*.ttf`（符号字体）、`template/{default,zh-CN,pro}`（本地新建模板）、`dev/`（新建文档默认模板）。

## 7. 安全与诊断增强

- `android:name` → `com.yanggu.office.SafeApplication`：崩溃防护盾，`attachBaseContext` 最早安装 `CrashLogger`，再**反射委托**原版 `cn.wps.moffice.OfficeApp`（try/catch 包裹全部生命周期），并过滤离线拆除后会抛 NPE 的广告/统计类 `ActivityLifecycleCallbacks`；
- `sharedUserId` 剥除（换签名安装兼容）；`usesCleartextTraffic=false`；
- 任何未捕获异常 → 完整堆栈落盘 → `:crash` 进程弹出「崩溃检查与诊断日志」界面，可一键复制，显著减少真机排查轮次。

## 8. 构建与验证管线

`repack_v10/`（复用 v18 系列已验证的无损二进制 AXML 补丁与 ARSC 裁剪技术）+ GitHub Actions `repack_office_v10.yml`：

1. CI 从 Drive 拉取原包（size + SHA-256 双重门禁）；
2. `repack_v10.py`：清单补丁 → ARSC 裁剪 → 条目剔除 → `.so` DEFLATE-9 → 注入 `classes16.dex`（`javac`+`d8` 编译盾牌四件套）；
3. `aapt2 dump badging`（断言 targetSdk 28、INTERNET 等已消失）+ `aapt2 dump resources`（整表解析，兜底 ARSC 损坏）+ `apksigner verify`（v2/v3）+ `pyaxmlparser` 结构断言（包名/组件数/权限集/盾牌类/深链）；
4. 发布 GitHub Release `office-10.3.3-modern` + 可选回传 Drive `Office/产物`。

**本地结构验证已通过**：6,250 条目保留、99 条按策略剔除、零意外丢失；活动 153 / 服务 8 / 接收器 1 / Provider 5（原始元素）、权限恰为 5 项；staged 体积 26.2 MB（原 33.5 MB，**-21.7%**，未计真实注入 dex）。

## 9. 残留风险与真机建议

1. **64 位专用机型**上原生功能受限（§3），无法在无源码条件下根治；
2. 重签名 → 必须先卸载旧版（`sharedUserId` 已剥除，全新安装无冲突）；
3. 微信/QQ 分享入口保留了微信侧（`WXEntryActivity`），QQ 登录深链已删；若个别分享路径仍引用已删组件，`SafeApplication` + `:crash` 日志会捕获并展示，按日志一轮定位；
4. targetSdk 28 下通知渠道、后台限制等 O 行为生效——纯离线场景影响可忽略。
