# 豆包 mini

网页套壳 + 高仿 UI 的轻量级豆包客户端，附带隐蔽浏览器。基于 [Neutralinojs](https://neutralino.js.org/)
打包：不捆绑 Chromium，只借用系统 WebView，安装包只有几 MB。

## 界面

按豆包 App / 网页版录屏高仿还原（深色风格，另有浅色主题）：

- **侧边栏** — 新对话、搜索历史、对话列表（可删）、发现 / 浏览器 / 设置、账号卡片（HongBin2 · 免费版）
- **首页** — 问候语「有什么我能帮你的吗？」、对话 / 工作分段切换、快捷指令 chips
- **对话** — 输入坞（模式 chips：对话 / 领免费礼盒 / 录音转写 / AI创作）、附件面板（相机 / 相册 / 文件 / 打电话 + 最近照片）、表情、打字机式回复
- **语音通话** — 渐变光球随麦克风音量律动、「你可以开始说话」、静音 / 共享 / 视频 / 挂断
- **发现** — 智能体分类与卡片网格（Todo for Me、番茄小说服务管家、背单词神器…）
- **设置** — 个人资料、订阅管理（免费版 / 专业版 ¥19.9）、手机号、设备、权限、声音、主题、缓存（232 MB)、关于等完整页面

## 两种接入方式

1. **连接网页版豆包**：首页绿色入口或侧栏「浏览器」打开 `doubao.com`（打包后在独立窗口打开，
   登录后即是完整网页版；本地演示模式为离线回复，仅用于预览 UI）
2. **隐蔽浏览器**：地址栏 + 前进/后退/刷新、书签条、历史记录面板、**无痕模式**（不保存任何记录）、
   外部窗口打开。快捷键 `Ctrl/Cmd + Shift + B` 直达浏览器。

> 若某个站点禁止 iframe 嵌入（X-Frame-Options），页面区域显示空白 —— 打包版中点「在新窗口打开」
> 或状态栏右侧按钮即可。演示对话与设置数据保存在本地 localStorage。

## 本地预览（无需打包）

```bash
cd doubao-mini
npx neu run            # 以桌面窗口运行 (neu update 先拉二进制)
# 或者纯静态预览 (浏览器任何静态服务器都可以):
python3 -m http.server 8000 --bind 0.0.0.0 --directory resources
```

## 打包发布

```bash
cd doubao-mini
npm install            # 安装 @neutralinojs/neu CLI
./build.sh             # neu update 拉二进制 -> neu build --release --embed-resources
```

产物在 `dist/`：Windows `.exe` / Linux / macOS 可执行文件，资源已内嵌，单文件即可分发，
体积约 2–4 MB（不含系统 WebView）。

> 注意：沙箱/代理网络下 release 资产域名（objects.githubusercontent.com）可能不可达，
> 本机正常网络不受影响；`resources/js/neutralino.js` 已是官方 v6.11.0 客户端库，
> `neu update` 可将其刷新为最新版。

## 结构

```
doubao-mini/
├── neutralino.config.json   # 应用配置 (窗口 1180×780, 最小 380×560)
├── package.json             # dev / update / build 脚本
├── build.sh                 # 一键打包
└── resources/               # 全部前端资源 (零构建, 原生 HTML/CSS/JS)
    ├── index.html           # 外壳: 侧栏 + 五个视图 + 通话/相机浮层 + SVG 图标库
    ├── css/app.css          # 高仿样式 (CSS 变量主题)
    ├── js/app.js            # 全部交互逻辑
    ├── js/neutralino.js     # 官方客户端库 (原生 API, 浏览器预览下自动降级)
    ├── icon.svg / icons/appIcon.png
    └── ...
```

## 说明

本项目为 UI 学习演示，与字节跳动 / 豆包官方无关；数据均为本地演示数据。
