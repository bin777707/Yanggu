# 🧲 网页资源抓取 Pro · DevTools 全量快照

一键监听并抓取网页上的**各类资源、源码、网络请求、网址**，以及 **DevTools 全部面板数据**，停止后打包为 ZIP 下载。

## 📦 文件

- [`web-resource-capture.user.js`](./web-resource-capture.user.js) — 油猴脚本本体（v2.1.1，单文件，直接安装）
- [`demo.html`](./demo.html) — 演示页（可下载脚本、触发 fetch/XHR 测试）

## 🚀 安装

1. 浏览器安装 **Tampermonkey** 扩展
2. 新建脚本 → 粘贴 `web-resource-capture.user.js` 全部内容 → `Ctrl+S` 保存（或直接把 `.user.js` 拖进浏览器）
3. 打开任意网页 → 右下角出现 **「DevTools 全量抓取」** 面板

> 依赖 JSZip（`@require` 从 jsdelivr 加载）；截图功能动态加载 html2canvas。首次使用需能访问 CDN。

## 🎮 操作

| 操作 | 说明 |
|------|------|
| **▶ 开始监听** | 开始记录全部数据，面板实时刷新 |
| **⏹ 停止监听** | 停止并汇总（资源/网络/控制台/错误/性能） |
| **📦 导出 ZIP** | 打包下载全部数据 |
| **📷 截图** | 整页截图（DevTools Capture screenshot） |
| **📄 导出当前列表** | 把当前标签页数据单独导出为 JSON/TXT |
| **🗑 清空** | 清空记录 |
| **⚙ 设置** | 下载节流 / 缓存复用 / 限流暂停 / 大小限制 |
| **标签页** | 📦资源 / 🌐网络 / 🖥控制台 / ⚡性能 / 🗄应用 / 🧬页面 / ❌错误 |
| 🔍 搜索框 | 按关键字过滤当前列表 |
| 拖拽 | **面板标题栏**和**右下角悬浮球**都可拖动 |
| 缩放 | 拖动面板**右下角**调整大小 |
| ⛶ | 面板全屏 / 还原 |
| 油猴菜单 | 开始/停止、导出 ZIP、截图、清空 |

## 🛡 防封 IP / 限流保护

导出时默认开启以下保护（可在 ⚙ 设置调整）：

- **下载间隔**：每个资源下载之间默认间隔 300ms，避免瞬间大量请求被封
- **缓存复用**：同源资源优先用 `fetch(cache:'force-cache')` 命中浏览器缓存，**不重复请求服务器**
- **限流自动暂停**：连续 3 次遇到 `429 / 403` 时弹出确认，可选择停止下载（已记录数据仍会保存）
- **仅元数据模式**：关闭「下载资源文件本体」后，导出只记录 URL/大小/状态，**完全不产生下载请求**
- 单文件大小上限、超时时间、列表显示条数均可调
- **导出防卡死**：所有响应体有总预算（32MB，超出自动截断）、IndexedDB/Cookie/Cache 等异步采集均带超时、manifest 只存摘要不重复全量日志、二进制资源不压缩（STORE）仅文本压缩，生成 ZIP 不再卡死

## 🖱 悬浮球 / 面板拖拽

- 右下角 **🧲 悬浮球**：按住即可拖动（已修复）
- 面板 **标题栏左侧 ⠿**：按住拖动面板
- 面板 **右下角**：拖动缩放
- **⛶**：全屏 / 还原

## 📋 覆盖的 DevTools 面板

### 🌐 Network（网络）
- `fetch` / `XMLHttpRequest` / `WebSocket` / `EventSource(SSE)` / `sendBeacon` 全拦截
- 方法、URL、状态码、状态文本、耗时、**完整请求头与响应头**、请求体、响应体（文本类最多 4MB）
- 资源加载错误、超时、Promise 未处理拒绝

### 📦 资源
- 图片 / 视频 / 音频 / JS / CSS / 字体 / 文档 / iframe / embed / 表单 / CSS 背景图 / meta、canonical
- 通过 `PerformanceObserver(resource)` + `MutationObserver` + DOM/Shadow DOM 全量扫描

### 🖥 Console（控制台）
- `log/info/warn/error/debug/trace/dir/table/assert/count/group/time/timeEnd...` 全量拦截
- 参数序列化（对象/错误/DOM/循环引用处理）+ 调用堆栈

### ⚡ Performance（性能）
- Navigation Timing（`performance.timing` 全字段 + navigation entry）
- Paint Timing、Resource Timing 全量、Long Tasks、LCP、CLS(Layout Shift)、内存、marks/measures

### 🗄 Application（应用）
- Cookies（`GM_cookie` 完整属性，回退 `document.cookie`）
- localStorage / sessionStorage 全量
- **IndexedDB**（库/版本/对象存储/数据）、**Cache Storage**、**Service Worker** 注册信息

### 🧬 Elements / Sources（元素与源码）
- 渲染后完整 HTML（`page-source.html`）
- DOM 树 JSON（含 **Shadow DOM**、属性、文本，限 6 万节点）
- 内联 `<script>` / `<style>` 提取

### 🔒 Security / 🌍 Device
- 协议、`isSecureContext`、`crossOriginIsolated`、nextHopProtocol、权限状态
- UA、平台、CPU 核数、内存、屏幕、DPR、插件、MIME、网络类型、webdriver 等

### 🔗 网址
- 全部 `<a href>`（TXT + CSV）、meta、canonical、表单 action

## 📦 ZIP 包结构

```
devtools-capture-<域名>-<时间>/
├── page-source.html            # 完整页面源码
├── dom-tree.json               # DOM 树（含 Shadow DOM）
├── page-info.json              # 页面信息
├── manifest.json               # 总清单（全部数据索引）
├── application.json            # cookies/存储/IndexedDB/Cache/SW
├── performance.json            # 导航/绘制/资源/LCP/CLS/长任务/内存
├── security.json               # 协议/权限
├── device.json                 # 设备与浏览器
├── console.json / console.txt  # 控制台日志
├── errors.json                 # JS/资源/Promise 错误
├── network-log.json / .csv     # 网络请求（含头与体）
├── websocket-log.json          # WS/SSE
├── resources-list.csv / .txt
├── inline/                     # 内联 script-*.js / style-*.css
├── storage/                    # localStorage / sessionStorage / cookies
├── links.txt / links.csv
├── resources/
│   ├── images/ videos/ audios/ scripts/ styles/
│   ├── fonts/ documents/ iframes/ api/ other/
└── failed-downloads.txt        # 下载失败清单
```

## ⚙️ 说明与限制

- 跨域资源用 `GM_xmlhttpRequest` 下载（绕 CORS），失败记入 `failed-downloads.txt`
- 单个响应体最多 4MB；单个导出文件上限 200MB
- 建议先点「开始监听」再刷新/操作页面；脚本在 `document-start` 注入，可拦截早期请求
- 仅供学习与合法用途
