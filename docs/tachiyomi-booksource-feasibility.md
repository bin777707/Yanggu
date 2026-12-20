# 接入 Tachiyomi 系书源可行性研究

> 研究对象：Aether（`app.aether`，Kotatsu 系 Android 漫画阅读器）
> 依据快照：`Aether-source-2026-12-16-bugfix-r7.zip`（2026-12-16）
> 研究日期：2026-12-17
> 目标：让 Tachiyomi 系书源（扩展插件）能像 LeviLauncher 装游戏本体 / Mod 那样**直接装进 Aether 程序内部**使用，无需系统安装、无需重新编译 Aether。

---

## 0. TL;DR（结论）

**完全可行，且已有成熟先例。** 推荐采用「**私有安装 + 类加载器**」方案：

> **2026-12-17 更新：零构建 Spike 已完成** —— 用 9 个真实扩展 APK 静态验证了本路线全部关键假设
> （manifest 契约、入口实例化、签名信任、类加载顺序、宿主 ABI 清单 38 类/123 方法引用），
> 详见 [docs/mihon-route-spike.md](mihon-route-spike.md) 与
> [`tools/spike-booksource/`](../tools/spike-booksource/)。

1. 把 Tachiyomi 扩展（本质是 dex 插件 APK）下载到 Aether 私有目录（`filesDir/exts/*.ext`），
   不经过系统安装器 —— 这正是 LeviLauncher「装进程序」的模式；
2. 在 Aether 内实现 **Tachiyomi 扩展 ABI**（`eu.kanade.tachiyomi.source.*` 等宿主 API），
   用 `DelegateLastClassLoader` 族类加载器动态加载扩展 dex；
3. 写一个 **适配层**，把 `Source`/`HttpSource` 包装成 Aether 的 `MangaRepository`，
   动态源名注册进现有的源管理（`MangaSourcesRepository` / DB）。

三个关键事实支撑这个结论：

| 事实 | 意义 |
| --- | --- |
| **Mihon 已实现「私有扩展」**：扩展以只读文件存于 `filesDir/exts/*.ext`，进程内类加载，不装系统 | 「装进程序」不是探索题，是移植题 |
| **Suwayomi 在纯 JVM 上跑同一个扩展包**（dex2jar + Android 兼容层） | Tachiyomi ABI 可以脱离 Tachiyomi 应用被第三方宿主实现 |
| **Aether 的源名/持久化已支持动态源**（`ExternalMangaSource` 的 `content:pkg/auth` 机制） | 接入第三类动态源，数据层改动很小 |

生态规模：仅 Keiyoushi 一家就有 **1,731 个扩展模块**（多语言、持续更新），全部以同一个 ABI 打包。

推荐补充路线：另起一个**规则式书源引擎**（Legado 风格 JSON 书源 + 内嵌 JS），作为轻量/低风险的第二来源，两者可共存（详见 §6）。

---

## 1. 需求解读

「Tachiyomi 系书源」= Tachiyomi / Mihon 生态的**扩展（Extension）**，中文社区叫"图源插件"。
它不是 JSON 订阅源，而是一个个编译好的 **dex 插件包**（APK 格式），从扩展仓库（如 Keiyoushi）下载安装。

「像 LeviLauncher 一样直接装进程序」= 参照 [LiteLDev/LeviLauncher-Android](https://github.com/LiteLDev/LeviLauncher-Android) 的做法：
把游戏 APK / Mod **导入启动器内部管理并运行**，而不是每个都走系统安装。
对应到书源：**扩展包导入 Aether 私有目录、进程内加载**，用户在应用内「安装/更新/卸载」书源，
而不是像经典 Tachiyomi 那样每个扩展都作为一个系统 App 出现在设置里。

---

## 2. Aether 现状盘点

### 2.1 现有源架构（三层）

```
┌──────────────────────────────────────────────────────────┐
│ UI 层：explore / details / settings(sources)             │
├──────────────────────────────────────────────────────────┤
│ 分发层：MangaRepository.Factory.createRepository(source)  │
│    MangaParserSource  → ParserMangaRepository            │
│    ExternalMangaSource→ ExternalMangaRepository          │
│    Local/Test/Unknown → 对应 Repository                  │
├──────────────────────────────────────────────────────────┤
│ 源实现层：                                                │
│  A. parsers 库（kotatsu-parsers 衍生，GPL-3.0）           │
│     1,261 个站点 parser，@MangaSourceParser 注解 + KSP    │
│     生成 MangaParserSource 枚举 + newParser 工厂          │
│  B. 外部插件（Kotatsu 协议）：独立 APK 里的                │
│     ContentProvider（action: app.aether.parser.          │
│     PROVIDE_MANGA / app.kotatsu.parser.PROVIDE_MANGA）， │
│     以 Cursor 协议查询，需系统安装插件 APK                 │
└──────────────────────────────────────────────────────────┘
```

关键接口：

- `app.aether.parsers.MangaParser`：`getList(offset, order, filter)` / `getDetails` / `getPages` /
  `getPageUrl` / `getFilterOptions` / `getFavicons` / `getRelatedManga` / `getRequestHeaders` /
  `resolveLink`，并实现 OkHttp `Interceptor`（图片解扰）。
- `MangaLoaderContext`：OkHttp、CookieJar、WebView `evaluateJs`、配置、位图工具 —— 全部是抽象类，
  意味着**运行时能力是注入式的**，为新源类型复用这些能力留好了口子。
- `MangaRepository`：应用层统一的源读取接口（CachingMangaRepository 带内存缓存）。

### 2.2 已具备的「动态源」基础

- `core/model/MangaSource.kt` 的 `MangaSource(name)` 反序列化器：按名字字符串还原源对象，
  已支持 `"content:pkg/authority"` 动态构造 `ExternalMangaSource` → **DB/备份里存的是源名字符串，不依赖枚举**；
- `explore/data/MangaSourcesRepository`：合并枚举源 + 外部动态源，支持启用/置顶/排序/NSFW 过滤；
- `MangaRepository.Factory`：`when (source)` 分发已有 `else -> null` 兜底。

⇒ 新增一种「扩展源（`ext:pkg` 之类的命名）」只需：新的 `MangaSource` 实现 + Factory 分支 +
SourcesRepository 接入，**数据层零迁移**。

### 2.3 技术底座

| 项 | 值 | 备注 |
| --- | --- | --- |
| minSdk / targetSdk | 23 / 36 | 动态加载需处理 Android 14+ 只读 DEX 限制（§4.4） |
| 网络 | OkHttp（含 TLS/DNS） | 与 Tachiyomi 扩展依赖一致，天然兼容 |
| HTML | Jsoup | 同上 |
| JS | WebView `evaluateJs` + 测试里 QuickJS | 规则引擎（方案 B）可直接复用 QuickJS 依赖 |
| 序列化 | kotlinx.serialization | 方案 B 的 JSON 书源解析可用 |
| 许可 | GPL-3.0（含 kotatsu-parsers） | 可合规引入 Apache-2.0 的 Mihon/Keiyoushi 代码（§7） |

---

## 3. Tachiyomi 系书源生态解析

### 3.1 扩展包 = dex 插件 APK

每个扩展是标准 APK（通常 0.5–5 MB），特征：

- `<uses-feature android:name="tachiyomi.extension" />`：标记为扩展；
- `meta-data`：
  - `tachiyomi.extension.class`：入口类名（`;` 分隔多个），实例化后是 `Source` 或 `SourceFactory`；
  - `tachiyomi.extension.factory`：可选工厂类；
  - `tachiyomix.extensionLib`：扩展 ABI 版本（float，现行 **1.6**，Suwayomi 兼容 1.3–1.6）；
  - `tachiyomix.name` / `tachiyomix.contentWarning`（0 安全 / 1 mixed / 2 NSFW）；
- `versionCode`（仓库索引里的 `code`）用于更新判断；
- 签名：与仓库 `signingKey`（证书 SHA-256）比对做信任管理。

### 3.2 宿主 ABI：扩展编译时引用、运行时由宿主提供

扩展用 `compileOnly` 依赖一套 **stub**（[keiyoushi/extensions-source](https://github.com/keiyoushi/extensions-source) 的 `:stub` 模块；
Mihon 侧对应 [`source-api` 模块](https://github.com/mihonapp/mihon/tree/main/source-api)），运行时这些类必须出现在**宿主的 ClassLoader** 里：

```
eu.kanade.tachiyomi.source.Source / CatalogueSource / SourceFactory
eu.kanade.tachiyomi.source.ConfigurableSource / UnmeteredSource / ResolvableSource
eu.kanade.tachiyomi.source.online.HttpSource / ParsedHttpSource
eu.kanade.tachiyomi.source.model.SManga, SChapter, Page, MangasPage, Filter, FilterList, ...
eu.kanade.tachiyomi.network.NetworkHelper / HttpException / GET,POST 等工具
androidx.preference.* （ConfigurableSource 的设置界面用，stub 版）
eu.kanade.tachiyomi.AppInfo
```

同时扩展自己**打进包内**的有：`keiyoushi.core`（网络增强、浏览器请求、镜像、工具）与其用到的三方库（OkHttp 扩展、kotlinx.serialization 等）。
`keiyoushi.core` 内部又把自有模型转换回 `eu.kanade.tachiyomi.source.model.*`——**最终对外 ABI 始终是 `eu.kanade.tachiyomi.*`**。

⇒ 宿主要兼容 Tachiyomi 系书源，**只需要实现这套 ABI + 类加载器**，与 Aether 自己的 parser 体系完全并行。

### 3.3 生态与仓库

- [Keiyoushi extensions-source](https://github.com/keiyoushi/extensions-source)：**1,731 个扩展模块**（截至 2026-12），Apache-2.0，社区活跃；
- 分发仓库（如 [keiyoushi/extensions](https://github.com/keiyoushi/extensions) 的 `repo` 分支）：
  `index.json`（+ `index.pb`、`release-assets.json`）列出 `name / pkg / apk / lang / code / version / nsfw / sources[]`，
  以及仓库签名公钥——应用侧加「扩展仓库 URL」即可拉列表、下载 APK、校验签名；
- Mihon 定义的 `ExtensionStore` 以 `signingKey` 绑定信任，这是现成的信任模型。

### 3.4 「装进程序」先例一：Mihon 私有扩展（Android，进程内）

[Mihon](https://github.com/mihonapp/mihon)（Apache-2.0，2.6 万星）的 `ExtensionLoader` 同时支持两种扩展：

1. **Shared**：经典模式，系统安装的 APK；
2. **Private**：`.ext` 文件放在 `context.filesDir/exts/`，**不经过 PackageInstaller**：
   - `getPackageArchiveInfo(path)` 读取未安装 APK 的 manifest/meta/签名；
   - 安装时 `copyAndSetReadOnlyTo()` —— 先写后置只读，满足 **Android 14+ 动态代码加载只读要求**；
   - 加载用 `DelegateLastClassLoaderCompat`：新系统用 `dalvik.system.DelegateLastClassLoader`，
     旧系统用自研 `DelegateLastPathClassLoader`（`PathClassLoader` 子类，查找顺序 = boot → 自身 dex → parent），
     保证扩展引用的 ABI 类解析到宿主、扩展自带的 `keiyoushi.core` 解析到自身 dex；
   - 反射 `Class.forName(...).getDeclaredConstructor().newInstance()` 得到 `Source`/`SourceFactory`；
   - 签名不信任则拒绝加载（`TrustExtension` + 仓库 signingKey）。

**这就是本需求的直接答案**：同样的 APK，Mihon 既可系统安装、也可作为 `.ext` 私有文件装进程序运行。

### 3.5 「装进程序」先例二：Suwayomi（桌面 JVM）

[Suwayomi-Server](https://github.com/Suwayomi/Suwayomi-Server) 在 JVM 上运行同一批扩展：

- `PackageTools.dex2jar` 把扩展 `classes.dex` 转成 jar，`URLClassLoader` 加载；
- 用 `AndroidCompat` 提供 `android.*` / `androidx.preference.*` 桩；
- 自己实现 `eu.kanade.tachiyomi.network`、`Source` 等 ABI（`server/src/main/kotlin/eu/kanade/tachiyomi/...`）；
- manifest 元数据用 `apk-parser` 直接解析 APK XML。

⇒ 证明 **ABI 面是稳定、可第三方实现的**（Suwayomi 兼容 lib 1.3–1.6 多个版本）。

---

## 4. 推荐方案 A：私有安装 + 类加载器（原生兼容 Tachiyomi 扩展）

### 4.1 总体架构

```
┌────────────────────────────────────────────────────────────────┐
│                        Aether 应用                              │
│                                                                │
│  ┌──────────────┐   ┌───────────────────┐   ┌───────────────┐  │
│  │ 书源商店 UI   │→ │ ExtensionRuntime   │→ │ filesDir/exts/ │  │
│  │ 仓库/安装/信任 │   │ Installer/Loader   │   │ *.ext (只读)  │  │
│  └──────────────┘   │ Trust / Updater    │   └──────┬────────┘  │
│                     └────────┬──────────┘          │ dex       │
│                              │ DelegateLastClassLoader        │
│                              ▼                                 │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │ tachiyomi-api shim（宿主内实现 eu.kanade.tachiyomi.* ABI）│  │
│  │   Source/HttpSource/SManga/SChapter/Page/Filter/Network… │  │
│  └───────────────────────────┬──────────────────────────────┘  │
│                              │ 适配器                            │
│  ┌───────────────────────────▼──────────────────────────────┐  │
│  │ TachiyomiMangaRepository : MangaRepository               │  │
│  │   HttpSource → getList/getDetails/getPages/...           │  │
│  │   FilterList ↔ MangaListFilter / FilterCapabilities      │  │
│  └───────────────────────────┬──────────────────────────────┘  │
│                              │                                 │
│  MangaRepository.Factory ← 新增分支（ext:pkg 动态源）           │
│  MangaSourcesRepository  ← 新增「已安装扩展源」来源              │
└────────────────────────────────────────────────────────────────┘
```

### 4.2 模块划分与改动清单

| 模块 | 内容 | 改动性质 |
| --- | --- | --- |
| `:tachiyomi-api`（新） | 以 Mihon `source-api`（Apache-2.0）为蓝本实现/移植 ABI：`Source`、`CatalogueSource`、`HttpSource`、`ParsedHttpSource`、`SourceFactory`、`SManga/SChapter/Page/MangasPage/Filter/FilterList`、`NetworkHelper`（内部转发到 Aether 的 OkHttp 客户端）、`HttpException`、`androidx.preference` 桩、`AppInfo` | 新增 |
| `:extension-runtime`（新） | `.ext` 安装（下载→校验签名→`copyAndSetReadOnlyTo`）、`DelegateLastClassLoaderCompat` 移植、`ExtensionLoader`（读 meta、实例化 Source）、信任管理（signingKey 白名单 + 首次信任交互）、更新检查（index.json 对比 `code`） | 新增 |
| 适配层 | `TachiyomiMangaRepository : MangaRepository` + 模型映射（见 4.3） | 新增 |
| `core/model/MangaSource.kt` | `MangaSource(name)` 增加 `"ext:..."` 前缀解析 → `TachiyomiMangaSource(pkg, sourceId)` | 小改 |
| `MangaRepository.Factory` | 增加 `is TachiyomiMangaSource -> TachiyomiMangaRepository(...)` 分支 | 小改 |
| `explore/data/MangaSourcesRepository` | 源列表并入已安装扩展的 Source（含 NSFW/contentWarning 过滤、置顶、排序） | 中改 |
| UI | 「书源商店/我的书源」页（仓库管理、安装/卸载/更新、信任、NSFW 开关、扩展设置页） | 新增 |
| 备份 | 扩展清单进备份（书源本身不备份，重装可恢复） | 小改 |

### 4.3 API 映射表（适配层核心）

| Tachiyomi | Aether | 说明 |
| --- | --- | --- |
| `CatalogueSource.fetchPopularManga(page)` | `getList(offset, SortOrder.POPULARITY, filter)` | page(1起) ↔ offset 换算 |
| `fetchLatestManga(page)` | `getList(offset, SortOrder.UPDATED, …)` | 或独立「最新」入口 |
| `fetchSearchManga(page, query, filters)` | `getList(offset, SortOrder.RELEVANCE, MangaListFilter(query=…))` | |
| `fetchMangaDetails(SManga)` + `fetchChapterList` | `getDetails(manga)` | SManga.url 是主键 |
| `fetchPageList(SChapter)` | `getPages(chapter)` | `Page.url` → `MangaPage.url` |
| `fetchImageUrl(page)`（若有） | `getPageUrl(page)` | |
| `SManga`（title/author/genre/status/description/coverUrl） | `Manga`（+ altTitles/tags/state 映射） | |
| `SChapter`（name/scanlator/date_upload） | `MangaChapter` | |
| `FilterList`（实例、带 state） | `MangaListFilterCapabilities` + `MangaListFilterOptions` + `MangaListFilter` | ⚠️ 双向转换：Aether 的 filter 是纯数据快照，Tachiyomi 的 `FilterList` 是带状态对象树（`Filter.Group/Select/Text/TriState/Sort`），适配层需为每个源维护 Filter 状态（每次查询重建/保存 state），这是**唯一有设计量的映射点** |
| `Source.name/lang` | `MangaSource` 的 title/locale | `supportsLatest` → sortOrders 集合 |
| 扩展 APK 图标（assets/res） | `getFavicons()` / 源列表图标 | `ApplicationInfo.loadIcon` 或 APK 资源解析 |

### 4.4 平台约束与技术要点

1. **Android 14+ 动态代码只读限制**（targetSdk 34+，Aether 是 36）：
   DEX 文件在写入后、加载前必须 `setReadOnly()`；先写 `.part` → 置只读 → rename（Mihon 的 `installPrivateExtensionFile` 就是这个流程）。加载前再兜底一次 `if (canWrite()) setReadOnly()`。
2. **类加载顺序**：必须「后委托」（delegate-last：boot → 扩展 dex → parent），
   否则扩展内 `keiyoushi.core` 等同名类会被宿主/父加载器吞掉或冲突。
   Mihon 的 `DelegateLastClassLoaderCompat`（含旧系统 backport，minSdk 23 可用）可直接移植。
3. **版本兼容矩阵**：按 `tachiyomix.extensionLib` 校验，建议先支持 **1.6**（现行主流），按需扩 1.3–1.5（Suwayomi 经验：老版本 API 面差异小）。
4. **依赖冲突**：Spike 实测扩展 **不打包** stdlib/协程/序列化/OkHttp/Jsoup（均为 compileOnly），版本策略简化为「宿主 classpath ≥ 扩展编译版本」。需**新增 RxJava 1.x**（Mihon 捆绑 `io.reactivex:rxjava:1.3.8`，1.4 代扩展的 `fetch*` 返回 `rx.Observable`；Mihon `source-api` 双代兼容——1.6 代用 `suspend get*`）。另注：`tachiyomi.extension.factory` 元数据在 1.4 时代是主题标签（"madara" 等）而非类名，只作信息用途。
5. **WebView 依赖**：部分 Keiyoushi 扩展经 `keiyoushi.core` 的 BrowserRequests 使用 `android.webkit` 过 CF/反爬；Aether 已有 WebView + CloudFlare 基建，shim 里按原生 WebView 提供即可（系统自带类，无需桩）。
6. **`ConfigurableSource`**：`androidx.preference` 桩接口 + 托管实现，把扩展设置存 Aether 的 prefs（按 pkg 命名空间）。
7. **图标/资源**：`getPackageArchiveInfo` + `ApplicationInfo.fixBasePaths`（Android 13+ 需手动补 sourceDir，Mihon 已有处理）。
8. **多线程/协程**：`Source` 方法是同步阻塞式，适配层包 `runInterruptible(Dispatchers.IO)`（与 `ExternalMangaRepository` 同款）。
9. **minSdk 23**：`PathClassLoader` 子类方案覆盖全版本；无需抬 minSdk。

### 4.5 安全模型

- **信任链**：仓库 signingKey（SHA-256）→ 扩展签名比对 → 首次安装交互确认（Mihon `TrustExtension` 模式）→ 本地白名单；卸载即删除 `.ext`。
- **风险本质**：dex 插件与宿主同进程同权限，**恶意扩展 = 完全接管应用**（读备份、改数据、任意网络）。这是 Tachiyomi 生态的固有风险，靠签名信任 + 官方仓库 + NSFW/内容警告缓解，**无法在进程内完全沙箱化**。
- **进阶选项（可选，二期）**：像现有 ContentProvider 外插件那样把扩展跑在 `:plugin` 隔离进程（`android:process=":plugin"` + AIDL），获得进程级隔离；代价是 Binder 序列化成本与实现复杂度。路线图里作为 M3 备选。
- **NSFW**：沿用 contentWarning 元数据 + 全局开关（Aether 已有 `isNsfwContentDisabled`）。

### 4.6 主要风险与对策

| 风险 | 等级 | 对策 |
| --- | --- | --- |
| ABI 面随 lib 版本演进（1.3→1.6→未来 2.x） | 中 | shim 集中一处；版本白名单 + 拒绝加载提示；跟踪 Mihon `source-api` 变更 |
| 扩展违规引用宿主内部类（Injekt/内部 util） | 中 | Keiyoushi 现行规范只允许 stub 面；对历史扩展做兼容垫片（stub 里补常见内部类）；失败扩展隔离报错不拖垮整体（`loadExtensionCatching` 模式） |
| OkHttp/Jsoup/stdlib 版本错位 | 中 | 宿主依赖版本 ≥ 扩展编译版本；启动自检 + CI 里用主流扩展做冒烟测试 |
| 恶意/篡改扩展 | 高 | 签名信任链 + 仅信任已确认仓库 + 二次校验哈希 |
| Google Play 政策（动态加载/版权） | 中 | 主分发渠道 GitHub（现状）；不内置、不推荐盗版源，立场与 Tachiyomi 相同 |
| 版权与法律（灰色地带） | 中 | 仅提供「加载能力」，书源由用户自行添加；文档明示合规责任（§7） |

---

## 5. 方案对比

| | A. 私有安装 + 类加载器（推荐） | B. 规则式书源引擎（Legado 式） | C. 维持 ContentProvider 外插件 | D. Fork/移植 Tachiyomi 源码 |
| --- | --- | --- | --- | --- |
| 兼容存量书源 | ✅ 直接用 1,731+ Keiyoushi 扩展 | ❌ 需按规则重写 | ❌ 仅 Kotatsu 协议插件 | ✅ |
| 「装进程序」体验 | ✅ `.ext` 私有目录 | ✅ JSON 导入 | ❌ 仍需系统装 APK | ✅ |
| 书源制作门槛 | 高（Kotlin） | 低（JSON+JS） | 高 | 高 |
| 实现量 | 中（shim+loader+adapter，可移植 Mihon 代码） | 中（规则解析器+JS 引擎） | 已存在 | 极大（等于换 App） |
| 安全风险 | dex 进程内，靠签名信任 | JSON 解释执行，可沙箱 | 进程隔离 ✅ | 同 A |
| 对 Aether 现有架构侵入 | 小（并行新增） | 小 | 无 | 全盘 |
| 结论 | **主路线** | **补充路线** | 保留兼容 | 不推荐 |

> 说明：A 与 B 不互斥。B 的产出（规则引擎、书源商店 UI、仓库协议）与 A 共享 60% 以上 UI/安装管线。

---

## 6. 方案 B 概要：规则式书源引擎（补充路线）

若目标扩展到「小说/轻小说」或希望书源人人可写，可加一个 **JSON 规则书源**引擎：

- **格式**：参考 Legado（[gedoor/legado](https://github.com/gedoor/legado)，GPL-3.0）书源结构：
  `bookSourceName / bookSourceUrl / bookSourceType / searchUrl / ruleSearch / ruleBookInfo / ruleToc / ruleContent / ruleExplore / loginUrl / header / jsLib`；
  规则支持 CSS 选择器、JSONPath、XPath、正则，及 `<js>…</js>` 内嵌 JS；
- **JS 引擎**：QuickJS（Aether 测试已依赖 `libs.quickjs`，可升级为正式依赖）或 Rhino（成熟、可直接 Java 互操作）；沙箱：禁网络（网络统一走宿主 OkHttp 代理方法 `java.ajax`）、禁文件、限时；
- **安装体验**：`.json`/剪贴板/URL 导入 + 书源仓库订阅 —— 同样是「装进程序」，且比 dex 更安全；
- **与 Aether 对接**：实现 `RuleBasedMangaParser : MangaParser`（或直接 `MangaRepository`），
  复用 `MangaLoaderContext` 的 OkHttp/WebView/evaluateJs；
- **兼容 Legado 书源**：结构照抄可获得社区海量存量书源；JS API 子集兼容（`java.*`、`result`、`baseUrl` 变量）即可跑通大部分书源，属可选目标。

---

## 7. 许可与合规

- **许可兼容**：Aether 为 GPL-3.0；Mihon（含 `source-api`、`ExtensionLoader`）与 Keiyoushi 扩展/ABI 为 **Apache-2.0**，
  可将代码并入 GPL-3.0 项目（保留版权声明与 NOTICE 即可）；kotatsu-parsers 为 GPL-3.0（已在用）。
  Legado 为 GPL-3.0，方案 B 若参考实现需同样以 GPL-3.0 开源。
- **版权立场**：与 Tachiyomi/Mihon 相同——只提供「阅读器 + 书源加载能力」，不内置、不推荐侵权内容源；
  书源由用户自行从第三方仓库安装。文档/商店页需明示用户自行承担内容合规责任。
- **Google Play**：动态加载 dex 的插件机制在 Play 政策下属于灰色（自更新代码限制针对「替换自身 APK」，插件化通常可过审；
  但版权风险是更大的下架因素）。建议维持 GitHub/官网分发为主（现状），Play 上架另行评估（可考虑商店版关闭扩展安装）。

---

## 8. 工作量估算与路线图

> 按 1 名熟悉本代码库的 Android 开发全职估算（人周）。

| 里程碑 | 内容 | 估时 |
| --- | --- | --- |
| **M0 · Spike（可行性验证）** | 手动放 1 个 Keiyoushi APK 到 `filesDir/exts/`，移植 `DelegateLastClassLoaderCompat` + 最小 `source-api` stub，反射加载并跑通 `fetchPopularManga` 打到 Logcat | **1–2 周** |
| **M1 · 核心链路** | `:tachiyomi-api` shim 完整化（含 Filter/Network/preference 桩）、Loader/Installer（只读写入、签名校验）、`TachiyomiMangaRepository` 适配器、`MangaSource(name)`/Factory/SourcesRepository 接入、本地导入/卸载/列表 UI | **4–6 周** |
| **M2 · 书源商店** | 扩展仓库（index.json 拉取/多仓库）、下载安装/更新、信任管理 UI、NSFW/内容警告、扩展设置页、备份项、通知栏更新提醒 | **3–4 周** |
| **M3 · 稳定与拓展** | 兼容矩阵（lib 1.3–1.6）、WebView 类扩展适配、崩溃隔离、指标与错误上报；备选：隔离进程沙箱 | 持续 |
| **B 路线（可并行）** | 规则引擎 + Legado 书源兼容 + 导入 UI | **4–6 周** |

**M0 的验收标准**（决定是否全量投入）：任选 3 个主流扩展（如一个 Madara 系、一个 JSON API 系、一个多源 Factory 系），
在真机上完成「导入 → 列表 → 详情 → 章节 → 图片」全链路。

---

## 9. 风险清单（汇总）

1. ABI 演进（lib 版本）导致老扩展失联 → 版本白名单 + 兼容垫片 + 跟踪上游。
2. 恶意扩展安全事件 → 签名信任链 + 仓库白名单 + （可选）隔离进程。
3. 依赖版本错位（OkHttp/stdlib）引发 NoSuchMethodError → CI 冒烟测试集。
4. 扩展滥用 WebView/JS 绕过限制 → 权限提示与运行日志审计（低优先级）。
5. 法务/商店合规 → GitHub 分发 + 免责声明 + 不内置侵权源。
6. 双源体系长期维护成本（kotatsu parser + tachiyomi 扩展）→ 适配层薄、ABI 面集中在一个模块，可控。

---

## 10. 参考资料

| 资料 | 链接 | 用途 |
| --- | --- | --- |
| Mihon（Tachiyomi 继任者，Apache-2.0） | https://github.com/mihonapp/mihon | `source-api` ABI、`ExtensionLoader` 私有扩展实现、`DelegateLastClassLoaderCompat` |
| Keiyoushi 扩展源码（1,731 模块，Apache-2.0） | https://github.com/keiyoushi/extensions-source | 扩展构建/ABI stub（`:stub`、`core`）、KSP `SourceProcessor` |
| Keiyoushi 扩展仓库（分发索引） | https://github.com/keiyoushi/extensions | `index.json` 仓库协议、签名信任 |
| Suwayomi-Server（JVM 宿主，MPL-2.0） | https://github.com/Suwayomi/Suwayomi-Server | `PackageTools.dex2jar` + AndroidCompat：第三方宿主运行扩展的先例 |
| Legado 阅读（GPL-3.0） | https://github.com/gedoor/legado | 规则式 JSON 书源格式（方案 B） |
| LeviLauncher-Android（Apache-2.0） | https://github.com/LiteLDev/LeviLauncher-Android | 「导入即运行」交互范式的参照 |
| Android 14 动态代码加载限制 | https://developer.android.com/about/versions/14/behavior-changes-14 | DEX 只读要求（targetSdk 34+） |

---

*附注：本报告基于 2026-12-16 的 Aether r7 源码快照与上述仓库当日状态。实施前建议以 M0 Spike 复核标注为「待验证」的依赖版本细节（§4.4 第 4 条）。*
