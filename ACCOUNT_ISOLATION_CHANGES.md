# Aether 账户隔离修复 — 源码级改动汇总（未编译）

生成时间: 2026-12-19 14:59:28 (Asia/Shanghai)

## 目标
修复切换账户后仍能看见前一账户数据（历史/书签/收藏/书架标签/下载/本地索引）的问题。
引入每账户加密 account.bin，切换时快照→清空→还原；有密码则切换/恢复需密码；默认加密防备份提取。

## 一、数据库层：共享表加 account_id（迁移 29→30）
- 新增 core/db/migrations/Migration29To30.kt：给 history/favourites/bookmarks/tracks/track_logs/local_index/favourite_categories/preferences 加 account_id INTEGER NOT NULL DEFAULT 1（旧数据归属默认账户 1）。
- MangaDatabase.kt：DATABASE_VERSION 29→30，注册 Migration29To30。
- 实体加 accountId 字段：HistoryEntity, FavouriteEntity, BookmarkEntity, TrackEntity, TrackLogEntity, LocalMangaIndexEntity, FavouriteCategoryEntity, MangaPrefsEntity。
- MangaEntity 保持共享（不按账户分区），manga_sources 亦共享。

## 二、DAO 全部按账户过滤（读/写/删）
- HistoryDao：findAll/search/observe/find/findPopular*/count/delete/recover/clear/gc 全部带 accountId；新增 dump(accountId)、findAllEntities、deleteAll/deleteAllForAccount。
- FavouritesDao：全部 SELECT/UPDATE/DELETE 带 accountId；排序子查询与过滤条件（getCondition/getOrderBy）用 favourites.account_id 关联 history/tracks/local_index；新增 findAllEntities/deleteAllRows。
- FavouriteCategoriesDao：查询/更新/删除带 accountId；getMostUpdatedCategories 子查询按 account_id 关联；新增 deleteAllRows。
- BookmarksDao：查询/删除带 accountId；新增 findAllEntities/deleteAllRows。
- TracksDao / TrackLogsDao：查询/更新/删除带 accountId；新增 findAllEntities/clearAll。
- PreferencesDao：查询/更新带 accountId；新增 getAll/deleteAllRows。
- LocalMangaIndexDao：查询/删除带 accountId；新增 findAllEntities/clearAll。

## 三、Repository/用例注入 AccountSession，按 activeId 过滤
- HistoryRepository, FavouritesRepository, BookmarksRepository, TrackingRepository, MangaDataRepository, LocalFavoritesObserver, HistoryLocalObserver, ProgressUpdateUseCase, MigrateUseCase, TrackWorker.Scheduler, TrackerDebugViewModel。
- 所有 observe* 流用 activeIdFlow.flatMapLatest 包裹，切换账户后自动重新查询（全局刷新，书签/历史/收藏/下载/书架标签不再残留）。

## 四、每账户加密 account.bin（AccountVault.kt）
- 信封加密：AES-256-GCM 数据密钥(DEK)加密快照；DEK 用 PBKDF2-HMAC-SHA256(password) 或应用私有 fallback key 包裹。
- 设密码时内置：changePassword 重包装 DEK，快照无需明文解押；无密码账户用设备私有随机 key（默认加密，防备份直接提取）。
- 格式头 AETHERVAULT2 + flags + salt + wrapIv + wrappedDek + dataIv + 密文；GCM 认证保证密码错误即失败。
- verifySnapshotBytes / isPasswordProtected 支持恢复时按“原加密密码”校验。

## 五、切换编排（AccountDataSwitcher + AccountRepository）
- snapshotAndClear：读当前账户表→写加密快照→清空共享表。
- restoreAccount：读快照→清表→还原 manga/历史/收藏/分类/书签/偏好/tracks/logs/localIndex。
- switchTo/createAccount/deleteAccount/changePassword 全部接入；有密码且进程未缓存密码时，要求输入当前账户密码（needsOutgoingPassword）。
- 新账户密码门：目标账户有密码→输入目标密码；当前账户有密码且未缓存→再输入当前密码。

## 六、备份/恢复
- 新增 BackupSection.ACCOUNT_VAULT：备份写出当前账户 account.bin；恢复前读取该段并用其原加密密码校验（restore 对话框先问密码），restoreBackup 传 vaultPassword 导入。
- AppBackupAgent 构造注入 AccountVault/AccountDataSwitcher。
- 备份时先 snapshotOnly 刷新快照，避免导出过期数据。

## 七、验证
- tools/check_source.py：35 项结构检查全部通过（UTF-8 模式）。
- 所有改动 .kt 文件括号/圆括号平衡。
- 全项目 @Query 中 account_id 均绑定 :accountId。
- 未编译 APK、未设备实测（按要求）。

## 待办/风险
- 需完整构建验证（Room 注解处理会校验 SQL 与签名；尤其 FavouriteManga/HistoryWithManga 的 @Relation 与新增列）。
- 需设备实测：切换账户、设/改/删密码、备份恢复（含密码）、冷启动后切换。
- schema JSON 未在 app/schemas 生成（工程此前无该目录），Room 会在首次构建导出；如需版本化请构建后提交。