# Aether 改名与全量迁移记录（基于 Kotatsu 9.4.1）

## 一、应用本体（已完成）
- 包名 / namespace / applicationId：`org.koitharu.kotatsu` → `app.aether`（debug / nightly 后缀保留）。
- Kotlin 源码目录、import、R 引用、Manifest、混淆规则、Room schema 全部同步。
- 类名 / 资源名：`KotatsuApp`→`AetherApp`，`KotatsuColors`→`AetherColors`，`Theme.Kotatsu`→`Theme.Aether`，`kotatsu_*`→`aether_*`。
- 应用显示名 Aether；所有语言字符串中的 Kotatsu 已替换。图标未改。
- URL scheme `kotatsu://` → `aether://`（含 OAuth 回调），`kotatsu+kitsu` → `aether+kitsu`；分享链接 `aether://manga?...`。
- 数据库文件 `kotatsu-db` → `aether-db`（与原版数据隔离）。
- 第三方漫画源插件 Intent：`app.kotatsu.parser.PROVIDE_MANGA` → `app.aether.parser.PROVIDE_MANGA`。
  **注意**：原版 Kotatsu 的第三方源插件需要按新协议适配，否则不可用。

## 二、「关于」与链接清理（已完成）
- 「关于」页移除：用户手册、GitHub 源码、Weblate 翻译、Telegram 群组入口，及对应的常量和点击处理。
- Manifest 中指向 kotatsu.app 的 https App Links 已删除。
- 删除上游 GitHub 工作流（站点部署）与 `.weblate`；Issue 模板中指向上游的链接已移除。
- README / CONTRIBUTING 已重写，不含上游链接。
- Telegram 备份：删除指向上游机器人的「打开机器人」链接（`tg_backup_bot_name` 已删除）。上传功能仍使用你在 `local.properties` 中配置的 `tg_backup_bot_token`。
- 崩溃上报（ACRA）：不再向上游 `bugs.kotatsu.app` 发送，上游 ACRA 账号密码（`acra_login/acra_password`）已删除，上报功能直接关闭（`enabled = false`）。
- 翻译文件 values-pt 中两条误填的 Weblate 链接已恢复为英文原文。

## 三、全量迁移：外部依赖内置（已完成）
- **漫画源库 kotatsu-parsers**（commit `4d1e521aef`）已整体移入 `parsers/`，作为复合构建（`includeBuild`）接入：
  - 包名 `org.koitharu.kotatsu.parsers` → `app.aether.parsers`；模块 `kotatsu-parsers-ksp` → `aether-parsers-ksp`；group `app.aether`。
  - 原 JitPack 依赖 `com.github.KotatsuApp:kotatsu-parsers` 已移除，改为 `app.aether:aether-parsers` 替换到本地模块。
  - 去掉了上游的 CI 工作流、Issue 模板、summary 生成与 jitpack 配置；README / CONTRIBUTING 重写。
  - 修正了库内一个误留的 `org.koitharu.kotatsu.core.parser.CSSBackground`（现为 `app.aether.parsers.util.CSSBackground`）。
  - 库内 `UserAgents.KOTATSU`（`Kotatsu/6.8 ...`）改为 `UserAgents.AETHER`（`Aether/9.4.1 ...`）。
    **风险**：个别站点若曾对 Kotatsu UA 放行，改名后可能被拦截。如遇到，可把 UA 改回通用浏览器 UA。
  - 库内错误提示 “blocking Kotatsu” 等文字已改为 Aether。
- **SubsamplingScaleImageView 分支**（`KotatsuApp/subsampling-scale-image-view` @ `376930523c`，Apache-2.0）已内置为 `ssiv/` 模块，去掉了 Jitpack 依赖。包名 `com.davemorrissey.labs.subscaleview` 为原作者包名，保留。LICENSE 已附带。

## 四、仍保留的外部资源（无法在本地替换，需要你处理）
1. **Discord Rich Presence**：`discord_app_id` 为上游的 Discord 应用（展示名可能仍是 Kotatsu）；`app_icon_url` 仍指向上游仓库的图标（图标暂不改）。
2. **OAuth 凭据**：Shikimori / AniList / MyAnimeList / Kitsu 的 client id/secret 属于上游账号。请到各平台注册自己的应用后替换。
3. **同步服务器**：上游 `sync.kotatsu.app` 已从列表移除，默认值变为第三方的 `moe.shirizu.org`。请决定默认服务器或自建。
4. **检查更新**：`github_updates_repo` 为占位符 `OWNER/Aether`（nightly 为 `OWNER/Aether-Nightly`），发布前请改成你的仓库。
5. **第三方依赖**（非 Kotatsu 项目）：`com.github.dead8309:KizzyRPC`（Discord RPC 库）；`com.github.Koitharu:WorkInspector`（仅 debug 构建使用，作者个人库）。
6. **parsers 的 JDK 工具链**：库仍为 `jvmToolchain(8)`（与上游一致），本机需要 JDK 8 或允许 Gradle 自动下载。
7. **许可证**：LICENSE（GPL-3.0）、SSIV 的 Apache-2.0 LICENSE 与原作者版权声明均保留。GitHub 发布时需补充「Kotatsu 二次开发」声明。

## 五、未验证
- 沙箱中没有 Android SDK，未能执行 Gradle / Kotlin 编译。新增的 composite build、`ssiv` 模块、`parsers` 模块都未经编译验证，**请先在本机执行 `./gradlew :app:assembleDebug`**，并重点检查 parsers 的 JDK 8 工具链与 KSP 生成步骤。
- 已验证：全部 XML 可解析；`tools/check_source.py` 8/8 通过；仓库中不再有 Kotatsu 标识，仅剩第四节列出的外部资源与 GPL 归属文字。


## 追加更新（插件协议 / 清理）

- **外部插件发现**：`MangaSourcesRepository.getExternalSources()` 同时查询 `app.aether.parser.PROVIDE_MANGA` 与旧的 `app.kotatsu.parser.PROVIDE_MANGA`，按 authority 去重，以兼容现有 Kotatsu 协议插件（如 kof70/mangasorigines-sources）。
- **Discord RPC**：移除 `app_icon_url`（指向上游 GitHub 的图标链接），小图标不再设置；大图标（封面）保留。Kizzy 的 `Assets` 对 `smallImage` 的默认值需在编译时确认。
- **Account type / 同步权限**：`account_type_sync` 改为 `app.aether.sync` / `app.aether.debug.sync` / `app.aether.nightly.sync`。已有账号需要重新登录。
- **清理**：删除所有语言中已无引用的 `about_app_translation*` 字符串（原指向 Weblate）。删除 `parsers/build.gradle.kts` 中空的 `ksp { }` 块。
- **ssiv**：确认已是本地 `ssiv/` 模块（settings.gradle 中 `project(':ssiv')`），版本目录中已无 JitPack 坐标。

## 仍需决定 / 处理

1. GitHub 仓库名（`OWNER/Aether`、`OWNER/Aether-Nightly`）。
2. Telegram 备份功能：完全删除，或改用 Aether 自有 bot。
3. 默认同步服务器列表（第一项仍为第三方 `moe.shirizu.org`）。
4. OAuth 回调地址 `aether://…` 需在 AniList / MAL / Shikimori / Kitsu 开发者后台更新。
5. 保留的第三方依赖：`com.github.dead8309:KizzyRPC`、`com.github.Koitharu:WorkInspector`（仅 debug，作者个人库）。
6. 上游 OAuth client id / secret 仍在 constants.xml 中，需要换成 Aether 自己的凭据。
7. 数据库文件名改为 `aether-db`，已有用户数据库不会被读取。
8. 未编译、未在设备上测试。交付包中的 APK 与文档已过时（交付包目录在当前环境中不存在，需从原 zip 重新处理）。
9. parsers README 保留了 “Originally derived from kotatsu-parsers” 的许可归属说明（GPL 要求），属于文字而非链接；是否保留需要你确认。


## 决定与执行（第二轮）

- **Telegram 备份：完全删除。** 删除 `TelegramBackupUploader.kt`；移除 PeriodicalBackupService / 设置 Fragment / ViewModel 中的 Telegram 逻辑；移除 AppSettings 中的 TG 键；移除 `pref_backup_periodic.xml` 的 Telegram 分组；删除所有语言中的 Telegram 相关字符串。
- **同步服务器：默认无。** `sync_url_list` 现为空数组。`SyncSettings` 与 `SyncAuthViewModel` 改为 `firstOrNull().orEmpty()`。**注意**：默认值为空字符串，用户需手动填写服务器地址；发起同步前是否会对空地址做校验，尚未确认，需要在真机上测试。
- 删除所有语言中已无引用的 `backup_tg_check`、`backup_tg_id_not_set`。
- 未完成：GitHub 仓库名（`OWNER/...`）、OAuth 凭据替换、构建验证。
- `SyncHelper.syncFavourites` / `syncHistory`：服务器地址为空时直接返回，避免 `Request.Builder.url("/resource/...")` 抛异常。

## 阅读器本地 CBZ 预加载（缓存占用修正）

- 问题：本地 CBZ 的预加载会把前后页全部解压写入页面磁盘缓存（200 MB LRU），缓存会超过原书大小，且不会随阅读结束回收。
- 改动（`reader/domain/PageLoader.kt`）：预加载队列中的本地 CBZ 页不再写入缓存，只通过已缓存的 `ZipFile` 句柄读一遍条目（丢弃数据，写盘为零）。页面真正显示时才解压到缓存。
- 保留：显示时的解压（SSIV 需要真实文件）、网络源的预加载、格式转换（`#converted`，PNG 可能比原图大，尚未处理）。
- 未验证：未编译，未测速。预热带来的速度提升需要真机测量。
- 后续可选：显示后删除已解压的临时页（需要在 PageViewModel 的释放时机处理），才能让本地阅读的磁盘占用接近 0。

## 阅读器：显示后删除临时页（第二步）

- CBZ 页面显示时解压到 `cacheDir/reader_pages/` 的临时文件，不再进入页面磁盘 LRU 缓存。
- `PageLoader`：临时文件带引用计数。`retainPage` / `releasePage`；计数归零即删除。阅读器关闭（RetainedLifecycle 清理）时删除全部临时文件。进程启动时清扫一次残留文件。
- `PageViewModel`：显示成功后持有该页引用；`onRecycle`、转换为格式转换页、加载失败时释放。
- `PageSaveHelper`：三处保存/分享路径在复制期间持有引用，`finally` 释放。
- 预加载仍只预热 zip 条目，不写盘。
- 未编译、未在设备上测试。需要验证：SSIV 切页时是否会在旧文件删除后仍读取；Webtoon 与双页模式下同一页被多个 ViewHolder 绑定的引用计数。

### 验证记录（第三步）

- 把引用计数和页面持有逻辑抽成纯 JVM 的 `reader/domain/TempPageFiles.kt`（`TempPageFiles`、`PageHold`），便于测试。
- 修复：`PageHold` 先保留新页、再释放旧页。旧顺序在重新持有同一页时会删掉文件并导致保留失败（已用旧实现复现）。
- 单元测试 `tools/kt/tests/TempPageFilesTest.kt`，10 组、38 项检查，包含 8 线程并发的引用平衡测试。运行：`bash tools/kt/run_tests.sh`（Kotlin 2.2.10 编译器，由 `tools/kt/get_kotlin.sh` 下载）。
- 修复：`PageLoader.warmZipEntry` 在普通 lambda 中调用了挂起函数，改为 `try/catch`。
- 语法检查 `tools/kt/syntax_check.sh`：PageLoader / PageViewModel / PageSaveHelper / TempPageFiles 无语法错误。剩余报错全部来自缺少的 Android/Hilt 依赖。
- XML：598 个资源文件全部可解析。前几轮改过的 Kotlin 文件无语法错误。
- 修复：`BasePageHolder.onRecycled` 先 `ssiv.recycle()`，再 `viewModel.onRecycle()`，避免删除仍在被读取的文件。
- 仍未验证：完整编译（需要 Android SDK、Hilt、Coil、SSIV）；真机上的切页、双页、Webtoon、保存分享。

## 第四轮：移除在线服务（已完成静态改动，未编译）

用户选择：本轮只移除在线服务；本地账号功能留到下一轮。同步数据表随迁移删除。

已删除：
- 追更平台登录：`scrobbling/`（AniList、Kitsu、MAL、Shikimori、通用 common、Discord RPC），`details/ui/scrobbling/`，对应 Activity、布局、菜单、图标。
- 同步：`sync/`（SyncController、同步账号、SyncAdapter、同步 Provider），`SyncSettingsFragment`，`SyncApiException`，相关清单项与权限。
- Discord：`settings/discord/`，`pref_discord.xml`，Discord 客户端 ID 资源，Reader 中的 RPC 调用。
- ACRA：`AcraCoroutineErrorHandler`、`AcraScreenLogger`，`BaseApp` 中的初始化，依赖 `acra-http`/`acra-dialog` 及 ProGuard 规则。`report()` 现在只在 DEBUG 下打印堆栈，不再上传。
- 统计开关：`stats_on` 和 `isStatsEnabled` 删除，本地统计改为始终采集（只存本地）。
- 数据库：版本 27 → 28，`Migration27To28` 删除 `scrobblings` 表；`MangaDao.cleanup` 中对该表的 NOT EXISTS 条件已去掉。
- 备份：`BackupSection.SCROBBLING` 删除，旧备份里的追更分区将被忽略。

保留：
- `app.aether.tracker`（本地新章节追踪、更新检查）、`TrackerSettingsFragment`、`TrackerDebugActivity`。
- 本地阅读统计（`stats/`、`StatsActivity`、`stats` 表）。
- 普通搜索与阅读功能。

已知残留（下一轮处理）：
- `activity_details.xml` 中的追更卡片视图仍在布局里，但 `group_scrobbling` 已设为 gone，不会显示。
- 大量 `strings.xml` 中的追更/同步/Discord 文案未删除（不影响编译）。
- `ic_discord`、`ic_mal` 等图标已删，但 `constants.xml` 之外仍有部分翻译字符串。
- 历史统计默认值由"关闭"变为"开启"，需要在验收时确认。

验证记录：
- 基线 `:app:compileDebugKotlin`：依赖解析、buildSrc、parsers KSP 通过；2 GB 内存下资源处理阶段停滞，未得到 Kotlin 编译结果。
- 改动后对 34 个修改过的 Kotlin 文件做解析检查：无语法错误（`expecting` 类报错为 0）。剩余报错均为缺少 Android/Hilt 符号。
- 脚本：`tools/refactor/remove_acra.py`、`tools/refactor/remove_online_services.py`、`tools/refactor/remove_online_leftovers.py`，每处替换断言匹配次数。

### 第四轮补充（核对与验证状态）

- 核对发现：在线服务移除的静态改动已在上一轮完成（`DATABASE_VERSION = 28`，`Migration27To28` 存在，`scrobbling/`、`sync/`、`settings/discord/` 已删除，源码中已无 sync/tracker/Discord 引用）。`tools/refactor/remove_online_services.py` 再次执行会因目录已不存在而中止，不要重跑。
- 编译验证：`:app:compileDebugKotlin` 第二次尝试在资源处理阶段停滞（内存约 1.9GB / 2GB），未得到 Kotlin 结果。本轮所有改动均未编译通过。
- 本地账号功能：尚未完成。已新增 `account/data/AccountPasswordHasher.kt`（PBKDF2-HMAC-SHA256，兼容 minSdk 23，尚未接入界面）。账号表、迁移 28→29、统计绑定账号、账号界面、备份恢复密码校验均未实现。

### 第四轮：本地账号（已写代码，未编译）

- 数据库：版本 28 → 29，`Migration28To29` 新建 `accounts` 表，并给 `stats` 表增加 `account_id`（默认 1）。统计采集与备份恢复沿用默认值 1，即唯一的本地账号。
- 账号数据：`account/data/AccountEntity`、`AccountDao`、`AccountRepository`；头像复制到应用私有目录 `files/account/avatar.jpg`；昵称、社交链接（每行一个）、可选密码。
- 密码：`AccountPasswordHasher`，PBKDF2-HMAC-SHA256，120000 次迭代，16 字节随机盐；使用 javax.crypto 的 Mac 自实现，兼容 minSdk 23。
- 界面：`account/ui/AccountActivity`（头像、昵称、社交链接、设置/修改/删除密码）；入口为设置根页的"账号"条目（`pref_root.xml`，`RootSettingsFragment`）。
- 备份恢复：`RestoreDialogFragment` 点击恢复时，若账号设有密码，先弹框校验（`requireAccountPassword`），通过才启动 `RestoreService`。自动备份代理（`AppBackupAgent`）不经过此界面，未加密码校验。
- Telegram 备份残留：`app/build.gradle` 中 `tg_backup_bot_token` 与对应的 `localProperties` 读取已删除；代码中已无 Telegram 引用。
- 验证：仅做了语法检查（`K2JVMCompiler` 解析新文件，无 `expecting` 类语法错误；其余报错均为缺少 Android/Hilt 符号）。完整 Android 编译仍未通过（资源处理阶段内存不足）。
- 未完成/待确认：只支持单个本地账号；`StatsEntity` 的主键未包含 `account_id`（切换多账号前需要重新设计）；账号界面未做真机验证。

### 第四轮补充：本地多账户（已写代码，未编译）

- 账户会话：`account/data/AccountSession`（SharedPreferences 保存当前账户 id，默认 1）。
- 账户仓库：`AccountRepository` 支持列出、新建（新建后自动切换）、切换（先校验目标账户密码）、删除（至少保留一个；删除时同时删除该账户的统计和头像，**下载文件保留在磁盘上**）。头像文件改为 `files/account/avatar_<id>.jpg`。
- 下载目录：账户 1 沿用原根目录（兼容已有下载）；其他账户使用 `<存储根目录>/accounts/<id>/`。`LocalMangaRepository`（输出目录、列表、按漫画查找、临时文件清理、索引缓存校验）和 `SingleMangaImporter` 按当前账户映射目录。账户 1 列表会跳过 `accounts` 子目录。
- 统计：`stats.account_id` 由采集器写入当前账户；`StatsDao.getDurationStats` 增加可选账户过滤；统计页新增账户选择 Chip（"总览" 或单个账户）；清空统计只清空当前选中账户（总览下清空全部）。备份恢复的统计写入当前账户（备份文件本身不记录 account_id）。
- 账户界面：切换账户（弹出列表，可新建）、删除当前账户（需要其密码）。
- 未做（需要决定）：阅读历史（`history`）、收藏（`favourites`）、阅读进度仍是所有账户共享。要按账户拆分，需要给这两张表增加账户维度并做迁移，影响面较大。
- 验证：仅语法检查（无 `expecting` 类语法错误）。完整编译仍未通过。

### 第四轮补充：主界面账户头像与展开面板（已写代码，未编译）

- 默认头像：`app/src/main/res/drawable-nodpi/ic_default_avatar.png`（由 Aether 图标缩放到 512×512）；原图存于 `assets/brand/aether-icon-source.png`。账户未设置头像时使用默认头像。
- 主界面顶栏：`opt_main.xml` 只保留 `action_account`（`actionLayout` 为圆形头像 `item_toolbar_avatar.xml`）。原溢出菜单中的"应用更新、无痕模式、设置"移入头像面板。
- 面板：`account/ui/AccountPanel`（PopupWindow，右边缘对齐头像，向左展开，带缩放淡入）。上方为账户卡片（头像、名称、"本地账户"，右侧箭头切换账户）；下方为"管理账号、应用更新（仅有更新时显示）、无痕模式（开关）、设置"。
- 数据：`MainViewModel.account`（启动和每次回到主界面时刷新）。`MainActivity` 观察后更新 `MainMenuProvider.account`。
- 导航：`AppRouter.openAccount(showSwitcher)`；`AccountActivity.EXTRA_SHOW_SWITCHER` 为真时直接弹出账户切换列表。
- 头像显示：`AccountAvatar.bind`，设置了头像用账户头像，否则用默认图标。
- 验证：仅语法检查，无 `expecting` 类语法错误；完整编译和真机界面未验证。

## 第 6 轮（应用内更新功能移除）

- 删除应用内更新：`core/github`（AppUpdateRepository、AppVersion、VersionId）、`AppUpdateActivity`/ViewModel、`AboutSettingsViewModel`、更新日志页（ChangelogFragment/ViewModel）、对应布局与 `ic_app_update` 图标。
- 启动时的 GitHub 更新检查、主菜单的更新入口、账号面板的更新行、错误对话框中的“更新”按钮已移除。错误对话框的“报告”按钮保留。
- 清单：移除 `AppUpdateActivity`、`REQUEST_INSTALL_PACKAGES`、`REQUEST_DELETE_PACKAGES`，以及同步遗留的 `GET_ACCOUNTS`、`MANAGE_ACCOUNTS`、`USE_CREDENTIALS`。
- 偏好：删除 `updates_unstable`；`pref_about.xml` 只保留版本行。
- 删除 `github_updates_repo` 与 `OWNER` 占位注释；删除仅由更新功能使用的字符串。
- 脚本：`tools/refactor/remove_app_update.py`（已执行一次，不可重复执行）。
- 注意：未经编译验证。

## 第 6 轮补充（系统图形依赖改为内置图形）

- 通知小图标由系统 `android.R.drawable.stat_*` 改为应用内置矢量图：`ic_notify_error`、`ic_notify_sync`、`ic_notify_upload`、`ic_notify_download`、`ic_notify_download_done`、`ic_notify_warning`。共替换 16 处，覆盖备份、下载、导入、追踪、建议、自动修复等服务。
- 脚本：`tools/refactor/bundle_notification_icons.py`（已执行，不可重复）。
- 未改动：Material 组件与主题（按用户决定暂缓）；小部件容器主题 `@android:style/Theme.DeviceDefault.DayNight`（`values/`、`values-v31/`、`values-night-v31/` 中）仍依赖系统主题，待后续确认。
- 注意：未经编译验证。

## 第 5 轮阻塞修复（多账号）与语法检查

- 数据库：`DATABASE_VERSION = 29`；`AccountEntity` 与 `getAccountDao()` 已注册；`Migration28To29` 已加入迁移列表；`accounts` 建表语句与实体字段一致。
- 统计：`StatsEntity.accountId` 默认 1（`stats.account_id`）；删除重复的 `StatsDao.clearForAccount`，统一用 `deleteForAccount`。
- 账号界面：核对 `AccountActivity` 与 `AccountViewModel` 的调用签名（`isLoading`、`observeEvent`、`showOrHide`、`buildAlertDialog`、`AccountAvatar.bind`、视图 ID），未发现类型不一致。
- 备份恢复：`RestoreDialogFragment` 的密码门控使用 `requireAccountPassword`；统计恢复时写入当前活动账号。`AccountRestoreGate` 中的辅助函数已简化。
- 资源：`Widget.Aether.Chip.Dropdown`、`ic_user` 存在；`strings.xml` 无重复 key；所有 XML 可解析。
- 语法检查：`tools/kt/syntax_check_all.sh` 对 957 个 Kotlin 文件运行 KTC，无语法错误（反向验证：故意写错的文件可被检出）。语义错误（缺少 Android/Hilt/解析库）为预期内，未作为失败项。
- 未完成（非阻塞，待做）：ACCOUNT 备份段（`BackupSection` 中 STATS 之前）尚未加入；统计表主键仍为 `(manga_id, started_at)`，多账号同一时间戳可能覆盖，后续考虑将 `account_id` 加入主键。
- 注意：未做完整编译，也未运行设备测试。

## 下载设置修复

1. **自动重下失败项**：开启后，下载自检发现的缺失或不完整项直接创建整本新下载任务，不再弹出确认窗口；创建后删除旧的失败记录（包括显示“完成”但本地缺失的项）。
   - 沿用对话框默认值：按序下载取设置值，目录为系统默认，格式为首选格式，立即开始。
   - 计费网络：仅当设置为“允许”时使用；“询问”时不弹窗，改为等待非计费网络。
   - 手动模式（未开启）仍然弹出对话框，行为不变。
   - 描述文案已更新（中英文）。
2. **开始下载 与 按序下载冲突**：按序模式下，“开始下载”关闭时只暂停该批次的第一本，之后的书由队列自动启动，不再每本都暂停。非按序模式行为不变。
   - 代码：`DownloadQueue.enqueue` 仅对批次第一项保留暂停标记。
- 修改文件：`DownloadsViewModel.kt`（新增 `redownloadFailed`，注入 `AppSettings`）、`DownloadsActivity.kt`、`DownloadQueue.kt`、`values/strings.xml`、`values-zh-rCN/strings.xml`。
- 已通过全量语法检查（957 个文件）；未编译、未在设备上测试。

## 下载卡片闪烁、“下载中✦”徽标、按图源自动重试

1. **按序卡片闪烁**：下载列表与按序卡片的子列表关闭了“变化动画”（RecyclerView 默认对每次进度刷新做淡入淡出）。进度更新时卡片只原地刷新，不再闪烁。
2. **“下载中✦”徽标**：进行中的状态从卡片文字移到右上角，小圆角、主题色底、文字为“下载中✦”（英文默认：Downloading ✦）。
   - 单本卡片：该项为 RUNNING 且未暂停时显示；暂停时显示“已暂停”文字。
   - 按序卡片：批次内任一本为 RUNNING 且未暂停时显示。
3. **按图源的自动重试与频率**（图源设置页新增三项，存于各图源自己的设置文件）：
   - `auto_retry`：失败后自动重试（默认关闭）。
   - `auto_retry_interval`：重试间隔，1/5/15/30/60 分钟（默认 5 分钟）。
   - `auto_retry_max`：最多重试次数，1/3/5/10（默认 3）。
   - 实现：WorkManager 线性退避，第 n 次重试等待 n × 间隔；超过次数后记为失败。
   - 按序队列：重试期间该图源的下一本不会开始（`retryScheduled`）。
   - 生效范围：退避间隔在任务入队时写入，修改后只对之后入队的任务生效。
- 修改文件：`DownloadsActivity.kt`、`DownloadItemAD.kt`、`DownloadGroupAD.kt`、`item_download.xml`、`item_download_group.xml`、`pref_source.xml`、`SourceSettings.kt`、`DownloadQueue.kt`、`DownloadWorker.kt`、`strings.xml`（中英）、`constants.xml`。
- 已通过全量语法检查；未编译、未在设备上测试。

## 下载质量与词条复制（本轮）

- 下载质量改为本地压缩（`download/domain/PageCompressor.kt`）：Low（宽度最多 1080px，JPEG 72）、Medium（宽度最多 1600px，JPEG 85）、Original（不处理）。
  - 按宽度缩放而非最长边，长条漫画的文字宽度不会被压坏。
  - 解码时按 2 的幂降采样，避免整张原图常驻内存；处理后回收所有 Bitmap。
  - 压缩结果不小于原图，或格式不支持（如动图 GIF）时保留原图；压缩失败也保留原图。
  - 输出流使用 `use` 关闭。
- 详情页长按复制（单击行为不变）：标题、副标题（别名）、作者、标签（长按标签仅复制，单击仍是搜索）。新增字符串 `copied_to_clipboard`。
- 下载确认对话框的“顺序下载”开关只影响“立即开始”；延迟加入的列表只有第一本保持暂停，其余按顺序在开始后执行。（上一轮已实现，未在设备上验证。）
- 下载自动重新下载失败项：开启时直接创建新任务、不弹窗，再删除旧的失败记录（上一轮已实现，未在设备上验证）。
- 未解决：下载卡片闪烁，原因尚未确定（外层已关闭变化动画，组卡片每次进度更新都会整卡重绑）。需要在设备上复现后再修。
