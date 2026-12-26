# 本地漫画 / 书签 / 历史 / 收藏 / 阅读器 修复记录（2026-12-19）

> 本文件只记录源码级修改与静态核验。**本轮未编译 APK、未在真机/模拟器运行**；`tools/check_source.py` 只做源码结构断言，不等价于编译或行为测试。

## 一、本地阅读器页列表为空 / 页序错误

### 现象

- 已下载到本地的漫画（目录或 CBZ），从书签、历史或收藏进入阅读器时页列表为空，或显示其它章节的页面。
- 旧版解析器实际能返回页面时，页序/章节归属也不稳定。

### 根因（四类叠加）

1. **文件名正则写错**：`LocalMangaOutput` 写出的页文件名是 `<branch hash>_<4位章序号><4位页号>.<ext>`（`LocalMangaDirOutput.FILENAME_PATTERN = "%08d_%04d%04d"`，`addPage` 用 `chapter.value.branch.hashCode()` 与 `chapter.index + 1`；`LocalMangaZipOutput` 同样规则）。旧 `PAGE_ENTRY_REGEX = Regex("^\\d{8}_\\d{4}_\\d{4}$")` 按三个下划线分段匹配，与真实文件名不符，绝大多数页被 `isPageEntry()` 判为非页文件。
2. **章节序号取错字段**：旧 `pageEntryOrdinal` 取 `split('_')[1]`，那是 branch hash（可能为负、可达 10 位，有 `toIntOrNull` 溢出风险），不是 4 位章序号；且 branch 段与章序号段之间只有一个下划线。
3. **封面被当作页面**：目录/ZIP 的封面是 `cover.ext` 或 `00000000_00000000.ext`。新正则 `^(-?\d+)_(\d{4})(\d{4})$` 会匹配 `00000000_00000000`（group2=`0000`→0），而章序号按 `DownloadWorker.getChapters` 的 branch 内计数从 1 开始（`addPage` 的 `chapter.index + 1`），所以用 `ordinal >= 1` 即可稳定排除封面，无需额外名单。
4. **全局 index 与 branch 内 1 基序号不一致**：`LocalMangaParser.chapterOrdinal` 旧实现取的是 `getManga(withDetails = true)` 得到的章节列表的 0 基全局下标；而文件名里的章序号是 **当前 branch 内的 1 基序号**（`DownloadWorker.kt` L556-584 逐 branch 用 `counters[chapter.branch]` 生成 `IndexedValue`，`addPage` 再 `+1`）。两者在单 branch 章节下也会差 1，在多 branch 章节下更是完全错位。

### 修复（`app/src/main/kotlin/app/aether/local/data/input/LocalMangaParser.kt`）

- `PAGE_ENTRY_REGEX` 改为 `Regex("^(-?\\d+)_(\\d{4})(\\d{4})$")`，注释同步为 `<branch hash>_<4位章序号><4位页号>`。
- `pageEntryOrdinal` 用 `matchEntire(...).groupValues[2].toIntOrNull()` 取 4 位章序号段；负数/溢出不再出现。
- `chapterOrdinal` 改为 `suspend`，以 `chapter.id` 定位目标章节，在章节列表中统计 **同一 branch 且排到目标为止** 的章节数，得到与下载端一致的 1 基 branch 内序号。
- `getPages` 改为块体：先 `val ordinal = chapterOrdinal(chapter)`，再 `runInterruptible(Dispatchers.IO) { ... }` 完成文件系统/索引读取；`entriesForChapter` 新增 `ordinal: Int?` 参数并统一为 `Sequence<Path>`，`ordinal == null` 时返回空列表；精确 `exact` 正则未命中时才按 `pageEntryOrdinal == ordinal` 兜底。
- `index != null` 分支的兜底改为先把 `val indexedChapters = index.getMangaInfo()?.chapters.orEmpty()` 提到 `chapterEntries.filter` 之外，避免每个 entry 都重新读取一次索引。

### 仍需知晓的性能/行为特性

- `chapterOrdinal` 每次 `getPages` 都会调用 `LocalMangaParser(uri).getManga(withDetails = true)` 重新解析整本索引；调用次数多时（如收藏/阅读器反复取页）成本随书体积线性上升。
- 若 `exact` 未命中，走兜底时仍为 `O(entries × chapters)`，每 entry 需逐章做一次 `getChapterNamesPattern(c).matches(...)`。

## 二、历史记录观察者遗漏本地优先

### 现象

- 已下载漫画在「历史」列表中仍展示为网络来源/远程封面，或与本地阅读器的本地实例不一致；`observeLast()`（续读入口）同样返回远程实例。

### 根因

`HistoryRepository` 中只有 `getList/search/getLastOrNull` 与 `observeAll(order, filterOptions, limit)` 走了本地优先，但下面三个 Flow 直接 `accountSession.activeIdFlow.flatMapLatest { db.getHistoryDao().observeAll(...).mapItems { it.toManga() } }`，遗漏了本地优先映射：

- `observeLast()`
- 无参 `observeAll()`
- `observeAll(limit: Int)`

### 修复

- `app/src/main/kotlin/app/aether/history/data/HistoryLocalObserver.kt`：新增
  - `fun observeLast(): Flow<List<MangaWithHistory>>`（`observeAll(accountId, 1).mapPreferLocal()`）
  - `fun observeAll(): Flow<List<MangaWithHistory>>`（`observeAll(accountId).mapPreferLocal()`）
  - `fun observeAll(limit: Int): Flow<List<MangaWithHistory>>`（`observeAll(accountId, limit).mapPreferLocal()`）
  - 补 `import kotlinx.coroutines.flow.Flow`。
- `app/src/main/kotlin/app/aether/history/data/HistoryRepository.kt`：
  - `observeLast()` → `localObserver.observeLast().map { it.firstOrNull()?.manga }`
  - `observeAll()` → `localObserver.observeAll().map { list -> list.map { it.manga } }`
  - `observeAll(limit)` → `localObserver.observeAll(limit).map { list -> list.map { it.manga } }`
  - 移除不再使用的 `mapItems` import；`flatMapLatest` 仍被 `observeOne` 使用，保留。
  - `preferLocalVariants()` 的 `async(Dispatchers.IO)` 改为 `async(io)`，其中 `val io = Dispatchers.IO.limitedParallelism(6)`，与收藏/映射层一致。
- 影响面：`ReadingResumeEnabledUseCase.kt:35` 对 `last.isLocal` 的判断现在能对已下载漫画拿到本地实例；`AppBackupAgentTest.kt:108` 仍断言 `observeAll().first().size`，断言形式未改。

## 三、收藏分类封面在事务内做本地化

### 现象

- 收藏分类页封面刷新时可能卡顿或触发主线程/数据库事务争用；首次进入时可能触发本地索引全量重建，重建发生在 `db.withTransaction` 内，导致事务被长时间占用、嵌套事务风险。

### 根因

`FavouritesRepository.observeCategoriesWithCovers()` 在 `db.withTransaction { ... }` 内对每个分类调用 `findCovers(...).preferLocalCovers()`，而 `preferLocalCovers()` 会调用 `localMangaIndex.get(..., withDetails = false)`；索引缺失时会触发 `updateIfRequired()` → 全量重建索引，并可能再次开事务。

### 修复（`app/src/main/kotlin/app/aether/favourites/domain/FavouritesRepository.kt`）

- `observeCategoriesWithCovers()`：事务内只做 DB 读取并收集原始 `LinkedHashMap<FavouriteCategory, List<Cover>>`；事务结束后再在事务外逐分类调用 `covers.preferLocalCovers()` 组装输出。
- `preferLocalVariants()` 与 `preferLocalCovers()` 均改为 `val io = Dispatchers.IO.limitedParallelism(6)` 并用 `async(io)`。
- `recoverToFavourites` / `recoverToCategory` 未改。

## 四、死代码清理

- `app/src/main/kotlin/app/aether/local/data/index/LocalMangaIndexDao.kt`：删除 `findLocalPath`（与 `findPath` 查询重复，且全仓无引用）。

## 五、书签本地页面（已在上一批接入，本轮核对未改）

- `app/src/main/kotlin/app/aether/bookmarks/domain/LocalBookmarkPages.kt`：当 `manga.isLocal` 且书签非空时，按 `chapterId` 缓存 `repository.getPages(chapter).map { it.url }`，把书签的远程 `imageUrl` 在内存模型里替换为本地页地址（`bookmark.copy(imageUrl = ...)`），**不修改数据库行**；已为本地 scheme（`file:` / `file+zip:` / `content:`）的书签直接跳过。
- 消费端：`AllBookmarksViewModel`、`BookmarksViewModel` 等（`CoilImageView.kt`、`Uri.kt`、`DetailsLoadUseCase/ViewModel`、`MangaPageFetcher`、`FavouritesDao`、`LocalFavoritesObserver`、`Cover.kt`、`PreviewViewModel`、`LocalMangaRepository`、`LocalObserveMapper`、`PagePickerViewModel`、`PageLoader`、`ReaderActivity` 等属上一批改动）。

## 六、其他说明

- `LocalObserveMapper` 的 `mapPreferLocal` 已使用 `Dispatchers.IO.limitedParallelism(6)`；移除的 `emitInitialState = true` 在 Room 2.7.2 中本来就是默认 true，属 no-op，无需补回。
- `HistoryRepository` 的 `observeOne` 仍直接观察 DAO（单个对象，非列表），本轮未改。

## 七、验证

- `python -X utf8 tools/check_source.py`：**Ran 42 tests ... OK**（源码结构断言，不是编译或真机测试）。
- 断言覆盖：新正则与 group2 取段、封面 `00000000_00000000` 的 `group2 == 0`、`chapterOrdinal` 的 branch 内计数、`HistoryLocalObserver` 三个新方法与 `HistoryRepository` 的本地优先委托、`FavouritesRepository` 事务内不含 `preferLocalCovers()` 且事务外调用、两处 `limitedParallelism(6)`、`LocalMangaIndexDao` 不含 `findLocalPath`。

## 八、残余风险与回归建议

1. `chapterOrdinal` 每次 `getPages` 重解析整本（`getManga(withDetails = true)`），频繁取页场景有待优化（可考虑按 uri 缓存章节列表）。
2. `entriesForChapter` 兜底路径仍是 `O(entries × chapters)`（每 entry 遍历所有章做正则匹配）。
3. 收藏每条目 `localMangaIndex.get()` 首次调用可能触发全集索引重建；已限制并发为 6，但重建成本仍在。
4. 历史 `preferLocalVariants()` 仍按列表条目逐个调用 `localMangaIndex.get()`（并发已限 6），索引重建时成本存在。
5. `MangaIndex.getChapters` 按 `number` 排序，`sortChaptersByName` 重排章节并改 `number` 时不更新 `KEY_ENTRIES` 里的章序号，可能与本解析器按 branch 内出现顺序计算的 ordinal 不一致。
6. `getChapterNamesPattern` 直接取 `KEY_ENTRIES` 构造 `Regex`，索引字段损坏时的健壮性依赖调用处的 `runCatchingCancellable`。
7. 未编译：Kotlin 类型推断（如 `Flow<List<MangaWithHistory>>` 与方法重载解析）需在真实构建中确认；未真机验证本地阅读、书签、历史、收藏全链路。

## 九、改动文件清单

本轮（2026-12-19）修改：

- `app/src/main/kotlin/app/aether/local/data/input/LocalMangaParser.kt`
- `app/src/main/kotlin/app/aether/history/data/HistoryLocalObserver.kt`
- `app/src/main/kotlin/app/aether/history/data/HistoryRepository.kt`
- `app/src/main/kotlin/app/aether/favourites/domain/FavouritesRepository.kt`
- `app/src/main/kotlin/app/aether/local/data/index/LocalMangaIndexDao.kt`
- `tools/check_source.py`

上一批已改动（本轮核对）：

- `app/src/main/kotlin/app/aether/bookmarks/domain/LocalBookmarkPages.kt`（新增）
- `app/src/main/kotlin/app/aether/bookmarks/ui/AllBookmarksViewModel.kt`
- `app/src/main/kotlin/app/aether/details/ui/pager/bookmarks/BookmarksViewModel.kt`
- `app/src/main/kotlin/app/aether/core/image/CoilImageView.kt`
- `app/src/main/kotlin/app/aether/core/util/ext/Uri.kt`
- `app/src/main/kotlin/app/aether/details/domain/DetailsLoadUseCase.kt`
- `app/src/main/kotlin/app/aether/details/ui/DetailsViewModel.kt`
- `app/src/main/kotlin/app/aether/details/ui/pager/pages/MangaPageFetcher.kt`
- `app/src/main/kotlin/app/aether/favourites/data/FavouritesDao.kt`
- `app/src/main/kotlin/app/aether/favourites/domain/LocalFavoritesObserver.kt`
- `app/src/main/kotlin/app/aether/favourites/domain/model/Cover.kt`
- `app/src/main/kotlin/app/aether/list/ui/preview/PreviewViewModel.kt`
- `app/src/main/kotlin/app/aether/local/data/LocalMangaRepository.kt`
- `app/src/main/kotlin/app/aether/local/domain/LocalObserveMapper.kt`
- `app/src/main/kotlin/app/aether/picker/ui/page/PagePickerViewModel.kt`
- `app/src/main/kotlin/app/aether/reader/domain/PageLoader.kt`
- `app/src/main/kotlin/app/aether/reader/ui/ReaderActivity.kt`
