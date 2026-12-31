# 原作代码分析与复用规格

> 经原作者明确许可，对其 2.0.8 版 Android 包进行静态分析与代码/规格复用。
> 分析对象：`lib/arm64-v8a/libapp.so`（Flutter / Dart 3.12.2 AOT，arm64，compressed pointers）。
> 方法：以版本匹配的 Dart AOT 运行时加载目标快照，重建对象池与类/方法结构，导出 1,113 份带符号汇编与 41,298 条对象池记录；从 `package:banxia_diary` 的 56 个源文件路径中恢复精确文案、配色、字体与交互规格。
> 本文件只记录规格与结论；中间分析产物保存在 `work/`（不进入版本库与分发包）。

## 原作模块结构（56 个源文件）

- `models/`: `diary_model`, `diary_media`, `share_card_template`, `time_capsule_model`, `wish_item`, `wish_templates`
- `repositories/`: `diary_repository`, `local_diary_repository`, `local_capsule_repository`, `local_wish_repository`
- `services/`: `ai_service`, `auth_provider`, `capsule_provider`, `category_provider`, `diary_provider`, `export_service`, `media_service`, `sync_service`, `theme_provider`, `wish_provider`
- `views/`: `main_navigation_wrapper`, `timeline_item`, `diary_card`, `diary_edit_screen`, `diary_detail_screen`, `diary_share_card`, `share_card_template_picker`, `calendar_view`, `mood_stats_screen`, `mood_weather_helper`, `backpack_tab`, `dashboard_card`, `time_capsule_screen`, `capsule_edit_screen`, `capsule_open_screen`, `wish_list_screen`, `wish_edit_dialog`, `wish_template_picker`, `tree_home`, `tree_write`, `tree_my_leaves`, `tree_bottom_sheet`, `settings_about`, `settings_account`, `settings_appearance`, `theme_settings_dialog`, `font_settings_dialog`, `category_management_screen`, `export_dialog`, `media_grid`, `media_preview_screen`, `auth_screen`, `beta_badge_dialog`, `user_agreement_screen`, `privacy_policy_screen`
- 本地存储键：`banxia_diaries_box`、`banxia_capsules_box`、`banxia_wishes_box`、`banxia_media`；偏好键 `banxia_auth_token`、`banxia_auth_username`、`banxia_api_url_pref`、`banxia_auto_sync`、`banxia_user_id`（云端部分在书忆中已按用户要求移除）。

## 精确配色（从对象池 Color 对象还原）

| 主题 | 底色 | 主色 | 文字 |
| --- | --- | --- | --- |
| 清新半夏（推荐） | `#FBF9F5` | `#7A9A72` / 深 `#5D7A68` | `#2B3A29` |
| 暮秋暖橙 | `#FCF7F2` | `#E2A48E` / 深 `#D48265` | `#3D2C2A` |
| 深墨夜鸮 | `#161A18` / 卡 `#202622` | `#6E947B` / 深 `#9CB597` | `#E2E7E2` |
| 极简素白 | `#F7F7F7` / 卡 `#FFFFFF` | `#333333` / 深 `#111111` | `#111111` |

自定义配色预设：
- 🌸 樱花粉：主 `#E8A0BF`，底 `#FDF6FA`，字 `#4A3038`，辅 `#9A7A85`
- 🌿 薄荷青：主 `#6BAF8D`，底 `#F2F9F5`，字 `#2A4034`，辅 `#7A9A84`
- 💜 薰衣草：主 `#9B8EC4`，底 `#F8F6FC`，字 `#36304A`，辅 `#8A7DA0`
- 🌊 海盐蓝：主 `#7BA8C9`，底 `#F4F9FC`，字 `#2D3D4A`，辅 `#7A95A8`

中性色：次要文字 `#8A908A` / `#8C958E`，分割 `#E2E7E2`。

## 字体与分享模板

- 字体：系统默认、宋体、行楷手写、可爱圆体、清新圆体、草书。
- 分享卡片模板：经典（日期、图片、正文、标签、品牌）、极简（纯文字大字）、书信（仿信纸居中）、手账（心情天气置顶）、黑白（黑白极简，图片自动转灰）。

## 导出规格

`export_dialog`：格式（TXT / PDF / JSON）、范围（全部 / 本月 / 近30天 / 自定义起止日期）、排序（旧→新 / 新→旧）、分页（连续 / 按天）、包含图片开关。

##  editor / detail 精确文案

- 编辑页：`AI 优化建议`（原文 / 优化后 / 应用）、`内容还没有保存，是否要保存再离开？`、`内容已修改，是否要保存再离开？`、`不保存` / `保存`、`未记录位置` / `选择位置` / `清除位置` / `刷新定位` / `开启后自动记录位置天气`、`🏷️ 新增随笔分类`、`输入分类名称 (例如: 灵感、美食...)`。
- 详情页：`🍂 撕下这页？` — `撕下这篇随笔后，往日的回忆将彻底消散哦。确认要撕下这一页吗？`、`记于 … · 约 … 字`。
- 分类默认：日常、生活、旅行、工作、学习、心情、随笔。
- 心情建议：狂喜「这个月你能量满满！记得分享快乐给身边的人 ✨」；开心「这个月心情不错，保持这份好心情继续前行 ☀️」；平静「这个月内心平静安详，享受这份宁静时光 🌿」；阴郁「这个月有些小情绪，不妨出去走走散散心 🌥️」；难过「这个月辛苦了，给自己一个温暖的拥抱 🌧️」。

## 书忆中的复用与取舍（v2.1.0 起）

- **复用**：完整配色体系（含自定义 4 套预设，主主题在书忆中改名为「青纸墨绿」以彻底去除旧品牌字样）、字体清单、5 套分享模板（含黑白灰度）、导出范围/排序/分页/含图片规格、编辑与删除文案、默认分类、心情建议、设置项结构与交互细节。
- **不复用**：原作的云端账户、VIP 特权、统计上报、服务端字体下载、树洞联网、ICP 备案与原品牌文案；这些已按用户要求清除，同步能力改为自主可控的 WebDAV / 局域网直连。
