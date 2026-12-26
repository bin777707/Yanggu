# Aether Flutter UI（Android + Windows 双平台全局 UI）

基于现有 Android 版 Aether 的 UI 样式重做的 Flutter 界面层，并按
《工具类软件-设计总结分册》（书忆设计总结，15 册）优化。只重做 UI，
数据层通过 `lib/bridge.dart` 的 `AetherRepository` 接口注入；
演示构建用 `MockAetherRepository`，正式版替换为桥接实现（路线见 §6）。

## 1. 本次交付了什么

- `lib/theme.dart`：语义配色（9 字段职责制）+ 动效/尺寸令牌 + 全局设置
- `lib/widgets.dart`：卡片、顶栏、分段控件、胶囊、对话框、底部面板、
  toast、空状态、开关、按压反馈、方向切换器等组件
- `lib/main.dart`：主壳层（悬浮底栏 / 横屏侧栏、全局快捷键、鼠标侧键、
  响应式布局、标签状态常驻）
- `lib/pages/`：书库、更新、历史、探索、搜索、详情、阅读器、设定
- `lib/window_service.dart`：Windows 窗口（最小尺寸、默认大小、一键复原）
- `android/` + `windows/`：脚手架齐全，`applicationId` 已对齐 `app.aether`
- `.github/workflows/flutter-build.yml`：Android APK + Windows exe 双构建

## 2. 现有样式基线 → Flutter 的映射（保持现有 UI 风格）

现有 Android 版的视觉基线（来自源码核对）：

| 现有（Android） | Flutter 落点 |
|---|---|
| Material 3 + 自定义命名配色 9 套（Totoro/Asuka/Itsuka/Kanade/Mamimi/Miku/Mion/Rikka/Sakura）+ 默认 Aether | `aetherPalettes` 逐值移植，亮/暗各一套，共 22 套（含新增「青纸墨绿」） |
| SlidingBottomNavigationView 滑动胶囊底栏 | 悬浮胶囊底栏：滑块可拖动，松手吸附 / 快速滑动切标签 |
| 宽屏 NavigationRail | 几何 92 宽侧栏（分册 §6.3），位置可左右切换 |
| 透明顶栏 + 搜索（FadingAppbarMediator） | 64 高顶栏，滚动页内常驻品牌/标题 |
| 卡片圆角 / 列表行高 120 / 章节行高 48 等 dimens | 沿用 120 / 48；网格列宽按 preferred 120 自适应 |
| MaterialFadeThrough 标签切换 | 手机淡入 + 位移 280ms；桌面 Offstage 即时（性能） |

信息架构（现 `NavItem` 8 项 → Flutter 5 标签）：

| 现导航项 | Flutter 落点 |
|---|---|
| FAVORITES（默认主阵地） | 标签 0「书库」（网格/列表分段切换） |
| UPDATED | 标签 1「更新」 |
| HISTORY | 标签 2「历史」 |
| EXPLORE | 标签 3「探索」 |
| LOCAL / BOOKMARKS / FEED | 探索页内的三个快捷入口（不占用底栏位） |
| SUGGESTIONS | 设置/数据桥接说明位（可选开启时增加第 6 标签） |
| 设定（More 菜单内） | 标签 4「设定」 |

> 保持「现风格」的取舍：配色集合、滑动底栏、网格/列表双视图、章节行高等
> 全部沿用现 Android 数据；变动集中在统一动效令牌与双平台实现方式（§3）。

## 3. 按分册做的优化（及与漫画场景的适配）

分册原软件是日记应用，本次只移植与其阅读/记录场景无关的**系统性规则**，
不照搬日记专属页面（日历/胶囊/树洞等），原分册逐项对照如下：

| 分册规则 | 本工程实现 |
|---|---|
| 9 字段语义配色，颜色按职责用（04） | `AetherPalette` 字段职责表；深色卡片亮一级靠色差分层 |
| 纯黑模式是独立开关（04 §4.3） | `pureBlackOf()`：仅暗色 bg→#000、card→#0E0E0E（AMOLED 省电） |
| 不跟随系统亮暗（04 §4.4） | 配色自带亮暗；仅首次启动按系统亮暗选默认配色对 |
| 字号最多 5 级（05） | 22 品牌 / 19 页面 / 17 区块 / 15 正文 / 11 标签 |
| 悬浮导航 + 列表末尾留白（06） | 底栏高 96 的预留末尾留白（V16 已核定数值） |
| 统一动效令牌 180/280/320/420（09） | `AetherMotion` 全部令牌，页面不得另起时长 |
| 方向性切换、前进右进返回左进（09） | `AetherSlideSwitcher` 带 `dir`；箭头用 easeOutBack |
| 位移优先于淡入；整宽切换要裁剪（09/13） | 桌面整宽轮播 `ClipRect` 220ms，无淡入无双影 |
| 底栏模糊手机有、桌面无（12） | 手机 BackdropFilter sigma16 + 0.78；桌面纯色 0.96 |
| 标签状态常驻（03 §3.4） | IndexedStack 思路常驻四页（Offstage/Opacity 分平台） |
| 键盘完整路径 + Esc 全局（10） | Ctrl+1~5、Ctrl+,、Ctrl+Tab、Ctrl+F、Esc、←/→、鼠标侧键 |
| 反馈强度与后果成正比（11） | 点击按压 → toast → 对话框 → 进度浮层的分级 |
| 长任务立刻反馈、后台处理（11 §11.4） | `ProgressOverlay` + 仓库方法先让帧（30ms yield） |

### 本次顺手核定的分册「待验证清单」残项（15）

| 编号 | 结论 |
|---|---|
| V15 底栏滑块吸附 | 280ms `easeOutCubic`（`AetherMotion.snap`），快速滑动阈值 500 |
| V16 列表末尾留白 | `bottomBarHeight(96) + 16 + 安全区`（`bottomBarSpace`） |
| V17 开关配色 | 开：primary 轨 + onPrimary 拇指；关：soft 轨 + muted 拇指，无描边 |
| V18 删除默认焦点 | 确认框默认焦点在「取消」，回车不会误删 |

### 漫画场景的适配调整（避免大留白拖慢阅读）

- 分册明确「高密度工具不适合大留白」——漫画封面为主的信息密度保持现 Android 节奏：网格列宽约 120–148、列表行 120、章节行 48。
- 卡片圆角取 20（分册）但封面圆角沿用现 `list_selector_corner=12`；对话框/面板 26。
- 阅读器双模式：分页 PageView / 条漫竖滚，点按三区翻页或切顶底栏，桌面支持方向键、空格、鼠标侧键。

## 4. 双平台差异（同视觉、异实现）

| 项目 | Android（手机） | Windows（桌面） |
|---|---|---|
| 导航 | 悬浮胶囊底栏（可拖动画块） | 窄窗同底栏；宽窗 92 侧栏 |
| 标签切换 | 淡入+位移 280ms | Offstage 即时，无整层合成 |
| 视图切换 | 淡入 + 14% 位移 280ms | 整宽轮播 220ms（ClipRect） |
| 底栏底 | 模糊 sigma16、0.78 透明 | 纯色 0.96 |
| 输入 | 触摸手势（速度阈值见分册 10） | 键盘/鼠标侧键/手型光标/拖动滚动 |
| 窗口 | 系统方向（跟随/锁定竖/锁定横） | 最小 360×540，默认横 1024×576，记忆大小 |

严格判定 `Platform.isWindows||isMacOS||isLinux`（`kDesktopUi`），
所有分叉都从该常量展开，颜色/圆角/字号两端一致。

## 5. 怎么构建

要求 Flutter 3.50.4（CI 锁定此版本）：

```bash
cd flutter_app
flutter pub get
flutter analyze        # 应为 No issues found
flutter test           # 组件冒烟（桌面宽窗 + 手机窄窗两种尺寸）
flutter run            # 本机预览（接 Android 设备或开 Windows 桌面）
flutter build apk --release
flutter build windows --release
```

或推送到 GitHub 后手动触发 workflow「Flutter UI (Android + Windows)」
（路径过滤：改动 `lib/**`、`pubspec.*`、`android/**`、`windows/**` 时自动跑）。

## 6. 数据源接入路线（正式版替换 Mock）

`AetherRepository` 一方法一通道端点，UI 不感知平台：

1. **Android**：保留现 Kotlin 层（parsers 1256 源 / DB / 下载），
   Flutter 以模块方式嵌入现工程，MethodChannel 提供
   `loadLibrary / loadUpdates / loadHistory / loadSources / loadChapters / search` 等；
   方向与生命周期由系统给（启动页、图标切换等地按分册 13「不承诺系统层效果」）。
2. **Windows**：复用已验证的 JVM 解析层（见工程内 `WINDOWS_BUILD.md` 的桌面原型），
   Dart 侧车随应用分发并调用其本地接口；窗口图标在打包时确定。
3. **顺序建议**：书库→详情→阅读器（主链路）优先；来源安装/置顶、历史删除其次；
   Feed/建议项随开关出现。

在桥接完成前，界面所有动作均在演示数据上工作，文案标注「正式版由桥接层提供」。

## 7. 验证状态（如实记录）

- 已验证（本地）：`flutter analyze` 无问题；`flutter test` 2/2 通过
  （800×600 桌面宽窗 + 390×844 手机竖屏两路布局的冒烟与防溢出）。
- 本地未跑：沙箱无 Android SDK、无桌面编译链（无 sudo），
  APK/Windows exe 需走 CI（workflow 已配）或在本机 `flutter build`。
- 未在真机验证的动效：底栏拖动吸附手感、整宽轮播在超宽窗的距离、
  横竖屏过渡——按分册 15 的原则，代码存在 ≠ 效果达标，待真机回归（清单即分册 15 的 V1–V18 方法套用）。

## 8. 已知取舍

1. **未迁移 material_ui**：Flutter 3.50.4 起 `material.dart` 有弃用提示
   （指向新 `material_ui` 包）。本版锁定 3.50.4、`analysis_options.yaml` 已注明；
   迁移需单独验证全部组件 API，不在本次范围。
2. **窗口记忆为内存版**：大小记录为防抖 500ms 的内存保存（`WindowService`），
   持久化随桥接层的本地存储接入；「一键复原默认比例」可清除记录并居中，
   覆盖分册指出的「窗口落在已拔显示器」风险面。
3. **Auto 方向按布局宽高**（与分册一致），非传感器；系统旋转动画由系统主导。
4. **侧栏位置**默认右（分册默认）；竖屏强制模式下宽窗也走底栏。

依据文件：`lib/theme.dart`、`lib/widgets.dart`、`lib/main.dart`、
分册 04/06/09/10/11/12/13、现 Android 工程
`res/values/colors_themed.xml`、`values-night/colors_themed.xml`、`colors_aether.xml`、
`dimens.xml`、`NavItem.kt`、`MainNavigationDelegate.kt`。
