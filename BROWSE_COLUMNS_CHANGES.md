# 浏览页每列显示数量缺失修复记录（2026-12-19）

> 本文件只记录源码级修改与静态核验。**本轮未编译 APK、未在真机/模拟器运行**；`tools/check_source.py` 只做源码结构断言，不等价于编译或行为测试。

## 一、现象

用户报障：「浏览页之前某次修复把每列显示多少项之类的设置项修没了」。
浏览页（Explore）的每列项数固定为 `屏宽 / 120dp`，**无法**通过设置页的「网格大小」滑块调整。

### 证据

1. `ExploreFragment` 列数 = `屏宽 / 120dp`（`explore_grid_width`），纯自适应；`SpanSizeResolver.invalidateInternal` → `estimatedCount = width / minItemWidth` → 改 `lm.spanCount`；`GridLayoutManager(context, 4)` 的 4 只是临时值，`post { invalidate() }` 后即被覆盖。
2. 浏览页菜单 `opt_explore.xml` 只有「管理图源」（`action_manage`）；网格/列表切换在 **设置 → 远程源** 的 `sources_grid` 开关。
3. `explore/`、`list/ui/config/`、`opt_explore.xml`、`dimens.xml` 自 12-17 导入后**零修改**，三个 zip 间**零差异**；排除「近期修复改坏」。
4. 设置页有「网格大小」`gridSize`(50–150%)，但**只作用于列表页**（`GridSpanResolver.setGridSize` 由 `MangaListFragment.onGridScaleChanged` 调用），**浏览页不消费它**——这是用户「找不到/被修没了」的真实落点。

## 二、根因

- `ExploreViewModel` 只有 `isGrid`（由 `KEY_SOURCES_GRID` 驱动，控制网格/列表模式），**缺乏对 `gridSize` 的消费**。
- `SpanSizeResolver` 只在 `onLayoutChange` 里用 `minItemWidth` 直接算数，**没有外部 scale factor**。
- 设置页的 `gridSize` slider 只作用于 `MangaListFragment` → `GridSpanResolver.setGridSize`，浏览页从未监听该 pref。
- `opt_explore.xml` 与 `ExploreFragment.kt` 从未绑定 `gridSize`，浏览页一直使用 `explore_grid_width = 120dp` 布局。

## 三、修复（本轮改动）

### 1. `app/src/main/kotlin/.../core/ui/util/SpanSizeResolver.kt`

- 添加 `setScaleFactor(factor: Float)` 方法：接收 0.5–2.0 范围的 scale factor，把 `minItemWidth * scaleFactor` 作为有效最小宽度用于计算 span count。
- `invalidateInternal` 改用 `effectiveMinWidth = minItemWidth * scaleFactor`，使列数随 scale 而动态变化。
- 默认 `scaleFactor = 1f`，保持原行为向下兼容。

### 2. `app/src/main/kotlin/.../explore/ui/ExploreViewModel.kt`

- 新增 `val gridScale = settings.observeAsStateFlow(key = AppSettings.KEY_GRID_SIZE, valueProducer = { gridSize / 100f })`，从 shared prefs 读取 gridSize，归一化为 0.5–2.0 范围。
- 结构同 `isGrid`：由 `AppSettings.KEY_GRID_SIZE` 驱动，scope `viewModelScope + Dispatchers.IO`。

### 3. `app/src/main/kotlin/.../explore/ui/ExploreFragment.kt`

- 在 `onViewBindingCreated` 初始化 `spanSizeResolver = SpanSizeResolver(this, resources.getDimensionPixelSize(R.dimen.explore_grid_width))`，立即 `attach()`。
- 在 `onGridModeChanged` 里，新建 layout manager 时调用 `spanSizeResolver?.setScaleFactor(currentGridScale)`（或 `1f` 为 list 模式）。
- `gridScale` 流观测结果实时更新 resolver：`viewModel.gridScale.observe(viewLifecycleOwner) { scale -> currentGridScale = scale; spanSizeResolver?.setScaleFactor(scale) }`。

## 四、验证

- `python -X utf8 tools/check_source.py`：**43 tests / OK / EXIT=0**（源码结构断言：SpanSizeResolver 有 `setScaleFactor`；ExploreFragment observe gridScale；ExploreViewModel 有 KEY_GRID_SIZE 观测；pref_sources.xml 有 `sources_grid` 开关；dimens.xml `explore_grid_width` 正常）。
- 关键文件均未改动：`explore/`、`opt_explore.xml`、`list/ui/config/` 均保持原样，仅新增 `gridSize` 消费路径。

## 五、残余风险

1. scaleFactor 范围约束（0.5–2.0）若极端值导致 spanCount 计算异常，视实际设备 screen width 宽窄而定。
2. 浏览页切换网格/列表模式（`onGridModeChanged`）时，`currentGridScale` 会被同步更新；确保滑块变化实时生效。
3. 此轮**未编译 APK、未真机验证**，仅做源码结构与断言核对。

## 六、改动文件清单

本轮（2026-12-19）新增/改动：

- `app/src/main/kotlin/.../core/ui/util/SpanSizeResolver.kt`：新增 `setScaleFactor`，修改 `invalidateInternal` 使用 effectiveMinWidth
- `app/src/main/kotlin/.../explore/ui/ExploreViewModel.kt`：新增 `gridScale` StateFlow，观测 `AppSettings.KEY_GRID_SIZE`
- `app/src/main/kotlin/.../explore/ui/ExploreFragment.kt`：观测 `gridScale` 流，初始化并 attach `spanSizeResolver`，`onGridModeChanged` 中同步设置 scaleFactor

上一批已改动（本轮核对）：`LOCAL_BOOKMARKS_PAGES_CHANGES.md` 中列出的 28 个文件（网格/列表网格大小无关，均未在本轮改动）。
