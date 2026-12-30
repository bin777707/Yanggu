# 13K 街机厅 · Yanggu

一个**完全离线**的 Android 小游戏合集：把 [js13kGames](https://js13kgames.com/)（每年一届、每款游戏不超过 13KB 的网页游戏比赛）
里挑出来的优质作品打包进 APK，并为**每一款游戏单独适配虚拟按键 / 指针方案**，同时给每款游戏配了**专用的内置修改器（GM 菜单）**。

- 没有任何权限，包括 `INTERNET` —— 断网、飞行模式都能玩
- 每款游戏的操作都按它原本的键鼠逻辑一对一改造：摇杆、方向键、指针盘、触摸直连区域，而不是一套通用手柄糊上去
- 修改器按游戏分别写：能改内部数值的直接改数值（`$.hero.life`、`player.gravity`、`GameManager` 实例、`loadLevel()` 等），
  原版被压缩成单文件、内部对象摸不到的，就用「输入自动化 + 时间流速控制」，条目里写清楚它到底做了什么
- 内置 16 款游戏，图标、界面、虚拟按键全部是本仓库自己画的（`tools/make_icon.py` 生成应用图标）

## 目录

```
web/                  游戏壳 + 游戏资源（也是可直接在浏览器里运行的网页版）
  index.html          游戏库界面
  js/app.js           游戏库、iframe 宿主、面板
  js/pad.js           虚拟按键（stick / dpad / btn / layer / cursor）
  js/keys.js          合成键盘、指针、触摸事件（跨 iframe 注入）
  js/gm.js            修改器框架
  gm/<game>.js        每款游戏自己的修改器条目
  games.json          游戏清单：走向、配色、虚拟按键布局、启动钩子
  games/<game>/       游戏本体（原作者的原始文件 + LICENSE）
  host/prelude.js     注入到游戏页的预置脚本（桌面伪装、错误回传、时间流速）
android/              Android 壳工程（Java，零第三方依赖）
tools/make_icon.py    生成应用图标
```

## 构建

APK 由 GitHub Actions 构建：`.github/workflows/mini13k-apk.yml`（push 后自动出包，并发布到 Release `mini13k-v1`）。

本地构建：

```bash
cd android && gradle assembleDebug
# 产物：android/app/build/outputs/apk/debug/app-debug.apk
```

`android/app/build.gradle` 把 `web/` 直接作为 assets 打包，所以改网页不需要动 Java。

## 原理（几个关键点）

1. **虚拟站点**：`MainActivity` 用 `shouldInterceptRequest` 把 `https://appassets.local/...` 映射到 assets，
   游戏于是有正常同源环境（`fetch`、`localStorage`、ES module 都能用），但完全不出网。
2. **iframe + srcdoc 注入**：打开游戏时先取到游戏 HTML，注入 `<base>`、预置脚本和（可选）启动钩子，再塞进 iframe。
   同源之后宿主可以直接 `eval` 到游戏作用域，修改器因此能读到 `player`、`$`、`loadLevel()` 这些内部对象。
3. **单文件压缩游戏怎么办**：预置脚本在游戏脚本之前接管 `requestAnimationFrame` / `performance.now`，
   提供时间流速与暂停；修改器再用高频合成按键做「自动连击 / 自动施法」这类输入自动化。
4. **事件合成**：键盘事件同时在 `code` / `keyCode` / `which` 上填值，兼容 13KB 游戏常见的三种读法；
   指针事件按游戏需要发 `pointer*` 或 `mouse*`，触摸类游戏直接把真手指透传给游戏。

## 游戏清单

完整的 16 款清单（画面方向、虚拟按键映射、每款修改器条目）见 [docs/games.md](docs/games.md)。
数据源是 `web/games.json` 与 `web/gm/*.js`，`python3 tools/gen_docs.py` 可重新生成。
游戏版权归各作者所有，均使用其公开仓库中的原始文件与许可。

## 下载

最新 APK：<https://github.com/bin777707/Yanggu/releases/tag/mini13k-v1>（Debug 签名，直接安装即可）

## 浏览器预览

`web/` 是纯静态站点，`python3 -m http.server -d web 8080` 即可在浏览器里玩（没有 Android 桥时自动降级）。

## 真机适配说明

- **显示质量**：游戏页里的 `devicePixelRatio` 默认压到 1（手机原生 2.5~3.5），
  canvas 像素量因此降到 1/6~1/12，这是治"卡到离谱"的主要手段。
  游戏库里点右上 **⚙**，或游戏内「≡ → 高清渲染 / 流畅模式」都能切：
  高清渲染按 2× 像素渲染（更清楚、更耗电），流畅模式再把渲染分辨率降 20%。
  游戏内切换会自动重新载入当前游戏，标签上会显示当前真实倍率（如「渲染 2.00×」）。
- **帧预算（安卓优化核心）**：预置脚本量的是「游戏自己每帧花了多少毫秒」，
  超过 13ms 自动降档 60 → 45 → 30 → 24 帧，连续 6 次都很轻才升回来。
  帧率默认按 60 帧封顶（120Hz 屏不会白跑两倍），「≡ → 省电模式 / ⚙ → 省电模式」
  再把上限压到 30 帧：js13k 小游戏用不上 60 帧，锁帧后发热和耗电大概减半，玩起来几乎没有区别。
  退到后台时（`onPause`）整个 WebView 的 JS 计时器 + rAF 一起停，音频也跟着挂起。
- **音频开销**：js13k 游戏普遍是「每个音符一个振荡器」，弹幕一多就把音频线程塞满，
  表现出来就是声音卡、跟着整局卡住。预置脚本给同时发声数加了上限（超出只丢声音、不丢帧），
  并且把 `AudioContext` 复用（安卓 WebView 同时开 3 个以上实时上下文会明显抢 CPU）。
  诺曼（norman）另有专项补丁：它给每件乐器建一个 `ConvolverNode`、冲激响应 6 秒 × 2 声道，
  进游戏时光生成 IR 就要跑一百多万次 `Math.random`，之后 7 个长卷积在手机上根本跑不动 ——
  已换成廉价延迟混响，实测初始化耗时降到约 1/5、随机数调用降到 0。
- **画布自适应**：有游戏按第一次拿到的窗口尺寸写死 canvas 像素大小，转屏/分屏之后就被裁掉一块；
  预置脚本在布局尺寸超过视口时用 `transform` 等比缩小（不动布局尺寸，坐标换算仍然对得上），
  所以诺曼这类游戏不会再显示不全。
- **即时续玩 / 即时存档**：「退出游戏」不再销毁那一局，画面挪到后台暂停（4 帧/秒），
  游戏库顶部会出现「继续玩 某游戏」，点一下原样接着打。「≡ → 即时存档 / 读取存档」
  另外把游戏的本地进度打成快照存起来（跨重开有效）。
- **系统栏**：Android 11+ 用 `WindowInsetsController` 隐藏状态栏/导航栏，
  系统栏一旦冒出来会在 1.6 秒后自动收回。
- **暂停**：打开菜单 / 修改器 / 诊断面板时游戏自动暂停，只冻结时间（`__Y.setPaused`），
  **不**再向 iframe 派发 blur——斯巴达这类 blur 会自己进暂停画面、而且只认 P 键，
  上一版就是这么卡在「[P] to Resume」的。面板上显示「已暂停」，关掉即继续。
- **虚拟按键**：一律是半透明纯色，没有渐变和阴影，压住画面时不抢视线；按键全部按各游戏源码里的
  真实键位配（比如诺曼 P 暂停、greeble P 开始 / R 回标题、edge 空格确认落点）。
- **游戏库**：卡片直接把中文名 + 一句话画在封面上（老 WebView 不认 aspect-ratio，改用 padding 撑比例），
  右上角 🎲 随机开一款、⚙ 显示设置。
- **卡死自救**：「≡ → 重新载入画面」整体重建当前游戏；载入超过 6 秒，
  载入页会出现"卡住了？点这里重试"按钮；载入期间 ✕ / ≡ 依然可点。
- **资源缓存**：assets 响应带 `max-age`，WebView 不再每次重新读盘。
