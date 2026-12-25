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
| **D · LocalSend 兼容** | UDP 组播 `224.0.0.167:53317`（LocalSend v2 报文） | LocalSend v2 HTTP 接口 `/api/localsend/v2/*`（prepare-upload / upload / cancel） | 与 LocalSend 手机、电脑互传文件 | Link ↔ LocalSend（仅文件） |

引擎 C 的思路参考了 LocalSend：组播失效时回退到子网扫描，并允许手动输入 IP。
LocalSend 的官网也说明了这两种兜底方式：组播不通时自动做子网 HTTP 扫描，或在发送页手动输入对方 IP。

### 关于 LocalSend 互通

引擎 D 按 LocalSend v2 协议实现（参考 localsend/localsend 仓库 `packages/core`）：

- 组播公告与 `register` 回应；`info` 接口；`prepare-upload` → `upload` → `cancel` 流程；状态码 403 / 409 / 204 等与官方一致。
- 连接对方的 HTTPS 时跳过证书校验（LocalSend 默认自签证书，这里不做指纹校验）。Link 自己只提供 HTTP，并在公告中声明 `protocol: http`。
- 不支持的部分：PIN 码保护的对方（返回 401 提示）、sha256 校验、文字消息（LocalSend 协议没有聊天，所以 LocalSend 设备只出现在文件模式里）。

**尚未与真实 LocalSend 设备实测**，以上是按协议文档实现的。
引擎 A 仍是 Link 自有协议（HTTP + 自定义路径），与 LocalSend 不互通，这是设计如此。

## 功能

- 设备自动发现（A、B 同时工作，设备列表按协议打标签）
- 群聊（广播给所有在线设备）与私聊
- 文字消息：回车发送，发送失败会显示提示
- 文件发送：支持多选；接收方弹窗确认，60 秒未处理自动拒绝
- 发送中可取消（发送方中断上传，并通知对方释放会话）
- 传输进度、速度、成功 / 失败 / 拒绝状态
- **本地聊天记录**：消息与传输元数据保存在应用私有目录的 JSONL 文件中（不含文件内容）；设置中可关闭保存、选择保留时长（7 / 30 / 90 天或永久）、每个会话保留条数（200–2000），并查看占用、一键清空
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
│     ├─ localsend_engine.dart   引擎 D：LocalSend v2 兼容（仅文件）
│     ├─ history.dart            本地历史：JSONL 追加写、保留策略、压缩重写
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

## 下载

### v0.1.1（最新）

- 修复：VPN / 隧道地址被当成其他设备；发送可在“等待对方确认”时取消；发送与接收合并到同一页；等待确认显示倒计时；设备卡片不再重复显示 IP；设置页使用通俗名称。
- Android 安装包（release 构建，调试签名，安装时需允许“未知来源”）：
  - 直链下载：https://drive.google.com/uc?export=download&id=1kZHHjrDx31xwAifxrG-xJbTJORuEX_Pd&confirm=t
  - 网页查看：https://drive.google.com/file/d/1kZHHjrDx31xwAifxrG-xJbTJORuEX_Pd/view
  - SHA-256：`eb2720c7f90c0270a49f06bd4e84a709f234952a5c365a4c06e306f8dcd2d0f9`
  - 大小：51,505,061 字节，包含 arm64-v8a、armeabi-v7a、x86_64 三种 ABI

### v0.1.0（旧版，不建议使用）

- 直链下载：https://drive.google.com/uc?export=download&id=1jQBOsdmcP2o9NqEplHH8dlI5bfEoSR2D&confirm=t
- SHA-256：`77ddab1a89d1d8a42be54968a0b60715c698ef5c8afab76afc9c36f3b72d17fe`

## 构建与运行

### 在 GitHub Actions 上构建 Android（推荐）

工作流：`.github/workflows/link-android-release.yml`（位于仓库根目录）。

- 推送标签 `link-v*`（例如 `link-v0.1.0`）：构建 release APK 并发布到 GitHub Release。
- 手动运行（Actions 页面的 workflow_dispatch）：只构建并上传 APK 为产物，不发布。
- 流程：安装 Java 17 与 Flutter stable → 用 `flutter create` 补齐缺失的 Gradle 文件（用 `cp -n`，不覆盖本仓库的 Manifest 与 MainActivity）→ `flutter analyze` → `flutter test` → `flutter build apk --release`。
- **签名**：目前没有配置正式签名密钥，release APK 使用调试签名。要发布正式版，需要在 `android/app/build.gradle*` 中加入签名配置，并把密钥放进仓库 Secrets。

### 本地构建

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
- 新增 `test/history_test.dart`（历史存储的往返、条数上限、保留策略、清空），与既有测试一起由 CI 运行。
- **编译与单测已通过（GitHub Actions）**：本机没有 Flutter SDK，无法直接编译；但工作流 `Link Android release` 在 GitHub 的 runner 上完成了 `flutter analyze --no-fatal-infos`、`flutter test` 与 `flutter build apk --release`，全部通过（运行记录：run 51813107238）。
  本地开发需要自己安装 Flutter 才能运行。
- **未做真机联调**：没有在两台以上设备上实际收发消息或文件。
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
| LocalSend v2 协议兼容 | 已实现（未实测） | 引擎 D，只做文件；HTTPS 对方跳过证书校验，不做指纹校验 |

参考的其他项目：LocalSend（组播 + HTTP，失效时子网扫描、手动 IP）、LanChat（无服务器广播 + TCP）、PairDrop / Snapdrop（网页端，以配对码与二维码为主；Snapdrop 依赖信令服务器，据公开报道已被 LimeWire 收购）。

## 已知限制

- 历史只记录元数据与文字，不保存文件内容；接收的文件请到保存目录查找。
- 历史在关闭“保存聊天记录”后不再写入新记录，已有记录保留在磁盘上，需手动清空。
- 接收方还不能取消正在进行的接收（只能在确认弹窗中拒绝）。
- 引擎 C 按 /24 网段探测，超过 /24 的大网段不会全部覆盖。
- LanChat 设备只通过 IP 探测时，身份要等它先发来消息才能确定。
- 暂不支持文件夹发送、拖拽发送与断点续传。
