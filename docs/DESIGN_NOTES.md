# 書憶 · 设计说明

## 视觉体系

- 纸感底色 `#FAF9F5`，暖白卡片 `#FFFFFF`，鼠尾草绿主色 `#7A9A71`，深绿 `#5C7D55`，浅绿底 `#EAF0E6`，墨绿文字 `#2B3A29`，次要灰 `#8A908A`。
- 心情色：狂喜 `#F1A80B`、开心 `#4CB050`、平静 `#2196F3`、阴郁 `#9C28B1`、难过 `#E91E63`。
- 手写字体栈：`Ma Shan Zheng` / `Long Cang` / `ZCOOL XiaoWei` / 系统楷体回退；正文使用系统无衬线字体。
- 圆角卡片 + 柔和投影 + 底部胶囊导航 + 中央毛笔悬浮按钮。

## 布局约定

- `.phone` 为 `isolation: isolate` 的纵向 flex 容器；`.app` 占据剩余高度并独立滚动；`.bottom-nav` 为相对定位的 flex 子项，与内容区不重叠。
- 时间轴圆点与竖线位于日期栏右侧；日历照片为日期数字的底层（`z-index: 0`）。
- 提示条（`.toast-root`）位于顶部 `top: 96px`，不遮挡编辑页底部按钮与导航栏。
- 编辑页底部操作按钮使用 `.editor-actions`：`white-space: nowrap` 防止「AI 润色」竖排折行。

## 数据与存储

- 主数据键：`shuyi_journal_v1`；本地备份键：`shuyi_journal_backup_v1`。
- 数据结构：`{ diaries, capsules, wishes, leaves, categories, settings }`。
- 图片在客户端压缩为 JPEG data URL（最长边 1100px，质量 0.78），每篇最多 9 张。
- 远端合并（`BX.store.applyRemote`）按 `id` 合并，同 `id` 比较 `updatedAt` / `createdAt` 取较新者；本地外观设置不被远端覆盖。

## 同步协议

- WebDAV：向用户指定 URL 发送 `PUT`（完整 JSON 快照）与 `GET`（拉取快照），可选 Basic 认证；`tools/lan_sync.py` 提供零依赖局域网服务，开放 CORS 并支持 `OPTIONS / PROPFIND`。
- 局域网直连：WebRTC `RTCPeerConnection`（`iceServers: []`，仅本地候选）+ `DataChannel`，通过手工交换邀请码 / 应答码（`SY1-` + base64(JSON)）建立点对点通道，数据以 24KB 分块传输。
