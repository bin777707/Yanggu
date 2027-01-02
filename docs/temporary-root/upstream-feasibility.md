# Help Root 上游链在本机（OPPO K10 Pro 5G / PGIM10）的可行性普查

目标机固定参数（全部来自实测，不是查表）：

| 项 | 值 |
| --- | --- |
| 机型 / 代号 | OPPO K10 Pro 5G，`OP529B`，`PGIM10` |
| ROM | `PGIM10_13.1.0.192(CN01)`，Android 13 |
| 内核 | `5.4.233-qgki-22709-g578111018ad8` |
| `uname -v` | `#1 SMP PREEMPT Tue Nov 14 11:36:05 CST 2023` |
| 内核 Image sha256 | `947aefb9…88f81` |
| 符号表 | 189,384 个符号，100% 落在镜像内（`_text = 0xffffff8008080044`，image base `0xffffff8008000000`） |

关键 config（已从本机 Image 解出，见 `kernel-config-5.4.233-*.txt`）：

```
CONFIG_ARM64_VA_BITS=39          ← 直接映射基址 0xffffff8000000000，别照抄 48 位常量
CONFIG_UHID=y                    ← /dev/uhid 存在（但还要看 DAC/SELinux）
CONFIG_HID_WACOM=y               ← Wacom HID 驱动内建（CVE-2026-99491 必要）
CONFIG_INPUT_UINPUT=y
CONFIG_PERF_EVENTS=y             ← perf_event_open 可用（但 perf_event_paranoid / SELinux 另说）
CONFIG_SECURITY_SELINUX=y
CONFIG_KALLSYMS_ALL=y
# CONFIG_DEBUG_INFO_BTF is not set  ← 没有 BTF：任何"上机自动标定"型工具直接废掉
```

## Help Root 的 5 个模式分别对应哪个上游

`80290457/helproot` 只有二进制、没有源码，所以只能按它自己列的模式去找上游项目：

| Help Root 模式 | 上游 | CVE | 支持的内核 |
| --- | --- | --- | --- |
| GhostLock VR | `R0rt1z2/GhostLock`（5.4 分支）、`hmascs/KSuRoot`、`JoinChang/ghostlock-oneplus` 等封装 | CVE-2026-43499 | 5.4 / 5.10 / 6.1 都有实例 |
| GhostKey | `jonrazta89/SamGhostKey`、`qq2070006042-create/yuehong-privilege-assistant` | 同 43499 + 变体 | 5.4（三星）/ 6.x |
| 载荷池 | 各机型自建 payload（含本仓库的 GhostLock54 移植） | 混 | 机型定 |
| UHIDRoot | `aapplle/uhidroot`、`Cast131/uhidroot`、`sothothaefanyl-collab/nx809j-temp-root` | CVE-2026-99491 + CVE-2026-98499 | 见下 |
| Shark-Moto / DirtyFrag VR | `Shark-en`（CVE-2026-98260）、DirtyFrag（S21U 5.4.274） | 98260 需 ≥6.6 | 不适用本机 |

## 逐条判定（本机 = 5.4.233 / QGKI / VA_BITS=39 / 无 BTF）

### 1. `aapplle/uhidroot`（★77，2026-12-16）——**不可用**

- `KernelFamily.VALIDATED = {6.6, 6.12, 6.18}`，`TEMPLATE_FAMILIES` 同样只有这三族，选择逻辑 fail-closed：没有 6.6 兜底，也没有“在未验证内核上强跑”的开关。
- 它的工作方式就是“上机按 BTF/calibration 生成 106 个键的模板”，而本机 **`CONFIG_DEBUG_INFO_BTF` 关着**，连标定入口都进不去。
- 结论：要给 5.4 用，等于重新写一整套 5.4 模板（106 键标定），不是改个配置。

### 2. `Cast131/uhidroot`（★4）——**不可用**

单机型构建：SM-G990U3，`G990U3UESOIZK2`，5.4.289-qgki，需要三星 5.4.289 源码树 + 自己的 `kernel.elf` 才能生成 payload。与 5.4.233 无任何可复用关系。

### 3. `sothothaefanyl-collab/nx809j-temp-root` —— **不可用**

只是一个 3 KB JSON profile（6.12.38），无 payload。

### 4. `R0rt1z2/CVE-2026-99491`（"wacown"，★7，2026-12-28）—— **中等偏低，已产出 v1**

真正覆盖 5.4 的项目，但有三道本机专属门槛：

1. **profile 只有 Fire 平板**（`raspite/tungsten/sunstone/spinel/roselite/turquoise/vitamin`），按 `ro.product.device` + 精确 `uname -r` + `kernel_version` 匹配 → 必须手写一条 `PROFILE(...)`。
   - 本仓库已做：`docs/temporary-root/wacown/pgim10.h`（`device=NULL`，只按 `uname -r`/`uname -v` 匹配）。
2. **`/dev/uhid` 能不能被 shell 打开**。这条链的第一步是 `open("/dev/uhid")`；Fire 平板上 shell 有权限，ColorOS 上大概率是 `0600 root` + SELinux `shell` 域拒绝。**这是决定生死的一条，5 秒可验**（见 `wacown/README.md`）。
3. **KASLR 泄漏依赖 perf / simpleperf**：
   - `perf_event_open` 路径需要 `perf_event_paranoid ≤ 2` 且 SELinux 放行（Fire 上实测是 `perf blocked by selinux`）。
   - 兜底的 simpleperf 路径要 `/system/bin/simpleperf_app_runner` + 可 `run-as` 的包，用户版 ColorOS 上通常不存在。
   - 还有一条 `kallsyms_leak_base` 兜底，但 Android 默认 `kptr_restrict=2`，`/proc/kallsyms` 对 shell 是 0 地址。
   - 另外 profile 里 `perf_ret_wrapper_off` / `perf_ret_setuid_off` 是**两条调用链返回地址的精确偏移**，kallsyms 里查不到，只能反汇编或上机标定（已加 `WACOWN_CALIB=1` 标定构建）。

### 5. GhostLock 5.4 分支（`R0rt1z2/GhostLock@5.4` + 各封装）—— **推荐，payload 已构建**

- CVE-2026-43499 的 5.4 分支在 Fire HD 8（5.4.86）、S21 FE（5.4.289）、**OPPO Reno7 5G（5.4.254，`qunbot/ghostlock54-OPPO-Reno7-5G`）** 上都跑起来了 —— 已经有“OPPO + 5.4 + 非高通参考板”的先例。
- **不依赖 perf/simpleperf 泄漏**：KASLR 由 `slide_random_boot_id_data` / `sysctl_bootid` 这类“纯内存”路径解，正好绕开本机最不确定的那部分。
- 只碰 `0666` 的设备节点（ashmem / misc），不需要 `/dev/uhid` 权限。
- 本仓库已完整标定 28 个内核字段（`RANDOM_MISC_FOPS / ASHMEM_* / INIT_CRED / SELINUX_* / SLIDE_*` 等），并跑通了
  [run 53246869503](https://github.com/bin777707/Yanggu/actions/runs/53246869503)，
  产物 `ghostlock-pgim10-v1.0.0.zip`（21.6 MB，sha256 `0534c70f95…`）。
- 唯一的“推算值”是 `slide_sysctl_bootid`（`random_table+5*64+8`），已在 `ionstack-pgim10.conf` 里留了覆盖口。

## 结论

| 链 | 本机可行性 | 原因 |
| --- | --- | --- |
| **GhostLock 5.4（43499）** | **高 —— 推荐，已交付** | 5.4 有 OPPO 先例；不依赖 perf/uhid；28 个字段全部实测 |
| CVE-2026-99491（wacown） | 中低 —— 已给 v1，需上机验 3 道门 | `/dev/uhid` 权限、perf/simpleperf、2 个返回地址偏移 |
| uhidroot（98499+99491） | 无 | 只支持 6.6/6.12/6.18，且本机无 BTF |
| Cast131/uhidroot | 无 | 单机型（SM-G990U3 5.4.289） |
| CVE-2026-98260（Shark/Shark-Moto） | 无 | 要求 ≥ 6.6 |
| IonStack-S22U / smt878u / nx809j | 无 | 内核版本不符（5.10 / WIP / 6.12.38） |

**先跑 GhostLock（已有 payload，直接可用）；wacown 当作第二条腿**：先做 3 条 5 秒检查，全绿再上，否则不用折腾。
