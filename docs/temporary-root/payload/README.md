# PGIM10 / OP529B（5.4.233）临时 Root 载荷

本目录是**自己构建载荷**的全套流水线：从官方 OTA 的 `boot.img` 里还原内核符号表，
生成 GhostLock 5.4 端口需要的 `target.h` 与 registry 条目，并在 CI 里编译出可执行文件。

---

## 0. 先说三件必须知道的事

### 0.1 Help Root 没有源码，"改它的源码"这条路不存在

`80290457/helproot` 仓库里**只有 5 个文件**（2027-01-01 核对）：

```
README.md  README.en.md  screenshot-iqoo13.jpg  screenshot-iqoo15ultra.jpg  screenshot-meizu21.jpg
```

没有 Java/Kotlin/C 源码、没有 Gradle 工程、没有 LICENSE，`language: null`。所以
「编译一个支持全模式自行导入内容的 Help Root」在技术上无法完成——不是没做，是原料不存在。
能自行导入的现成替代品（都有源码）：`Sesame`、`LSPrivilege`、`GhostKey`、`JoinChang/ghostlock-oneplus`、
`R0rt1z2/GhostLock`。本目录选的路线是：**直接用有源码的 GhostLock 5.4 端口做一份属于这台机器的载荷**。

### 0.2 你在 App 里看到的失败，很可能是"这个链在本机天然不成立"

| 链 | 上游受影响范围 | 本机 5.4.233 | 结论 |
| --- | --- | --- | --- |
| GhostLock（CVE-2026-43499，futex PI） | 5.7 ~ 7.1；修复在 5.10.261 / 5.15.212 / 6.1.175 / 6.6.140 / 6.12.86 | 5.4 **早于**该代码 | App 内置的 `libksu_oppo_ghostlockforpkji10_any_labc.so` 走的就是这条，`执行没有成功（TimeOut）… uid=0 复核未通过` 与"根本没命中"一致 |
| GhostKey（CVE-2026-98260，POSIX CPU timer UAF） | CVE 记录明确 `affected at 5.7`、`unaffected from 0 before 5.7` | 5.4 **不受影响** | 内置 profile 只覆盖 5.15/6.1/6.6/6.12/6.18，也印证这点 |
| DirtyFrag VR（CVE-2026-43284） | 依赖 6.5+ 的 `MSG_SPLICE_PAGES` | 无 | App 里写"没有覆盖内核 5.4"，正确 |
| Shark-Moto（CVE-2026-98260 另一实现） | 同 98260 | 无 | 执行器映射表里没有这颗内核 |
| **GhostLock 5.4 端口** | `R0rt1z2/GhostLock` 的 `5.4` 分支（Amazon Fire HD 8 12th gen，源自 sshell 的 5.4 移植） | **可用** | 5.4 上换了一套栈覆盖路径，这正是本目录做的事 |

也就是说：**"云端没有能用的"不是配置没更新，而是 5.4 这颗内核在主流链里只剩 5.4 专用移植这一条路。**

### 0.3 这台机器的两个"好"消息

- `CONFIG_ASHMEM=y`（C 版 ashmem，静态 miscdevice）→ GhostLock 的 **UMH Root 路径**（ashmem miscdevice → fops 重定向 → configfs → pipe 物理读写 → `system_unbound_wq` 注入）可用；
- `CONFIG_KALLSYMS_ALL=y` → 内核镜像里带完整符号表，**不需要 vmlinux、不需要另刷 root 机**就能标定全部偏移。

坏消息：`CONFIG_CFI_CLANG=y` + `CONFIG_SHADOW_CALL_STACK=y` + `CONFIG_MODVERSIONS=y`，
函数指针劫持要过 CFI 检查，模块晚加载要求 vermagic/CRC 完全一致——所以必须**逐项实测**，不能照抄别的机型。

---

## 1. 流水线怎么跑

```
远程 OTA（6.28 GiB）
   └─ remote_ota_fetch.py  （只下 ~37 MB，Range 取出 boot 分区）
        └─ boot.img（192 MiB）
             ├─ parse_boot_image()      → 内核 Image（49,308,160 字节）
             │     └─ vmlinux-to-elf    → 带符号的 ELF（KALLSYMS_ALL）
             │           └─ elf_symbols.py → nm 风格符号表
             │                 └─ collect_symbols.py
             │                       ├─ out/target.h            （GhostLock 5.4 的 target）
             │                       ├─ out/registry-entry.c    （按 banner/指纹匹配的偏移表条目）
             │                       └─ out/symbols.json        （标定结果 + 缺失项清单）
             └─ vendor_build_ghostlock54.sh
                   └─ git clone R0rt1z2/GhostLock@5.4 → 装 target → 补 registry → NDK 编译
```

工作流：`.github/workflows/oppo-payload-build.yml`（push 触发或手动 Run workflow）。

### 需要的 30 个符号（缺一个就少一条功能）

| 用途 | 符号 |
| --- | --- |
| ashmem 入口（UMH 路径的核心） | `ashmem_misc`、`ashmem_fops`、`ashmem_ioctl`、`compat_ashmem_ioctl`、`ashmem_mmap`、`ashmem_open`、`ashmem_release`、`ashmem_show_fdinfo`、`ashmem_read_iter` |
| fops 替换链 | `random_fops`、`configfs_read_file`、`configfs_write_bin_file`、`copy_splice_read`、`noop_llseek` |
| 提权目标 | `init_task`、`init_cred`、`init_uts_ns`、`empty_zero_page`、`root_task_group` |
| SELinux / 堆 | `selinux_enforcing`、`selinux_blob_sizes`、`security_hook_heads`、`kmalloc_caches`、`anon_pipe_buf_ops` |
| KASLR slide 参照 | `random_boot_id_data`、`sysctl_bootid`、`loggers`、`nfulnl_logger` |
| 震荡/scratch | `panic_scratch`、`dump_skip_zeroes` |

拿不到的会写 0 并在 `symbols.json` 的 `missing` 里点名——**用错偏移比失败更难查**（不崩溃、也没效果）。

---

## 2. 拿到产物之后怎么用

```bash
# 1) 下载 artifact（ghostlock54-pgim10-<run_id>.zip）并解压，adb push 到手机
adb push ghostlock54 /data/local/tmp/
adb push kernelsu.ko /data/local/tmp/           # 与原项目一致：KernelSU LKM（vermagic 必须匹配）
adb shell chmod 755 /data/local/tmp/ghostlock54

# 2) 先只跑探针，确认偏移与 slide 能对上（不要一上来就提权）
adb shell /data/local/tmp/ghostlock54 --leak-only

# 3) 再真正提权（-f 指定模块，-s 起 root shell）
adb shell /data/local/tmp/ghostlock54 -f /data/local/tmp/kernelsu.ko -s
```

判据：`su -c id` 返回 `uid=0(root)`；KernelSU 管理器显示"工作中"。
**失败时把 `--leak-only` 与 `-f` 两次的日志整段保留**，那里面会写明卡在哪个阶段（leak / slide / write / umh / module load）。

---

## 3. 仍然必须人工标定的三件事（脚本没法替你猜）

1. **`kernel_phys_load`**：内核物理加载地址，由 bootloader 决定，`boot.img` 里没有。
   需要在同型号已 root 的机器上看 `/proc/iomem` 的 "Kernel code" 起始（减去 `_stext-_text`，通常 0x10000）。
   填错的现象是"写入成功但毫无效果"。当前 `target.h` 里沿用了 5.4 参考目标的 `0x40080000`，**必须复核**。
2. **`VMEMMAP_START` / `PAGE_OFFSET`**：本机是 39 位 VA（`CONFIG_ARM64_VA_BITS=39`），
   与 48 位设备不同；`target.h` 里给了 39 位的常用值，若 stage 报 `vmemmap` 相关失败优先查这里。
3. **`kernelsu.ko` 的 vermagic / 导出符号 CRC**：`CONFIG_MODLVERSIONS=y` + CFI 要求模块与内核完全对齐；
   模块要用本机 `.config`（`docs/temporary-root/kernel-config-*.txt`）编，并核对 `vermagic=` 行。

---

## 4. 风险与边界

- 这是**利用内核漏洞提权**的代码，只在你自己持有、且已备份数据的设备上测试；写错偏移可能直接 kernel panic 重启（临时 Root 的好处是重启即恢复）。
- 不写任何分区、不解 BL 锁；完整重启后失效。
- 首次跑建议先软重启验证一次，确认"能起来、能还原"之后再深入。
