# 颉 —— 临时 Root 启动器（OPPO K10 Pro 5G / PGIM10）

**下载（免登录直链）**
<https://github.com/bin777707/Yanggu/releases/download/xie-v1.0.0/xie-1.0.0.apk>
（24,620,778 字节，arm64，sha256 `f3c0562417f397e8e1d8d83c00db44e3c90a876fdd987b1894f1318059ae0a74`，debug 签名可直接侧载）

第一次用按这个顺序：
1. 卸载官方 Shizuku（`adb shell pm uninstall moe.shizuku.privileged.api` 或在设置里卸载）——分支版签名不同；
2. 装本 APK → 打开「颉」→ 点「安装内置分支版」→ 系统弹窗允许安装未知应用 → 装好 Shizuku-Next；
3. 打开 Shizuku-Next → 无线调试里启动服务（它自带 watchdog/自动恢复，掉线会自己拉回来）→ 回「颉」点「请求授权」；
4. 状态变绿后点 **一键启动**，终端会实时出日志；失败点「导出诊断包到 Download」。

Flutter UI ＋ 内置 Shizuku-Next（分支版）＋ 本机标定的 GhostLock 5.4 载荷，一条链，一键跑。

```
[① 装分支版 Shizuku] → [② 无线调试启动服务并授权] → [③ 一键启动] → 终端实时日志
                                                        └─ 失败 → 导出诊断包到 Download
```

## 「能不能直接把 Shizuku 嵌进来？」——能嵌的已经嵌了，剩一步嵌不了

| 部分 | 能否嵌进「颉」 | 现状 |
| --- | --- | --- |
| Binder 客户端（调 API、执行 shell、权限请求） | ✅ 能，且**早就不需要 Shizuku 的界面** | `dev.rikka.shizuku:api` + 我们自己的 `IShizukuService/IRemoteProcess` 封装，全在本 APK 里 |
| 权限弹窗 | ✅ 由本 App 触发（`Shizuku.requestPermission`） | 已内嵌，Shizuku UI 不出现 |
| 进度 / 终端 / 日志 / 诊断包 | ✅ 全在本 App | 已内嵌 |
| Shizuku 安装包 | ✅ 打包进 assets | 已内嵌，一键装 |
| **Shizuku server 进程** | ❌ **嵌不了** | 它必须是一个 **uid=2000(shell)** 的独立进程，只能由 adb / root 拉起。普通 App 是 uid 10xxx，SELinux 域也不对 —— 这是内核 uid 边界，不是打包问题 |
| **无线调试配对（6 位码 + TLS/SPAKE2）** | ❌ 嵌不了（工程上不划算） | 这一步同样只能由 server 侧做。`dadb` 这类“把 adb 塞进 App”的库只实现经典明文 CNXN，**不支持 Android 11+ 无线调试的 TLS 配对**，自己实现等于重写 Shizuku 的 starter |

所以「颉」现在的做法是：把 Shizuku 压缩成**只在“启动服务”那一下露一次面**的隐藏依赖。

- 点「自动准备」：没装 → 装；装了没跑 → 打开它并**自动轮询 binder 最多 3 分钟**，一就绪就自动请求授权；
- 授权通过后 Shizuku 永远不用再打开，之后每次只需点「一键启动」；
- 有电脑的话还有一条更彻底的路：卡片里「PC 启动命令」给出一条 `adb shell sh …/start.sh`，复制到电脑上一次即可，之后手机端全自动。

真的想完全零第三方 App，只有两条路：① 自己实现无线调试配对（TLS+SPAKE2，且我这边没有真机验证，风险大于收益）；② 先有 root 再谈（那不是这个工具的目标）。

## 为什么是这三个件

| 件 | 选择 | 原因 |
| --- | --- | --- |
| UI | Flutter（自绘，无第三方包） | 只要一台能跑 `flutter build apk` 的机器/CI，改 UI 不用碰原生 |
| 特权 | **Shizuku-Next**（`rushiranpise/Shizuku-Next`，Apache-2.0，内置 v14.0.49-next） | 保留 Shizuku 包名与 API（本 App 代码不用改），而官方版在 ColorOS 上掉线频繁；分支版带 **watchdog 重启 / 开机自启 / 自动恢复**，正好治“容易断” |
| 载荷 | **GhostLock 5.4（CVE-2026-43499）本地标定版** | 5.4 只剩这一条公开可移植链；28 个偏移是从你这台机器的 `boot.img` 内核符号表实测的（见 `../docs/temporary-root/payload/`）。按新要求**只做这一条链**，wacown 暂时不做 |

## 内置的分支版 Shizuku 怎么来的

构建期从 `rushiranpise/Shizuku-Next` 的 release 下 `shizuku-next.apk`（8.4 MB）塞进 `assets/shizuku/`。
App 里点「安装内置分支版」→ 解到 `Android/data/com.yanggu.xie/files/apk/Shizuku-Next.apk` →
调系统安装器（FileProvider + `ACTION_VIEW`），首次需允许本 App「安装未知应用」。
> 分支版签名与官方不同：**先卸载官方 Shizuku**（或先 `adb shell pm uninstall moe.shizuku.privileged.api`），否则装不上。

## 运行链路做了什么（与上游 `root.sh` 对齐）

1. 载荷从 APK assets 解到 `Android/data/com.yanggu.xie/files/payload/preload`（5.5 MB，App 侧先算 sha256）；
2. 通过 Shizuku（shell）拷到 `/data/local/tmp/xie/preload`，`chmod 755`，设备侧重算 sha256 并打印；
3. 有 `ionstack-pgim10.conf` 就一起放过去并 `export IONSTACK_CONFIG=/data/local/tmp/xie/ionstack.conf`
   —— 这正好是“bootid 推算值不对时不用重编、改 conf 就行”的入口；
4. `exec ./preload`，stdout/stderr 实时进终端，同时逐行 flush 到 App 私有目录的 `logs/run-*.log`（内核 panic 也不丢）；
5. 结束后取证：`/data/local/tmp/ghostlock.proof`（ROOTED uid=…）、`/data/local/tmp/su -c id`；
6. 判定并给下一步：
   - `Su daemon ready` → 成功，`su` 用 `/data/local/tmp/su -c id`；
   - `Su install failed` / proof 有 ROOTED → 半成功，走 `127.0.0.1:9999` bind shell；
   - `Slide kaslr leak failed` → 优先怀疑 conf 里 `slide_sysctl_bootid` 推算值；
   - `write did not land` → `kernel_phys_load` / 39 位 `PAGE_OFFSET` / scratch 页；
   - `no ionroot near newest` → ashmem 入口偏移或上次尝试污染了内核状态（重启再试）。

## 诊断包（失败时给我的东西）

点「导出诊断包到 Download」→ `/storage/emulated/0/Download/颉-诊断-<时间>.log`（同时用 Shizuku 兜底落一份），内容：

```
# 机型 / ROM / build / Android 版本 / App 版本 / 分支版 Shizuku 版本
# [环境]  id、uname -a、/proc/version、getenforce、kptr_restrict、perf_event_paranoid、
#         /dev/{uhid,ashmem,configfs} 权限、/data/local/tmp 列表、boot_id、busybox/sha256sum/base64/nc 是否可用
# [载荷]  preload 路径/大小/sha256  ＋ ionstack-pgim10.conf 全文
# [运行日志] 全量（app / out / err / env / verdict 五种来源）
```

这份东西足够判断“是链不成立、偏移不对、还是 Shizuku 掉线”。

## 构建

CI：`.github/workflows/xie-apk.yml`（push `xie/**` 触发）→ artifact `xie-apk-<run_id>`，里面是 `颉-xie-1.0.0.apk` + sha256。

本地（需要 Flutter + Android SDK + JDK17）：

```bash
# 1) 取载荷与分支版（需要 gh 登录）
gh run download 53246869503 -n ghostlock54-pgim10-53246869503 -D /tmp/gl
gh release download v14.0.49-next -R rushiranpise/Shizuku-Next -p shizuku-next.apk -D /tmp/sz
# 2) 按 CI 里 “Scaffold + overlay” 那一步把 xie/ 覆盖到 flutter create 出来的工程上，再
flutter build apk --release
```

本仓库只放**源码覆盖层**（`lib/`、`android/app/src/main/...`、`pubspec.yaml`），脚手架由 CI 现生成，
这样不会被 Flutter 版本升级带崩。

## 已知边界

- **没有真机验证**：我这边没有 PGIM10，APK 只保证“能编译出来”。第一次请在**备份后**试，失败就导出诊断包。
- 载荷本身的风险照旧：写错偏移可能 kernel panic，重启即恢复；不写分区、不解 BL。
- GhostLock 上游的重试逻辑是「重启一次再试一次」，App 里给了「重启」按钮但不自动重启（避免无线调试掉线后找不到设备）。
- 分支版 Shizuku 与官方同包名，二选一；装完分支版后本 App 的 API 调用完全不变。
