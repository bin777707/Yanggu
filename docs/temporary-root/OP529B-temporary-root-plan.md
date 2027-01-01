# OPPO K10 Pro 5G（OP529B / PGIM10）临时 Root 适配方案

> 目标内核：`5.4.233-qgki-22709-g578111018ad8`（构建 `g578111018ad8`）
> 目标系统：`PGIM10_13.1.0.192(CN01)` / ColorOS 13.1.0.192（C.22），Android 13
> 工具：Help Root（[项目主页](https://github.com/80290457/helproot)）
> 整理日期：2027-01-01

---

## 1. 结论摘要

1. **你现在就能立即尝试的是「载荷模式」**：一键匹配页显示「1 个配置可用 · 1 个模式可自助生成」，其中唯一可用的 1 个配置就在「载荷模式」（App 内置 1 个候选，官方标注「推荐尝试」）。这是当前成本最低、成功率最高的路径。
2. **第二个可推进的路径是「UHIDRoot 自助导入」**：Help Root 把 OPPO / 一加 / realme 列为 UHIDRoot 优先机型，支持导入 `boot.img` 或 OTA 包自助生成配置。**现在已经没有卡点了**：你给的官方直链已跑通，`boot.img` 已从包里抽出来（见 3.1 节，192 MiB，内核串与设备逐字符一致）。
3. **其余模式目前都不适用，不要再反复点**：
   - GhostLock VR / GhostKey：按内核串逐字符精确匹配，库里没有 `5.4.233-qgki-22709-g578111018ad8`；
   - DirtyFrag VR：上游依赖 6.5+ 引入的 `MSG_SPLICE_PAGES`，5.4 内核天生不在覆盖范围（与截图「APK 内置模块没有覆盖内核 5.4」一致）；
   - Shark-Moto：没有该内核的执行器映射；
   - 99491 执行：该内核不属于 99491 支持家族（99491/UHIDRoot 上游主要面向 SM8750/SM8850 等新平台）。
4. **适配的前置数据已经齐了**：官方包已定位并实测解析，`boot.img`（192 MiB）、内核 `.config`（7111 行）、精确内核串、分区表全部落盘（3.1 节）。要把 GhostLock54 / KernelSU 模块真正跑起来，只剩「按本机 kernel 标定符号与结构体偏移」这一道工序；而 `CFI_CLANG=y` + `SHADOW_CALL_STACK=y` 的配置意味着偏移必须逐项实测，不能照抄别的机型。

---

## 2. 设备指纹（提交工单时逐字符核对）

| 字段 | 值 |
| --- | --- |
| 品牌 / 型号 | `OPPO OPPO K10 Pro 5G`（国行型号 `PGIM10`） |
| 设备代号 (`ro.product.device`) | `OP529B` |
| 平台 | 高通骁龙 888（SM8350 / `lahaina`），arm64 |
| Android | `13` |
| 软件版本号 | `PGIM10_13.1.0.192(CN01)`（ColorOS 13.1.0.192，C.22） |
| 内核版本 (`uname -r`) | `5.4.233-qgki-22709-g578111018ad8` |
| 内核构建 | `g578111018ad8` |
| 安全补丁级别 | `2023-11-05`（取自官方包 `payload_properties.txt`，本机可用 `collect_device_info.sh` 复核） |
| 页大小 | `4096`（`boot.img` 头 header v3、page_size=4096 已确认） |

> Help Root 的精确匹配**只认完整内核串逐字符相等**：`5.4.233-qgki-22709-g578111018ad8` 中的 `qgki-22709-` 与结尾哈希 `g578111018ad8` 一个字符都不能省略。同型号不同系统版本的内核串不同，配置不能混用。
>
> 注：App 用的手写字体里 `g` 与 `q` 形状接近，放大截图后确认第二段是 **`qgki`**（高通 GKI 内核命名），不是 `qqki`。提交前请用 `collect_device_info.sh` 或 `adb shell uname -r` 再核对一次，逐字符粘贴。

可复制的工单正文见同目录 `adaptation-request.json` 中的 `submission_text` 字段。

---

## 3. 找到官方固件包（关键突破点）

截图 1 里选的是「没有 OTA 链接」。实际上这一版的官方全量包有明确文件名与公开下载入口，**改用「有 OTA 链接」提交直链，开发者就能直接解包提取配置，比「开发者会尝试查找」快得多**。

| 项目 | 值 |
| --- | --- |
| 官方全量包（含 boot.img，推荐） | `PGIM10domestic_11_13.1.0.192CN01_2023111412260116.zip`，约 8.33 GB |
| 官方 OTA 包 | `PGIM10_13.1.0.192(CN01)_CN.zip`，约 6.58 GB |
| 下载来源 1（欧加真 ROM 站，含 `ColorOS PGIM10_13.1.0.192(CN01) C.22` 目录） | https://yun.daxiaamu.com/OPPO_Roms/OPPO%20K10%20Pro%20(PGIM10)/ |
| 下载来源 2（夸克网盘分享） | https://pan.quark.cn/s/80c8032faa24 |
| 下载来源 3（OTA 目录列表） | https://qlmflasherpro.com/index.php?a=downloads&b=folder&id=1733&p_start=5 |

- 若能取得直链，复制到 Help Root「申请适配 → 有 OTA 链接」；网盘链接放不进去时，选「没有 OTA 链接」并在工单备注里附上固件文件名与上述来源页。
- 官方内核源码参考：[oppo-source/android_kernel_oppo_sm8350](https://github.com/oppo-source/android_kernel_oppo_sm8350)，分支 `oppo/sm8350_u_14.0_k10_pro_5g` 是 **5.4.233 的 PGIM10 内核**（对应 ColorOS 14.0.0.500(CN01)，不是本机的 13.1.0.192）。可用于参考 5.4.233 的头文件/配置结构，但 `vermagic` 与符号偏移**必须以本机 13.1.0.192 的 boot.img 为准**，不能拿 14.0 的偏移直接跑。

---

### 3.1 官方包已实测解析（2027-01-01，GitHub Actions runner 上完成）

你给的直链已经跑通，**并且已从中抽出 boot.img**，内核串与设备完全一致：

| 项目 | 实测结果 |
| --- | --- |
| 直链 | `https://gauss-opexcostmanual-cn.allawnfs.com/remove-72ab9fb6555102e433cf6b482ff49154/component-ota/23/11/15/ac30448e182c441c851eff59bd7b85a1.zip` |
| 文件大小 | 6,742,233,748 字节（6.28 GiB） |
| 包结构 | 标准 zip（ZIP64），5 个条目；`payload.bin` 以 STORED 存放，位于偏移 2030 |
| payload 头部 | **大端**写法（OPPO 自家变体）：version=2、manifest=258,958 字节、签名 267 字节 |
| 包内元数据 | `security_patch=2023-11-05`、`oplus_rom_version=V13.1.0`、`ota_target_version=PGIM10_11.C.22_1220_202311141226` → **正是 C.22 / 13.1.0.192** |
| boot.img | 201,326,592 字节（192 MiB 分区），SHA-256 `83c466005c8878b21f20735bd1151d0b19eb5c4c59dfdbf120fd38ab0532e013` |
| boot 头 | header v3、page_size 4096、kernel 49,308,160 字节、ramdisk 21,787,265 字节 |
| 内核 banner | `Linux version 5.4.233-qgki-22709-g578111018ad8 (root@dg02-pool06-kvm30) … clang 11.0.2 (based on r383902b1) #1 SMP PREEMPT Tue Nov 14 11:36:05 CST 2023` |
| 内核串校验 | **与设备逐字符一致 ✅**（也顺带证明截图里是 `qgki`） |
| 内核 .config | 已解出（194,777 字节，7111 行）→ 见 `kernel-config-5.4.233-qgki-22709-g578111018ad8.txt` |
| 关键 CONFIG | `CONFIG_CFI_CLANG=y`、`CONFIG_SHADOW_CALL_STACK=y`、`CONFIG_STACKPROTECTOR=y`、`CONFIG_MODVERSIONS=y`、`CONFIG_RANDOMIZE_BASE=y`、`CONFIG_KALLSYMS=y`、`CONFIG_ARM64_4K_PAGES=y` |
| 流量代价 | 只下了 **37 MB / 47 次 Range 请求**，没整包下载 |

**boot.img 去哪拿**：Actions 产物（保留 14 天）
<https://github.com/bin777707/Yanggu/actions/runs/53192167629> → Artifacts → `oppo-ota-53192167629.zip`（内含 `boot.img`、`profile.json`、`kernel.config`、日志）。

这个结果对三条路线的影响：

1. **「申请适配」直接升级为「有 OTA 链接」**：把上面那条直链原样贴进去即可，开发者不用再自己找包，工单权重也更高。
2. **UHIDRoot 可以自助导入**：要么直接把这条 zip 直链/文件喂给 UHIDRoot（6.7 GB，手机上得留够空间），要么用产物里的 `boot.img`（192 MiB，更省事）。
3. **自行移植所需的前置数据基本齐了**：内核镜像 + 完整 .config + 精确内核串；剩下要标定的是符号/结构体偏移（需要 `vmlinux` 或 `vmlinux-to-elf` 处理过的内核）。

> 注意：`CONFIG_CFI_CLANG=y` + `CONFIG_SHADOW_CALL_STACK=y` 会让「任意写」类利用的标定更挑剔，做 GhostLock54 移植时必须以本机 kernel 为准逐项验证，不要照抄别的机型偏移。

## 4. 手机上现在该怎么操作（按顺序）

### 第 0 步：准备
- 提前备份重要数据；关闭系统自动更新（一更新内核串就变，已匹配的配置立刻失效）。
- 确认 **Help Root 主程序 + KernelSU / SukiSU 管理器两个包都已安装**，并给 Help Root「读取应用列表」权限；管理器先打开一次，不要点里面的「越狱 / 安装 / 刷入」。
- 记录完整指纹（可直接运行 `collect_device_info.sh`）。

### 第 1 步：跑「载荷模式」
1. 一键匹配页 →「载荷模式（推荐尝试）→ 点击进入」。
2. 运行那 1 个内置候选。竞态类利用一次不成功很正常，**同一配置连续重试 3~5 次**；执行过程中不要碰屏幕、不要切后台；第一次失败先重启再继续。
3. 判据：打开 KernelSU / SukiSU 管理器显示「工作中」，且 `su -c id` 输出 `uid=0(root)`。若仍显示「尚未安装」，说明还没跑通，不是管理器装坏。
4. 若多次重启仍失败，**清一次 Help Root 应用数据**再重新匹配（旧的失败记录会让 App 跳过某些配置）。

### 第 2 步：跑不通就走「UHIDRoot 自助导入」
1. 下载第 3 节的 `PGIM10domestic_11_13.1.0.192CN01_2023111412260116.zip`（或对应 OTA）。
2. 用随附工具从包里提取 `boot.img`：
   ```bash
   python3 extract_boot_profile.py --input <下载的全量包.zip或payload.bin或boot.img> \
       --partition boot --boot-out boot.img --out profile.json
   ```
   脚本会校验内核串是否为 `5.4.233-qgki-22709-g578111018ad8`、解出 IKCONFIG、输出 SHA-256 与后续标定清单。
3. Help Root →「一键匹配 → UHIDRoot → 进入模式导入 boot/OTA」，选择刚提取的 `boot.img` 做自助校准（无线调试配对时保持同一 Wi-Fi、关闭代理；连不上先重启再配对）。
4. 成功同样以 KernelSU / SukiSU 管理器「工作中」为准。

### 第 3 步：同时提交适配工单
- 路径：Help Root →「申请适配」→ 优先「有 OTA 链接」粘贴官方包直链；没有直链就选「没有 OTA 链接」。
- 只提交 `adaptation-request.json` 中 `device` 列出的字段与 OTA 链接；**不要填 IMEI / 序列号**。
- 提交后可在「我的提交」查看进度；配置发布后 App 冷启动会收到公告。

---

## 5. 若要自行完成「从零适配」：技术路线与所需数据

本机内核是 2023 年 11 月的 **5.4.233**，早于 2026 年 futex PI 任意写漏洞（`CVE-2026-43499`，GhostLock）的修复。OPPO 5.4 内核已有多个公开的 GhostLock54 移植先例，其中包括同为骁龙 888（SM8350）的机型：

| 参考项目 | 目标 | 与本机的关系 |
| --- | --- | --- |
| [qunbot/ghostlock54-OPPO-Reno7-5G](https://github.com/qunbot/ghostlock54-OPPO-Reno7-5G) | OPPO 5.4 上游移植（v17.3） | 5.4 系列基线 |
| [EliasGabr/ghostlock54-OPPO-Find-X3-Pro-CPH2173](https://github.com/EliasGabr/ghostlock54-OPPO-Find-X3-Pro-CPH2173) | SM8350 / `5.4.254-qgki-g6a44713e0429` | **同 SoC（骁龙 888）+ 同 OPPO 5.4 内核** |
| [CNHanhan/ghostlock54-OPPO-K11-5G](https://github.com/CNHanhan/ghostlock54-OPPO-K11-5G) | `5.4.254-qgki`，含 `mksymvers_k11.py` | OPPO 5.4 `Module.symvers` 与 vermagic 处理方法 |

典型链路：`CVE-2026-43499` futex PI 越界写 → 内核任意写 → 替换 `cred/init_cred` + SELinux permissive → `finit_module` 后期加载与本机 vermagic 一致的 `kernelsu.ko` → KernelSU 管理器接管；**重启后自动失效，不刷写任何分区**。

从精确 `boot.img` / `vmlinux` 必须标定的数据（`extract_boot_profile.py` 的输出清单）：

- `linux_banner` / `uname -r` 与 IKCONFIG `.config`（核对 `CONFIG_*` 差异）；
- 符号相对偏移：`init_task`、`init_cred`、`selinux_state`、`__log_buf`、`task_state`、`futex_wait_requeue_pi`、`sel_read_enforce`、`kallsyms_lookup_name`；
- 结构体偏移：`task->cred`、`task->real_cred`、`cred->uid`、`task->seccomp`；
- futex 栈几何：leak waiter SP、syscall 到 waiter 的 SP 差、stamp 寄存/栈偏移；
- 模块加载所需：`vermagic`、导出符号表 CRC（`Module.symvers`）、IKHEADERS、CFI/重定位类型。

> 偏移或 vermagic 用错会导致内核 panic / 重启，因此**在拿到本机 13.1.0.192 的 boot.img 并逐项校验前，不应直接刷用任何其它版本的二进制**。这一步建议在获取官方包后继续，或把提取出的 `profile.json` 与 `boot.img` 一并交给 Help Root 开发者制作配置。

---

## 6. 常见问题

| 现象 | 原因 / 处理 |
| --- | --- |
| 「载荷模式」跑了 5 次仍是「尚未安装」 | 竞态未命中。重启 → 清 Help Root 应用数据 → 重新匹配；确认没有开启系统「应用防护/内存隔离」类开关，执行时不要切后台 |
| 管理器显示「工作中」但 App 说失败 | 实际已成功。用 `su -c id` 验证，正常返回 `uid=0(root)` 即可进入下一步装模块 |
| UHIDRoot 导入 `boot.img` 报「内核不一致」 | 包下错了。本机是 13.1.0.192(CN01)（C.22），不要用 `.193`、`14.0.0.2302`、`14.0.0.300`；用 `extract_boot_profile.py` 看 `kernel_release` 是否等于 `5.4.233-qgki-22709-g578111018ad8` |
| `extract_boot_profile.py` 报「属于增量 OTA」 | 拿到的是增量包（数据操作是 SOURCE_COPY/BSDIFF/PUFFDIFF）。改用全量包 `PGIM10domestic_11_13.1.0.192CN01_2023111412260116.zip` |
| 脚本报「无法识别的输入格式」 | 输入可能是 OPPO `ozip` 加密包或分卷压缩包。先解压/合并成 zip 或 `payload.bin` 再喂给脚本 |
| 无线调试配对失败 | 电脑与手机同一 Wi-Fi、关闭 VPN/代理，手机端重新打开「无线调试」再配对；UHIDRoot 需要较新的系统 WebView |
| 系统自动更新后配置失效 | 内核串变化即失配。先在开发者选项里关闭自动更新，等 Help Root 更新配置后再升级系统 |

## 7. 安全与隐私

- 临时 Root 只在本次开机有效，完整重启即恢复原系统；但 Root 能修改持久分区，操作前做好备份，仅用于自己拥有或已授权的设备。
- 管理器里多出来的「越狱」入口先不要点；跑通后逐个安装模块、软重启验证（软重启保留 root，完整重启清除）。
- 过程中如明显发烫或卡死，立即重启，不要硬扛。
- 提交适配只需品牌、型号、设备代号、系统版本、内核版本、内核构建和 OTA 链接，**不含 IMEI、序列号**。

---

## 8. 本目录文件

| 文件 | 用途 |
| --- | --- |
| `adaptation-request.json` | 可直接复制的工单字段、官方固件索引、模式诊断与推荐顺序 |
| `collect_device_info.sh` | 在手机 Termux 或电脑 ADB 上读取完整指纹（不含 IMEI/序列号） |
| `extract_boot_profile.py` | 零依赖解析本地 OTA `payload.bin` / `boot.img`，校验内核串、解 IKCONFIG、生成标定清单 |
| `remote_ota_fetch.py` | 从**远端直链**流式抽取：只下几十 MB 就能拼出 boot.img（支持 OPPO 大端 payload 头部） |
| `ota-job.json` | CI 任务参数（改 url 并 push 即触发重新抽取） |
| `ota-report.json` | 最近一次抽取的完整结果（内核串、分区表、SHA-256、日志尾巴） |
| `kernel-config-5.4.233-qgki-22709-g578111018ad8.txt` | 从官方 boot.img 解出的内核 .config（7111 行） |
| `payload-header.txt` / `probe-report.md` | 直链探针与 payload 头部的字节级分析记录 |
| `.github/workflows/oppo-ota-extract.yml` | 自动抽取 boot.img 的 Actions 任务（push 触发 + 手动触发） |
| `.github/workflows/oppo-ota-probe.yml` / `oppo-ota-inspect.yml` | 直链可达性 / 头部结构探针 |
