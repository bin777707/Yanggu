# Mihon 路线 Spike：真实扩展 APK 静态验证（零构建）

> 方法：**不编译任何 Android/Kotlin 代码**，直接对社区真实分发的 Tachiyomi 扩展 APK 做静态逆向，
> 验证「Mihon 私有扩展」加载路线的每一项假设。
> 工具：`tools/spike-booksource/inspect_extension.py`（Python + androguard + 内置迷你 dex 解析器）。
> 日期：2026-12-17；结论：**路线成立，宿主 ABI 清单已精确到成员签名级（38 类 / 123 方法引用）**。

---

## 1. 样本

| 样本 APK | 类型 | 说明 |
| --- | --- | --- |
| `tachiyomi-all.batoto-v1.4.33` | SourceFactory 多源 | 工厂产出 106 个源 |
| `tachiyomi-all.mangadex-v1.4.192` | SourceFactory 多源 | 53 个语言镜像源 |
| `tachiyomi-all.comickfun-v1.4.41` | SourceFactory 多源 | 41 个源 |
| `tachiyomi-all.mangaplus-v1.4.49` | SourceFactory | protobuf API 站 |
| `tachiyomi-all.bilibilicomics-v1.4.12` | SourceFactory | GraphQL/REST 站 |
| `tachiyomi-all.webtoons-v1.4.41` | SourceFactory | Jsoup 解析站 |
| `tachiyomi-en.madaradex-v1.4.33` | 单源（Madara 主题） | multisrc 主题型 HTML 抓取 |
| `tachiyomi-all.komga-v1.4.50` | SourceFactory | 自建服务器连接器（鉴权） |
| `tachiyomi-all.kavita-v1.4.13` | SourceFactory | 自建服务器连接器（鉴权） |

来源：GitHub 仓库内联 APK（`FlaminSarge/keiyoushi-extensions` 的 `repo` 分支快照 1,164 个包；
`tachiyomiorg/extensions` 归档仓库 4 个包）。均为真实发布物、真实签名。
注：现行 Keiyoushi（lib 1.6）APK 以 GitHub Release 分发，沙箱网络不允许下载 release 资产，
故样本为 lib **1.4 时代**格式；1.6 时代的 manifest/ABI 差异通过 Mihon `ExtensionLoader`、
Suwayomi `PackageTools`、Keiyoushi 现行 `:stub` 与第三方项目 Kototoro 的集成文档交叉核对（§5）。

---

## 2. 假设逐项验证

### 2.1 manifest 契约 — ✅ 9/9 全部符合 Mihon 加载器预期

| 键 | 观察值 | 与 Mihon `ExtensionLoader` 对照 |
| --- | --- | --- |
| `<uses-feature android:name="tachiyomi.extension"/>` | 9/9 | `isPackageAnExtension()` 检查点 ✅ |
| `tachiyomi.extension.class` | 9/9，多为相对类名 `.BatoToFactory` | 加载器 `pkgName + "."` 前缀补全逻辑 ✅（实测确认相对命名是常态） |
| `tachiyomi.extension.class` 多入口 | 支持 `;` 分隔 | 与加载器 `split(";")` 一致（样本均为单入口） |
| `tachiyomi.extension.factory` | 6 个为主题标签（`madara`/`webtoons`/`bilibili`…），3 个为空 | **注意：1.4 时代该值是 multisrc 主题名，不是类名**；Mihon 只把它存为 `pkgFactory`（信息性）。实例化入口永远是 `extension.class` ✅ |
| `tachiyomi.extension.nsfw` | 9/9（"0"/"1"） | 旧版 NSFW 标记；现行格式另有 `tachiyomix.name` / `tachiyomix.extensionLib` / `tachiyomix.contentWarning`（见 §5） |
| `hasReadme` / `hasChangelog` | 部分存在 | 信息性 |

### 2.2 入口类可实例化 — ✅ 9/9

- 入口类全部真实存在于 dex 中；
- **全部带公共无参构造 `<init>()V`** —— 与 Mihon 的
  `Class.forName(it, false, classLoader).getDeclaredConstructor().newInstance()` 完全匹配；
- 7/9 是 `SourceFactory`（`createSources()`），2/9 是直接 `Source`；
- multisrc 主题代码（如 `eu.kanade.tachiyomi.multisrc.madara.Madara`）**打进扩展 dex**，
  其上层基类（`ParsedHttpSource`）**不打包、由宿主提供** → 类加载必须是
  「boot → 扩展 dex → parent」的 delegate-last 顺序（与 Mihon `DelegateLastClassLoaderCompat` 一致）。

### 2.3 签名信任 — ✅ 可行

9 个 APK 全部 APK Signature Scheme v2 签名，共 **2 个不同证书**：
Keiyoushi 证书（`sha256:9add655a…`，7 个包）与旧 tachiyomiorg 证书（`sha256:7ce04da7…`，2 个包）。
→ 「仓库 signingKey ↔ 扩展签名」的信任模型（Mihon `TrustExtension`/`ExtensionStore`）有真实数据支撑。

### 2.4 依赖打包真相 — ✅ 类加载器与运行时义务明确

dex 内**定义 vs 仅引用**统计（0 = 不打包，必须宿主提供）：

| 依赖族 | 打包进 APK | 仅引用（宿主必须提供） | Aether 现状 |
| --- | --- | --- | --- |
| kotlin-stdlib | 0 | 15–38 类/包 | ✅ 已有 |
| kotlinx-coroutines / serialization | 0 | 6–40 | ✅ 已有 |
| okhttp3 / okio | 0 | 2–22 | ✅ 已有 |
| jsoup | 0 | 1–5 | ✅ 已有 |
| **rxjava1（`rx.Observable`）** | 0 | 3–8 处引用 | ❌ **需新增**（Mihon 捆绑 `io.reactivex:rxjava:1.3.8`） |
| gson | 0 | 0（样本弃用 gson，已迁 kotlinx.serialization） | — |
| androidx.preference | 0 | 3–8 | ❌ 需提供桩（`ConfigurableSource` 设置界面） |
| 扩展自身 + multisrc 主题码 | ✅ 打包 | — | delegate-last 的原因 |

结论：扩展 APK 平均仅 67–143 KB，**几乎是纯代码包**；运行时类路径（stdlib、协程、序列化、
OkHttp、Jsoup、RxJava1）与 ABI 类全部由宿主注入。Aether 只缺 RxJava1 与 preference 桩两项。

### 2.5 宿主 ABI 清单 — ✅ 已精确导出（M1 的实现规格）

9 个 APK 引用而未打包的 `eu/kanade/tachiyomi/**` + `androidx/preference/**` 共 **38 个类、123 个方法引用、3 个字段引用**，
完整清单见 [`tools/spike-booksource/abi-union-1.4.txt`](../tools/spike-booksource/abi-union-1.4.txt)。要点：

```
eu.kanade.tachiyomi.source.model.*   SManga/SChapter/Page/MangasPage/Filter(8 种嵌套)/FilterList + Companion
eu.kanade.tachiyomi.source.*         SourceFactory / ConfigurableSource / UnmeteredSource
eu.kanade.tachiyomi.source.online.*  HttpSource / ParsedHttpSource（含 popularMangaRequest/Parse 等虚方法全集）
eu.kanade.tachiyomi.network.*        NetworkHelper(getClient/getCloudflareClient)、RequestsKt(GET/POST)、
                                     OkHttpExtensionsKt(asObservable/asObservableSuccess)、
                                     RateLimitInterceptorKt、SpecificHostRateLimitInterceptorKt
eu.kanade.tachiyomi.util.JsoupExtensionsKt  asJsoup(Response): Document
eu.kanade.tachiyomi.AppInfo          INSTANCE + versionCode/versionName
androidx.preference.*                9 个桩类（CheckBox/EditText/List/MultiSelect/Preference/Screen/Switch…）
```

模型类细节（shim 必须逐字对齐）：Kotlin 属性名带时代特征 —— `thumbnail_url`、`chapter_number`、
`date_upload`（snake_case），Companion 工厂 `SManga.create()`，`Page` 构造器含默认参数合成
（`DefaultConstructorMarker`）。**直接照抄 Mihon `source-api` + Keiyoushi `:stub` 是最稳做法**
（均为 Apache-2.0，可并入 GPL-3.0 项目），而不需要手工最小化。

### 2.6 API 代际（1.4 vs 1.6）— 影响 shim 设计

- **1.4 时代**：扩展覆写 `popularMangaRequest/Parse` 等，`fetch*` 返回 **`rx.Observable`**（RxJava1）。
- **1.6 时代**（现行 Keiyoushi）：改为 **`suspend getPopularManga/getLatestUpdates/getSearchManga/
  getMangaUpdate/getPageList`**，新增 `SMangaUpdate`、`UpdateStrategy`、`SourceTracker`、`RateLimited`、
  `RefreshContext`、`fetchPageText` 等成员；`fetch*`/Rx 版本在 Mihon `source-api` 中保留为 `@Deprecated`。
- Mihon `source-api`（2026-12 现状）**同时包含两代 API**（`HttpSource` 里 `import rx.Observable` 的
  `fetch*` 与 `suspend get*` 并存）→ Aether 的 shim 以 Mihon `source-api` 为蓝本即可天然双代兼容。
- 第三方项目 **Kototoro（Tsundoku）** 的集成计划（2026-08）独立得出相同结论：
  精确支持 ABI 1.4 / 1.6，严格按 manifest 特征识别生态，单源与工厂逐一验证，
  系统 APK 与私有 APK 并存时高版本优先 —— 与本 spike 相互印证（详见 §6）。

---

## 3. 对 M1 的直接输出（更新后的实施要点）

1. **shim 三件套**：`source-api`（Mihon 蓝本）+ Keiyoushi `:stub` 的 `androidx.preference` 桩 +
   RxJava 1.3.8 运行时。目标：`abi-union-1.4.txt` 中 38 类全部可解析。
2. **加载器**照 Mihon `ExtensionLoader` 五步走：
   `getPackageArchiveInfo`（Android 13+ 补 `sourceDir`）→ feature/meta 校验（`tachiyomix.extensionLib`
   白名单 1.3–1.6）→ 签名信任 → `copyAndSetReadOnlyTo`（Android 14+ 只读）→
   `DelegateLastClassLoaderCompat` + `Class.forName(...).getDeclaredConstructor().newInstance()`。
3. **实例化契约**已验证：相对类名补全、`Source`/`SourceFactory` 双形态、无参构造。
   工厂返回的每个源单独校验（Kototoro 的教训：工厂可能混入不合法对象）。
4. **风险表更新**：
   - ~~「依赖版本错位」~~ → 实测扩展不打包任何三方库，版本策略简化为「宿主 classpath ≥ 扩展编译版本」；
     需新增 RxJava1（1.3.8）。
   - 新增关注点：`tachiyomi.extension.factory` 在 1.4 时代为主题标签而非类名，shim 不应尝试实例化它。

## 4. 本 spike 的局限（诚实声明）

- 样本为 lib 1.4 时代（沙箱无法下载 GitHub Release 资产；1.6 时代 APK 仅以 Release 分发）。
  1.6 的 manifest 键与 ABI 差异来自三方交叉核对（Mihon 加载器源码、Suwayomi 常量、
  Keiyoushi 现行 `:stub`/manifest 模板、Kototoro 文档），置信度高，但 M0 落地时仍应以
  1–2 个真实 1.6 APK 复核（可在有外网的机器上用同一脚本验证：`inspect_extension.py x.apk`）。
- 静态分析不覆盖运行期行为（WebView 反爬、`NetworkHelper` 期望的 OkHttpClient 配置等），
  这些留待 M0 运行时 spike。

## 5. 交叉核对来源

| 来源 | 核对内容 |
| --- | --- |
| Mihon `app/.../extension/util/ExtensionLoader.kt` | 加载五步、私有 `.ext`、只读写入、delegate-last、信任模型 |
| Mihon `source-api` 模块（`Source.kt`/`HttpSource.kt`） | 1.6 suspend API + 1.4 rx `fetch*` 并存、双代兼容蓝本 |
| Mihon `gradle/libs.versions.toml` | `io.reactivex:rxjava:1.3.8`（宿主提供 Rx） |
| Keiyoushi `extensions-source` `:stub`/`core`/`common/AndroidManifest.xml` | 现行 ABI 桩、manifest 键（`tachiyomix.extensionLib` 等） |
| Suwayomi `PackageTools.kt` | 第三方宿主先例、lib 1.3–1.6 矩阵 |
| Kototoro `tsundoku-extension-integration-plan-2026-08.md`（`Kototoro-app/Kototoro`） | 双生态集成计划、1.4/1.6 兼容结论、系统/私有 APK 优先级 |

## 6. 结论

**「Mihon 路线」在 Aether 上落地的全部关键假设已用真实扩展包验证成立**：
manifest 契约、入口实例化、签名信任、类加载顺序、运行时依赖注入、ABI 清单均有实证数据。
下一步是 §3 的 M1 实现（预计 4–6 周），或先在有外网的环境跑 1.6 APK 复核脚本。
