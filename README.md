# 🌿 书忆 · 私密日记本

> 提笔留念，记下日常心情与生活碎片。
> **原生 Android 应用（纯 Java / Android Framework，非 HTML 套壳、无 WebView）**，本地优先 —— 你的日记只属于你自己。

## ✨ 功能一览（原生版 v3.0.0）

| 模块 | 内容 |
| --- | --- |
| **日记 · 时光足迹** | 时间轴日记流、日记卡片双模式、搜索、心情/天气/收藏、照片九宫格、收藏与删除 |
| **日记详情 / 编辑** | 日期时间、5 种心情、5 种天气、分类与标签、地点、本地图片、语句润色、字数统计、收藏、分享卡片 |
| **日历视图** | 月历翻页、日期照片圆形缩略图/心情标记、选中日期日记列表 |
| **情绪温度计** | 月度篇数/字数/连写天数、高频心情与建议、心情分布环形图、情绪波形走势图 |
| **书包** | 时段问候与连写天数、情绪仪表盘、时光胶囊与心愿清单、树洞小屋最新叶子 |
| **时光胶囊 / 心愿清单 / 树洞小屋** | 封存与到期开启、子项进度清单、匿名叶子墙与轻轻回应 |
| **分享卡片** | 5 套模板（经典/极简/书信/手账/黑白），原生 Canvas 导出 PNG |
| **备份与恢复** | 自动本地备份（45 秒节流）、手动立即备份与恢复、JSON / Markdown 导出 |
| **同步** | **WebDAV 同步**（上传 / 下载合并 / 可选自动同步）＋ **局域网直连**（同一 Wi-Fi 设备间 HTTP 直传） |
| **设定** | 5 套主题 + 4 组自定义预设、6 种字体、应用锁 PIN、备份/同步/隐私说明 |

## 🚀 构建原生 APK

```bash
python3 tools/build_native.py
# 输出：dist/书忆-原生版-v3.0.0.apk、dist/书忆-原生源码-v3.0.0.zip
```

构建链路：`javac`（Java 8 源码）→ `d8`（Dalvik DEX）→ `aapt2`（资源与清单）→ `zipalign` → `apksigner`（v1/v2 签名）。
仅依赖 JDK 17 + Android SDK 34（build-tools 34.0.0），不依赖 Gradle、Maven、WebView 或任何第三方框架。

另有离线单文件网页版（v2.1.0，简体「书忆」）：

```bash
python3 tools/build.py           # dist/书忆-单文件版-v2.1.0.html
python3 -m http.server 8000 --directory src --bind 0.0.0.0
```

## 🔄 WebDAV / 局域网同步

默认完全离线；只有你主动配置后才会连接你指定的目标。

### 方式 A：WebDAV（自建网盘 / 局域网服务）

1. 在电脑或 NAS 上运行随附的零依赖局域网服务：
   ```bash
   python3 tools/lan_sync.py                 # 默认 8765 端口
   python3 tools/lan_sync.py --token mypass  # 可选密码保护
   ```
2. 在书忆打开「设定 → WebDAV 同步」，填入服务器地址（可选用户名/密码），点「测试连接」「上传」或「下载合并」。
3. 也可填任意支持 CORS 的 WebDAV 服务（群晖、Nextcloud 等）；合并按 id + 时间戳去重，较新的一方胜出，不覆盖本地外观设置。

### 方式 B：局域网直连（同一 Wi-Fi 设备间直传）

1. 在设备 A 打开「设定 → 局域网直连 → 开启本机共享」，屏幕显示 `http://192.168.x.x:8765/`。
2. 在设备 B 点「从附近设备接收」，输入该地址，即可直接拉取并合并日记。

## 📦 产物寄存约定

- **GitHub**：仅作临时源码寄存与 GitHub Actions 自动构建。
- **Google Drive `日记/产物`**：每轮的重要源码包、可运行程序（APK / HTML）、美术资源包与说明文档寄存于此。

## 🧩 目录结构

```
native_app/                 原生 Android Java 工程（v3.0.0 主程序）
  AndroidManifest.xml       包名 app.shuyi.journal，名称「书忆」
  src/app/shuyi/journal/
    Main.java               Activity 外壳、主题、底部导航、对话框
    Data.java               数据模型、JSON 本地存储、备份、合并
    Theme.java              配色、字体、心情/天气/分享规格
    UI.java                 原生控件构造与线性图标
    Screens.java            时间轴、日历、书包
    Screens2.java           统计、胶囊、心愿、树洞、编辑、详情、设定、分享
    Charts.java             环形图、走势图
    Sync.java               WebDAV 与局域网 HTTP 直连
    FileProvider.java       分享图片授权
  res/                      启动图标与主题资源
  assets/                   离线 OFL 字体与示例美术
tools/build_native.py       原生 APK 构建脚本
tools/build.py              单文件 HTML + 分发包构建
tools/lan_sync.py           零依赖局域网 WebDAV 同步服务
src/                        离线网页版（v2.1.0）
docs/REUSED_ORIGINAL_SPEC.md 原作代码分析与复用规格（经原作者许可）
```

## 🔐 隐私

1. 所有日记与图片仅保存在应用私有目录，不上传任何第三方服务器；无账号、无云端、无统计上报。
2. 「语句润色」在本地执行，正文不会离开设备。
3. WebDAV 凭据仅保存在本机；局域网直连仅在同一 Wi-Fi 内设备间传输。
4. 可随时导出全部数据、从本机备份恢复或关闭同步。

## 📄 License

MIT
