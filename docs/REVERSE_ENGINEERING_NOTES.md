# 复刻规格笔记（基于公开截图与 APK 元信息分析）

本文件记录第一轮复刻时从 `日记/半夏日记（2.0.8）.Apk` 与 6 张界面截图中提取的**功能规格**（仅用于干净重写的参考，不含任何原始代码）。

## 1. 应用概况

- Flutter AOT (`lib/arm64-v8a/libapp.so`)，包名 `package:banxia_diary`
- 应用名：半夏日记；定位：「治愈私密日记本，记录日常心情、生活碎片。」
- 服务端：`https://banxiariji.cn/api`（可选云同步）；字体下载 `https://banxiariji.cn/fonts/NotoSansSC.ttf`

## 2. 源码模块映射（从符号表提取）

| 原模块 | 复刻对应 |
| --- | --- |
| `main.dart`, `views/main_navigation_wrapper.dart` | `js/app.js`, `js/ui.js` |
| `models/diary_model.dart`, `diary_media.dart` | `js/store.js` diary 记录 |
| `models/time_capsule_model.dart`, `wish_item.dart`, `wish_templates.dart`, `share_card_template.dart` | `js/data.js`, `js/store.js` |
| `repositories/local_*_repository.dart` | `js/store.js`（localStorage） |
| `services/diary_provider.dart`, `stats_helper.dart` | `js/store.js` query/monthStats/streakDays |
| `services/theme_provider.dart` | `js/views/settings.js` applyTheme |
| `services/ai_service.dart` | `js/views/editor.js` localPolish（本地替代） |
| `services/sync_service.dart`, `auth_provider.dart` | 设定页可选云账户（默认离线） |
| `views/timeline_item.dart`, `diary_card.dart` | `js/views/timeline.js` |
| `views/diary_detail_screen.dart`, `diary_edit_screen.dart` | `js/views/detail.js`, `editor.js` |
| `views/calendar_view.dart` | `js/views/calendar.js` |
| `views/mood_stats_screen.dart`, `mood_weather_helper.dart` | `js/views/stats.js` |
| `views/backpack_tab.dart`, `widgets/dashboard_card.dart` | `js/views/backpack.js` |
| `views/time_capsule_screen.dart`, `capsule_edit_screen.dart`, `capsule_open_screen.dart` | `js/views/capsule.js` |
| `views/wish_list_screen.dart`, `wish_edit_dialog.dart`, `wish_template_picker.dart` | `js/views/wish.js` |
| `views/tree_home.dart`, `tree_write.dart`, `tree_my_leaves.dart`, `tree_bottom_sheet.dart` | `js/views/tree.js` |
| `views/diary_share_card.dart`, `share_card_template_picker.dart` | `js/views/share.js` |
| `views/settings_*.dart`, `theme_settings_dialog.dart`, `font_settings_dialog.dart`, `category_management_screen.dart` | `js/views/settings.js` |

## 3. 视觉规格（从截图像素采样）

- 页面底色：`#FAF9F5`，卡片：`#FFFFFF`，正文：`#2B3A29`，次要文字：`#8A908A`
- 主色（FAB / 选中态 / 手账绿）：`#7A9A71`，时间轴圆点/「开心」：`#4CB050`
- 心情色板：狂喜 `#F1A80B`、开心 `#4CB050`、平静 `#2196F3`、阴郁 `#9C28B1`、难过 `#E91E63`
- 标题/日期/导航使用手写体（原版下载中文字体，复刻版采用 Ma Shan Zheng / Long Cang / ZCOOL 系列 + 系统楷体回退）
- 底部悬浮胶囊导航：日记 / 日历 / 中央绿色毛笔 FAB / 书包 / 设定

## 4. 关键文案与交互清单

- 引导：「🌱 种下半夏，开始属于您的高保真离线手账之旅」「同意并继续」
- 空态：「半夏日记，提笔留念。点击下方毛笔开启今天的心情日记吧」
- 编辑：「今天发生了什么有趣的事？记录下这一刻吧...」「最多只能添加 9 张图片」「提笔忘字，正文不能为空哦 ✍️」
- 情绪建议：
  - 开心：「这个月心情不错，保持这份好心情继续前行 ☀️」
  - 平静：「这个月内心平静安详，享受这份宁静时光 🌿」
  - 阴郁：「这个月有些小情绪，不妨出去走走散散心 🌥️」
  - 狂喜：「这个月你能量满满！记得分享快乐给身边的人 ✨」
- 胶囊：「✨ 已封存，将于 … 开启」「🕰 时光胶囊提醒」「你有 N 封时光胶囊到了可以开启的日子了！」
- 树洞：「这里没有人认识你。你可以完全做自己……7天后，一切随风飘走」「这片叶子将在 7 天后自动飘走」「回应已送上 🌿」「默默路过」
- 分享模板描述：「纯文字大字，适合分享一句心得」「活泼手账，心情天气置顶」「仿信纸风格，正文居中」「日期、图片、正文、标签、品牌」
- 字体选项：系统默认 / 清新半夏 / 清新圆体 / 草书 / 小薇手札
- 主题描述：「草木香气，温和治愈 (推荐)」

## 5. 观察到的服务端路径（仅记录，默认不联网使用）

`/login.php`, `/register.php`, `/sync.php`, `/sync_capsules.php`, `/sync_wishes.php`, `/upload.php`,
`/optimize.php`, `/check_vip.php`, `/app_check.php`, `/bind_email.php`, `/change_password.php`,
`/forgot_password.php`, `/reset_password.php`, `/verify_email.php`, `/delete_account.php`,
`/cancel_delete.php`, `/geolocation.php`, `/logout.php`, `/tree/write_leaf.php`,
`/tree/get_leaves.php?page=`, `/tree/get_leaf_detail.php?id=`, `/tree/respond_leaf.php`,
`/tree/delete_leaf.php`, `/tree/my_leaves.php`

## 6. 下一轮可原创扩展建议

- 多端同步协议（自托管、端到端加密）
- Markdown / 长文排版、语音日记、地点天气自动补全
-  export 为 EPUB / 年刊排版
- 数据看板扩展：年度回顾、词云、写作热力图
- 时间轴无限滚动与标签强关联
