# 涟 Link

> 局域网点对点聊天 + 文件传输（Flutter）。不经过任何服务器。

Link 把两种体验合在一起：

- **主模式：聊天**（参考 [LanChat](https://github.com/zyqg/LanChat)）—— 左侧会话列表（群聊 + 设备），右侧气泡消息，文件以气泡卡片形式展示。
- **文件模式：传输**（参考 [LocalSend](https://github.com/localsend/localsend)）—— 发送页是设备卡片网格，点设备即选文件发送；接收页是待机动画 + 本机可连接地址。

底层提供三种“联通引擎”，同一台设备可以同时开启，哪个通就用哪个。

## 连接引擎

| 引擎 | 发现方式 | 传输方式 | 适用场景 | 互通 |
| --- | --- | --- | --- | --- |
| **A · Link 原生** | UDP 组播 `224.0.0.167:53320` + 子网广播 | HTTP REST `/api/link/v1/*`，先 `offer` 征求同意再逐个 `upload` | 普通家用 / 办公 Wi-Fi，支持多文件 | Link ↔ Link |
| **B · LanChat 兼容** | UDP 广播 `45678` | TCP `45679` 消息 + `45681` 文件流（与 LanChat 同格式） | 和现有 LanChat 设备互通 | Link ↔ LanChat、Link ↔ Link（群聊 / 私聊） |
| **C · 子网探测 / 手动 IP** | 对本机每个 `/24` 网段逐 IP 探测（HTTP `info` + TCP 45679） | 复用 A 或 B 的协议 | 组播与广播被路由器 / 交换机过滤的网络 | 同上 |

引擎 C 的思路参考了 LocalSend：组播失效时回退到子网扫描，并允许手动输入 IP。
LocalSend 的官网也说明了这两种兜底方式：组播不通时自动做子网 HTTP 扫描，或在发送页手动输入对方 IP。

### 关于 LocalSend 互通

Link 的引擎 A **不是** LocalSend 的协议：LocalSend 使用 HTTPS 与证书指纹，Link 目前是明文 HTTP 加自定义路径。
因此 Link 与官方 LocalSend 不能直接互传，这是有意的取舍，后续可以把引擎 A 升级为 LocalSend v2 协议（需要实现自签证书与指纹校验）。

## 功能

- 设备自动发现（A、B 同时工作，设备列表按协议打标签）
- 群聊（广播给所有在线设备）与私聊
- 文字消息：回车发送，发送失败会显示提示
- 文件发送：支持多选；接收方弹窗确认，60 秒未处理自动拒绝
- 传输进度、速度、成功 / 失败 / 拒绝状态
- 手动添加设备（IP 或 IP:端口），用于探测不到的情况
- 网络诊断：检查组播加入、广播发送、本机 HTTP 自检、各引擎运行状态，并给出排查建议
- 设备名称、保存位置、引擎开关持久化
- 宽屏（≥760px）使用侧边导航并排显示，窄屏使用底部导航

## 目录结构

```
link/
├─ lib/
│  ├─ main.dart                  入口与主题
│  └─ src/
│     ├─ model.dart              设备 / 消息 / 传输记录 / 线路常量
│     ├─ engine.dart             LinkEngine 与 LinkHost 接口（引擎只依赖接口）
│     ├─ native_engine.dart      引擎 A：Link 原生（组播 + HTTP）
│     ├─ lanchat_engine.dart     引擎 B：LanChat 线路兼容
│     ├─ probe.dart              引擎 C：子网探测 / 手动连接
│     ├─ controller.dart         中枢：引擎生命周期、设备表、会话、传输
│     ├─ diagnostics.dart        连通性诊断
│     ├─ settings.dart           设置持久化
│     ├─ net_utils.dart          本机地址、/24 前缀、文件名清理、唯一路径
│     ├─ platform_bridge.dart    Android 组播锁的 MethodChannel 封装
│     └─ ui/                     shell / chat_page / transfer_page / settings_page / widgets
├─ android/app/src/main/        AndroidManifest、MainActivity（MulticastLock）
└─ test/protocol_test.dart      协议与工具函数单测
```

## LanChat 线路格式（引擎 B）

按 LanChat 源码 `lib/main.dart` 实现：

- 发现：UDP `255.255.255.255:45678`，`{"kind":"announce","id","name","deviceType","port"}`；下线 `{"kind":"bye","id"}`。
- 文字：TCP `45679`，一次连接写入一个 `{"kind":"message", ...,"type":"text"}` JSON 后关闭。群聊 `targetId = "group:lan"`。
- 文件请求：`type:"file_request"` → 对方回 `file_accept` / `file_reject`（同样走 45679，`targetId` 为对方 ID）。
- 文件流：发送方连接 `45681`，先写一行 JSON 头（`type:"file_stream"`，以 `\n` 结尾），之后直接写原始字节。

**注意**：与 LanChat 共用端口，同一台机器不能同时运行 LanChat 与 Link 的引擎 B。
我没有实机与 LanChat 对测，互通性需要你用两台设备验证。

## Link 原生协议（引擎 A）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/link/v1/info` | 返回 `{id, alias, deviceType, protocol, version}`，子网探测用它识别 Link 设备 |
| POST | `/api/link/v1/message` | 请求体为 LanChat 同款消息 JSON |
| POST | `/api/link/v1/offer` | `{from, files:[{id,name,size}]}`；同意返回 `{session}`，拒绝返回 403 |
| POST | `/api/link/v1/upload?session=&file=` | 请求体为文件原始字节，`Content-Length` 必须与声明大小一致 |

发现报文：UDP `224.0.0.167:53320`（以及 `255.255.255.255:53320`）上的 `{"kind":"announce", ...}`，每 3 秒一次。

## 构建与运行

本仓库里只包含 Dart 代码与 Android 的必要文件。Windows / Android 的原生工程由 Flutter 生成：

```bash
cd link
flutter create . --org com.yanggu --platforms android,windows --project-name link
# 生成后，确认 android/app/src/main/AndroidManifest.xml 与 MainActivity.kt 没被覆盖（若被覆盖，用本仓库版本替换）
flutter pub get
flutter test
flutter run -d windows     # 或 -d <android 设备>
```

Android 注意：

- 需要 `CHANGE_WIFI_MULTICAST_STATE` 权限并持有 `MulticastLock`，否则收不到组播发现（`MainActivity.kt` 已处理）。
- 包名需与 `--org` 一致（默认 `com.yanggu.link`），否则请同步修改 `MainActivity.kt` 的 package。

Windows 注意：首次运行会弹出防火墙提示，请允许专用网络访问。

## 验证状态（诚实说明）

- 语法：所有 `.dart` 文件已用 tree-sitter Dart 语法检查通过（无解析错误）。
- **未编译、未运行**：当前开发环境无法访问 Flutter SDK 与 pub.dev，因此没有做类型检查、单测运行或真机联调。
  首次构建时可能需要修复少量类型或 API 版本问题（例如 `CardThemeData`、`Color.withValues` 需要较新的 Flutter）。
- 尚未做的实测：A 与 LocalSend 无法互通（设计如此）；B 与真实 LanChat 设备的互通；跨 AP 隔离网络的表现；大文件（GB 级）传输稳定性。

## 连接可能性：已做与规划

| 方式 | 状态 | 说明 |
| --- | --- | --- |
| 组播 + 广播自动发现 | 已实现 | 引擎 A、B |
| 子网探测 | 已实现 | 引擎 C，逐 IP 探测 /24 |
| 手动输入 IP / IP:端口 | 已实现 | 设置页与传输页都有入口 |
| 网络诊断 | 已实现 | 设置 → 网络诊断 |
| Wi-Fi 热点直连 | 规划中 | 一台开热点，另一台连入，可绕开 AP 隔离 |
| 二维码配对 | 规划中 | 扫码获取对方地址，适合公共网络 |
| mDNS / Bonjour 发现 | 规划中 | 比裸广播更容易穿过部分路由器 |
| 蓝牙 BLE 近场交换地址 | 规划中 | 只交换地址，数据仍走 Wi-Fi |
| LocalSend v2 协议兼容 | 规划中 | 需要 HTTPS 与证书指纹校验 |

参考的其他项目：LocalSend（组播 + HTTP，失效时子网扫描、手动 IP）、LanChat（无服务器广播 + TCP）、PairDrop / Snapdrop（网页端，以配对码与二维码为主；Snapdrop 依赖信令服务器，据公开报道已被 LimeWire 收购）。

## 已知限制

- 聊天记录与接收记录只保存在内存中，重启后清空。
- 引擎 C 按 /24 网段探测，超过 /24 的大网段不会全部覆盖。
- LanChat 设备只通过 IP 探测时，身份要等它先发来消息才能确定。
- 暂不支持文件夹发送、拖拽发送与断点续传。
