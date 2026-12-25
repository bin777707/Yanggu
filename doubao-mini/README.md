# 豆包 mini

网页套壳 + 高仿 UI 的轻量级豆包客户端，附带隐蔽浏览器。基于 [Neutralinojs](https://neutralino.js.org/)
打包：不捆绑 Chromium，只借用系统 WebView，安装包只有几 MB。

## 界面

按豆包 App / 网页版录屏高仿还原（深色风格，另有浅色主题）：

- **抽屉侧栏** — 主对话 / 新对话 / 新工作任务 / 定时任务 / 插件·技能 / 更多（项目 / AI 创作 / 资料库），最近对话列表（可删）、底部账号条（头像 + 切换账号 / 通知 / 齿轮进设置）
- **首页** — 问候语「有什么我能帮你的吗？」、对话 / 工作分段切换（工作模式含工作台工具面板）、底部快捷 chips、输入坞（模式 chips：对话 / 领圣诞礼盒 / 录音转写 / AI 创作）
- **对话** — 主对话空状态（大脸 + 自我介绍卡 + 建议问题）、附件面板（拍照 / 相册 / 文件 / 打电话 + 最近照片）、打字机式回复
- **语音/视频通话** — 渐变光球随麦克风音量律动、「请说话」、「选择情景」与挂断确认弹窗、静音 / 共享 / 视频 / 挂断
- **设置（单栏推页，顺序对齐原版）** — 订阅豆包、订阅与额度管理、豆包形象、声音、字号与背景、记忆、通知设置、新对话默认模型、隐私与权限、关于豆包等完整子页；默认数据为占位（几个新对话、占位头像昵称），登录同步后自动替换

## 两种接入方式

1. **连接网页版豆包**：启动本地服务并在同步弹窗扫码登录（打包版可自动拉起服务，需本机有 Node.js）；
   本地演示模式为离线回复，仅用于预览 UI。
2. **隐藏浏览器（Via 风格）**：入口藏在 **设置 → 关于豆包** 页面底部空白区，点击打开内置浏览器：
   多标签页（普通/无痕分组）、书签、历史、无痕模式、电脑模式、夜间模式、页面查找、分享、系统浏览器打开。
   快捷键 `Ctrl/Cmd + Shift + B` 直达。桌面端内嵌受同源策略限制：禁止内嵌的网站（如 doubao.com 网页版）
   在应用内会显示拦截提示，请点「在浏览器打开」；同步脚本需在系统浏览器中的豆包页面运行，或直接用扫码登录。

> 若某个站点禁止 iframe 嵌入（X-Frame-Options），页面区域显示空白 —— 打包版中点「在新窗口打开」
> 或状态栏右侧按钮即可。演示对话与设置数据保存在本地 localStorage。

## 同步登录账户（跟随网页版登录）

侧栏账户卡、设置里的昵称/头像/手机号/订阅/设备、左侧对话列表，默认显示演示数据；
同步成功后会自动替换为你的网页版登录账户信息（数据保存在本机 localStorage，可一键清除恢复演示）。

受浏览器同源策略限制，应用无法在后台静默读取 doubao.com 的登录态，必须在豆包页面内运行一次同步脚本：

1. 点顶栏用户图标（或设置 → 个人资料 → 同步登录账户）打开同步弹窗，点「打开 doubao.com 登录」完成登录（该标签由本应用打开，保持本页不要关闭）；
2. 把弹窗里的「豆包mini同步」按钮**拖到浏览器书签栏**，然后在豆包页面点一下它（或点复制脚本，粘到页面 F12 控制台运行）；弹窗里也有「尝试一键自动获取」，同源受限时多半需要脚本方式；
3. 脚本会提取**昵称、头像、手机号、用户 ID、简介、订阅（免费/专业版）、已登录设备、对话列表（标题+链接）**，
   通过 postMessage 自动回传本页（或复制到剪贴板，粘贴回弹窗点「应用同步数据」）。

应用后：侧栏与设置页立即替换为登录账户；同步到的对话出现在「网页版对话（已同步）」分组，
点击直接在浏览器/独立窗口打开该网页版对话。其余数据也按真实值：缓存大小按 localStorage 实际占用、
设备列表含本机真实系统信息；主题/音色等偏好为本机设置，不跟随账户。

## 本地爬虫服务（抓取网页版 <-> UI 双向对接）

`service/` 是零依赖 Node 服务 (Node >= 18)。数据流：**UI 层 -> 本地服务 -> www.doubao.com**，
抓到的数据直接喂给 UI，UI 的操作也对接回原网页：

| UI 操作 | 服务接口 | 网页版接口 |
| --- | --- | --- |
| 侧栏对话列表 | `GET /v1/conversations` | `POST /im/chain/recent_conv` |
| 打开历史对话 | `GET /v1/conversations/:id` | `/im/conversation/info` + `/im/chain/single` |
| 发送消息（流式） | `POST /v1/chat`（SSE 转发） | `POST /chat/completion`（桌面端五段信封，实测免签名，靠成套 Cookie+设备参数） |
| 删除对话 | `DELETE /v1/conversations/:id` | `/im/conversation/batch_del_user_conv` |
| 账户资料 | `GET /v1/profile` | 资料候选接口（取不到时仍可用页面桥接脚本） |
| 扫码登录 | `POST /v1/qr/start`、`GET /v1/qr/poll`、`POST /v1/qr/collect` | passport 三端点，自动收齐 Cookie（下） |
| 订阅额度 | `GET /v1/quota` | `/alice/commerce/sale/subscription/quota/summary/` 等（已用百分比+重置时间） |

启动与连接：

```bash
cd doubao-mini
npm run service   # 默认 http://127.0.0.1:8787, 同时托管 UI 本身
```

浏览器打开 `http://127.0.0.1:8787` 即可使用完整应用（与服务同源）；也可以从其它静态预览打开，
页面启动时会自动探测本机服务（`GET /health`）。
更省事的是扫码：同步弹窗服务区点「获取二维码」，用豆包 App 扫码确认，服务自动走 passport 轮询并收齐 Cookie 保存（二码约 60 秒过期会自动换新）。无法扫码时再用手动粘贴整段 Cookie。登录 doubao.com 后，把完整 Cookie
（sessionid、sid_tt、uid_tt、ttwid、passport_csrf_token、sessionid_ss、sid_guard、uid_tt_ss 共 8 项，
F12 → Network → 任意 completion 请求的请求头里复制）粘贴到同步弹窗「本地爬虫服务」区保存。
Cookie 只保存在本机 `service/config.json`（权限 0600，已被 .gitignore 排除），只会发往 doubao.com 本身。
连接后：侧栏对话、点开的历史消息、发送的流式回复都是真实网页版数据；未连接时自动回落演示模式与页面桥接同步。

详细协议结论（桌面/Samantha 双协议、IM、扫码登录、额度接口、为何暂不移植纯算签名）见 [RESEARCH.md](RESEARCH.md)。
协议实现参考公开逆向研究 [hj01857655/Doubao2api](https://github.com/hj01857655/Doubao2api) 与
[5201213/doubao-free-api](https://github.com/5201213/doubao-free-api)，仅供个人学习交流；
网页版风控变化时发送可能失败，界面会明确提示并可回退网页版。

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
├── service/                 # 本地爬虫服务 (server.js + doubao-client.js, 零依赖)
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
