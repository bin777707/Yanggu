#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把内核镜像里的符号表，变成 GhostLock 5.4 端口需要的 offsets。

输入：`nm` 风格文本（name<TAB>addr）或 elf_symbols.py 的输出。
输出：
  * `target.h`：GhostLock 5.4 的 src/targets/<项目>/target.h（由同款 5.4 目标改写）
  * `registry-entry.c`：插进 src/registry.c 的 g_targets[] 条目
  * `symbols.json`：完整标定结果（含缺失项清单）

设计原则：拿不到的符号就写 0 并在报告里点名，绝不瞎猜——用错偏移的后果是
「没有崩溃、也没有效果」，比直接失败更难查。
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from typing import Dict, List, Optional, Tuple

# ksym 字段 -> 候选符号名（按优先级）
SYMBOL_MAP: List[Tuple[str, List[str]]] = [
    ("random_misc_fops_off", ["random_fops", "random_misc_fops", "random_misc"]),
    ("ashmem_misc_fops_off", ["ashmem_misc", "ashmem_misc_fops"]),
    ("ashmem_fops_off", ["ashmem_fops"]),
    ("ashmem_ioctl_off", ["ashmem_ioctl"]),
    ("ashmem_compat_ioctl_off", ["compat_ashmem_ioctl", "ashmem_compat_ioctl"]),
    ("ashmem_mmap_off", ["ashmem_mmap"]),
    ("ashmem_open_off", ["ashmem_open"]),
    ("ashmem_release_off", ["ashmem_release"]),
    ("ashmem_show_fdinfo_off", ["ashmem_show_fdinfo"]),
    ("ashmem_read_iter_off", ["ashmem_read_iter"]),
    ("configfs_read_file_off", ["configfs_read_file"]),
    ("configfs_write_bin_file_off", ["configfs_write_bin_file"]),
    ("copy_splice_read_off", ["copy_splice_read", "generic_file_splice_read"]),
    ("noop_llseek_off", ["noop_llseek"]),
    ("init_task_off", ["init_task"]),
    ("init_uts_ns_off", ["init_uts_ns"]),
    ("empty_zero_page_off", ["empty_zero_page"]),
    ("root_task_group_off", ["root_task_group"]),
    ("selinux_blob_sizes_off", ["selinux_blob_sizes"]),
    ("selinux_enforcing_off", ["selinux_enforcing"]),
    ("security_hook_heads_off", ["security_hook_heads"]),
    ("kmalloc_caches_off", ["kmalloc_caches"]),
    ("anon_pipe_buf_ops_off", ["anon_pipe_buf_ops"]),
    # 注意：这两个字段在 5.4 上必须分开推导（见 derive_boot_id_tables）：
    #   random_boot_id_data = /proc/sys/kernel/random/boot_id 的 16 字节缓冲区
    #   sysctl_bootid       = random_table[] 里 boot_id 条目的 .data 指针所在地址
    ("slide_random_boot_id_data_off", ["random_boot_id_data"]),
    ("slide_sysctl_bootid_off", ["sysctl_bootid_entry"]),
    ("slide_loggers_0_1_off", ["loggers", "loggers_0_1"]),
    ("slide_nfulnl_logger_off", ["nfulnl_logger"]),
    ("init_cred_off", ["init_cred"]),
    ("panic_scratch_off", ["panic_scratch", "crash_scratch_area", "panic_blink"]),
    ("dump_skip_zeroes_off", ["dump_skip_zeroes", "skip_zeroes"]),
]

# target.h 里同名的宏（大小写不同）
MACRO_BY_FIELD = {
    "random_misc_fops_off": "RANDOM_MISC_FOPS_OFF",
    "ashmem_misc_fops_off": "ASHMEM_MISC_FOPS_OFF",
    "ashmem_fops_off": "ASHMEM_FOPS_OFF",
    "ashmem_ioctl_off": "ASHMEM_IOCTL_OFF",
    "ashmem_compat_ioctl_off": "ASHMEM_COMPAT_IOCTL_OFF",
    "ashmem_mmap_off": "ASHMEM_MMAP_OFF",
    "ashmem_open_off": "ASHMEM_OPEN_OFF",
    "ashmem_release_off": "ASHMEM_RELEASE_OFF",
    "ashmem_show_fdinfo_off": "ASHMEM_SHOW_FDINFO_OFF",
    "ashmem_read_iter_off": "ASHMEM_READ_ITER_OFF",
    "configfs_read_file_off": "CONFIGFS_READ_FILE_OFF",
    "configfs_write_bin_file_off": "CONFIGFS_WRITE_BIN_FILE_OFF",
    "copy_splice_read_off": "COPY_SPLICE_READ_OFF",
    "noop_llseek_off": "NOOP_LLSEEK_OFF",
    "init_task_off": "INIT_TASK_OFF",
    "init_uts_ns_off": "INIT_UTS_NS_OFF",
    "empty_zero_page_off": "EMPTY_ZERO_PAGE_OFF",
    "root_task_group_off": "ROOT_TASK_GROUP_OFF",
    "selinux_blob_sizes_off": "SELINUX_BLOB_SIZES_OFF",
    "selinux_enforcing_off": "SELINUX_ENFORCING_OFF",
    "security_hook_heads_off": "SECURITY_HOOK_HEADS_OFF",
    "kmalloc_caches_off": "KMALLOC_CACHES_OFF",
    "anon_pipe_buf_ops_off": "ANON_PIPE_BUF_OPS_OFF",
    "slide_random_boot_id_data_off": "SLIDE_RANDOM_BOOT_ID_DATA_OFF",
    "slide_sysctl_bootid_off": "SLIDE_SYSCTL_BOOTID_OFF",
    "slide_loggers_0_1_off": "SLIDE_LOGGERS_0_1_OFF",
    "slide_nfulnl_logger_off": "SLIDE_NFULNL_LOGGER_OFF",
    "init_cred_off": "INIT_CRED_OFF",
    "panic_scratch_off": "PANIC_SCRATCH_OFF",
    "dump_skip_zeroes_off": "DUMP_SKIP_ZEROES_OFF",
}


def load_symbols(path: str, with_type: bool = False):
    """读 name<TAB>addr[<TAB>type]；返回 name -> addr（with_type 时 name -> (addr, type)）。"""
    raw: Dict[str, object] = {}
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            typ = ""
            if "\t" in line:
                cols = line.split("\t")
                name, addr = cols[0], cols[1]
                if len(cols) > 2:
                    typ = cols[2].strip()
            else:
                parts = line.split()
                if len(parts) < 2:
                    continue
                name, addr = parts[0], parts[-1]
            try:
                value = int(addr, 16)
            except ValueError:
                continue
            raw[name] = (value, typ) if with_type else value
    return raw


IMAGE_SPAN = 0x8000000  # 128 MiB：内核镜像（含 .data/.bss）通常落在这个范围内


def _count_in_span(values: List[int], base: int) -> int:
    return sum(1 for v in values if base <= v < base + IMAGE_SPAN)


def find_text_base(syms: Dict[str, int]) -> Tuple[int, str, Dict[str, object]]:
    """挑一个能解释最多符号的基址。

    vmlinux-to-elf 对某些镜像会给出明显不可能的 `_text`（例如 0x27c4...），
    所以这里不盲信 `_text`，而是用「落在 [base, base+128MiB) 的符号数量」来打分。
    """
    values = [v for v in syms.values() if v]
    if not values:
        raise SystemExit("符号表是空的")
    candidates: List[Tuple[str, int]] = []
    for cand in ("_text", "_stext", "stext", "_head"):
        if cand in syms and syms[cand]:
            candidates.append((cand, syms[cand]))
    mn = min(values)
    candidates.append(("min", mn))
    for name in ("startup_64", "__primary_switched", "_stext"):
        if name in syms and syms[name]:
            candidates.append((name, syms[name]))

    scored = []
    for name, base in candidates:
        score = _count_in_span(values, base)
        scored.append((score, -base, name, base))
    scored.sort(reverse=True)
    score, _neg, name, base = scored[0]
    diag = {
        "candidate_bases": {n: "0x%x" % b for _s, _nb, n, b in scored},
        "in_span_symbols": score,
        "total_symbols": len(values),
        "raw_text": "0x%x" % syms.get("_text", 0),
        "min_value": "0x%x" % mn,
        "max_value": "0x%x" % max(values),
    }
    if score < max(3, len(values) // 100):
        raise SystemExit("找不到合理的基址（候选：%s）" % diag["candidate_bases"])
    return base, name, diag


CTL_TABLE_SIZE = 64          # 5.4 include/linux/sysctl.h: struct ctl_table
CTL_TABLE_DATA_OFF = 8       # .data 紧跟 .procname
BOOT_ID_ENTRY_INDEX = 5      # drivers/char/random.c: random_table[] 里 boot_id 的下标


def _u64(data: bytes, off: int) -> int:
    import struct as _st

    return _st.unpack_from("<Q", data, off)[0]


def file_va_delta(syms: Dict[str, int], data: bytes):
    """算出「镜像文件偏移 -> 内核虚拟地址」的平移量，用 linux_banner 字符串当锚点。

    有了它才能把镜像里找到的字节换算成虚拟地址，并用「.bss 在文件里必须是全 0」
    这类事实做交叉校验。
    """
    q = data.find(b"Linux version ")
    banner = syms.get("linux_banner")
    if q < 0 or banner is None:
        return None
    delta = banner - q
    if not (0 <= banner - delta == q):  # 恒真，仅防溢出写法
        return None
    return delta


def file_va_deltas(syms: Dict[str, int], data: bytes, limit: int = 6):
    """linux_banner 在镜像里可能出现多次，把可能的平移量都列出来。"""
    banner = syms.get("linux_banner")
    if banner is None:
        return []
    out = []
    pos = data.find(b"Linux version ")
    while pos != -1 and len(out) < limit:
        out.append(banner - pos)
        pos = data.find(b"Linux version ", pos + 1)
    return out


def derive_boot_id(syms: Dict[str, int], data: bytes, text_base: int):
    """推导 boot_id 相关的两个地址。

    5.4 里 /proc/sys/kernel/random/boot_id 的读取路径是
        random_table[5].data -> sysctl_bootid[16]
    GhostLock 的任意读原语正是靠改这个 .data 指针实现的，所以两个地址都要准：
      * slide_random_boot_id_data_off = sysctl_bootid 缓冲区本身的地址
      * slide_sysctl_bootid_off       = random_table[5] 里 .data 字段的地址
    第二个不能靠符号名直接拿到（符号名指向的是 ctl_table 数组开头），
    这里直接在镜像里找「值等于 sysctl_bootid 地址、maxlen==16、mode==0444」的那 8 个字节。
    """
    import struct as _st

    out: Dict[str, Tuple[int, str]] = {}
    buf_name = next((n for n in ("sysctl_bootid", "random_boot_id_data", "bootid")
                     if n in syms), None)
    if buf_name is None:
        return out
    buf_va = syms[buf_name]
    if not (0 <= buf_va - text_base < IMAGE_SPAN):
        return out
    out["slide_random_boot_id_data_off"] = (buf_va - text_base, buf_name)

    # 镜像里的指针有两种存法：链接期绝对地址（H1），或「相对镜像基址」的偏移（H2，
    # arm64 CONFIG_RELOCATABLE 的 -fpie 内核在文件里就是这种，运行时才加上基址）。
    q = data.find(b"boot_id\x00")
    deltas = file_va_deltas(syms, data)
    debug = {"boot_id_hits": 0, "delta_tried": [hex(d) for d in deltas]}

    for delta in deltas:
        for base_bias in (0, text_base):
            needle = _st.pack("<Q", buf_va - base_bias)
            pos = data.find(needle)
            while pos != -1:
                if pos >= 8 and pos + 20 <= len(data):
                    maxlen = _st.unpack_from("<i", data, pos + 8)[0]
                    mode = _st.unpack_from("<H", data, pos + 12)[0]
                    ok = maxlen == 16 and (mode & 0o777) == 0o444
                    if ok and q >= 0:
                        # .procname 必须正好指向镜像里那个 "boot_id" 字符串
                        ok = _u64(data, pos - 8) == (q + delta - base_bias)
                    if ok:
                        debug["boot_id_hits"] += 1
                        off = (pos + delta) - text_base
                        if 0 <= off < IMAGE_SPAN:
                            out["slide_sysctl_bootid_off"] = (
                                off, "image:random_table[boot_id].data")
                            out["_debug"] = debug
                            return out
                pos = data.find(needle, pos + 1)

    debug["fallback"] = True
    out["_debug"] = debug
    if "slide_sysctl_bootid_off" not in out:
        rt = syms.get("random_table")
        if rt is not None:
            off = rt + BOOT_ID_ENTRY_INDEX * CTL_TABLE_SIZE + CTL_TABLE_DATA_OFF - text_base
            if 0 <= off < IMAGE_SPAN:
                out["slide_sysctl_bootid_off"] = (off, "random_table+5*64+8(推算)")
    return out


def derive_selinux(syms: Dict[str, int], text_base: int):
    """5.4 的 SELinux 开关是 selinux_state.enforcing（bool，DEVELOP=y 时偏移 1）。"""
    if "selinux_enforcing" in syms:
        return syms["selinux_enforcing"] - text_base, "selinux_enforcing"
    st = syms.get("selinux_state")
    if st is not None:
        return st + 1 - text_base, "selinux_state+1(.enforcing)"
    return None


SCRATCH_BLOCKLIST = {
    "empty_zero_page", "selinux_state", "init_task", "init_mm", "init_cred",
    "init_uts_ns", "root_task_group", "security_hook_heads", "kmalloc_caches",
    "swapper_pg_dir", "init_thread_union", "init_stack", "__bss_start",
    "memstart_addr", "kimage_vaddr", "kimage_voffset", "vabits_actual",
}


def pick_scratch(syms: Dict[str, int], types: Dict[str, str], text_base: int,
                 data: bytes = b"", delta=None, want: int = 2,
                 reserved: Optional[set] = None):
    """给 GhostLock 的 stamp 挑一块「页起点 + ≥4KiB 没人用」的 .bss 空间。

    raspite 目标用的是 fs/proc/vmcore.c 的 dump_skip_zeroes（它后面整页都是零）；
    本机 CONFIG_PROC_VMCORE=n，没有这个符号。这里按下面的规则自己挑：
      * 只用类型为 b/B（.bss，可写、加载时为 0）的符号；
      * 符号本身必须落在页边界上（说明这个对象从页首开始，页内前 4KiB 都是它的）；
      * 下一个 .bss 符号至少在 1 页之后（说明后面确实有 ≥4KiB 空间）；
      * 名字里带 reserve / unused / pad / scratch / zero / bss 的优先。
    注意：.bss 不会写进内核 Image 文件，所以这里没法像 .data 那样用文件内容复核，
    选出来的地址会同时写进 target.h 和运行时可改的 ionstack conf，方便你在机器上换。
    """
    bss = [(addr, name) for name, addr in syms.items() if types.get(name, "").lower() == "b"]
    bss.sort()
    good_names = ("reserve", "unused", "pad", "scratch", "bss", "spare", "slack")
    blocked = set(SCRATCH_BLOCKLIST) | set(reserved or ())
    cands = []
    for i, (addr, name) in enumerate(bss[:-1]):
        if addr & 0xFFF:
            continue
        nxt = bss[i + 1][0]
        gap = nxt - addr
        if gap < 0x1000 or gap > 0x20000:
            continue
        off = addr - text_base
        if not (0 <= off < IMAGE_SPAN - 0x2000):
            continue
        next_name = bss[i + 1][1]
        if name in blocked or next_name in blocked:
            continue
        # 越靠后（越接近 __bss_stop 的尾部填充）越安全
        tail = 0 if next_name in ("__bss_stop", "_end") else 1
        nice = 0 if any(k in name.lower() for k in good_names) else 1
        cands.append((tail, nice, -gap, -addr, off, name, next_name, gap))
    cands.sort()
    return [(off, "bss 页 %s（下一符号 %s，%d 字节空间%s）"
             % (name, nxt, gap, "，位于 __bss_stop 尾部填充" if tail == 0 else ""))
            for tail, _nice, _g, _a, off, name, nxt, gap in cands[:want]]


def diagnose(syms: Dict[str, int], data: bytes, text_base: int) -> None:
    """把 random_table 的原始字节打出来，确认指针的编码方式和字段偏移。"""
    import struct as _st

    rt = syms.get("random_table")
    va = syms.get("sysctl_bootid")
    deltas = file_va_deltas(syms, data)
    print("[诊断] linux_banner=0x%x  候选 delta=%s" % (syms.get("linux_banner", 0),
                                                    [hex(d) for d in deltas]))
    print("[诊断] random_table=0x%x sysctl_bootid=0x%x" % (rt or 0, va or 0))
    if va:
        for bias, label in ((0, "绝对地址"), (text_base, "相对镜像基址")):
            needle = _st.pack("<Q", va - bias)
            cnt = 0
            pos = data.find(needle)
            first = []
            while pos != -1:
                cnt += 1
                if len(first) < 3:
                    first.append(pos)
                pos = data.find(needle, pos + 1)
            print("[诊断] sysctl_bootid 按%s编码出现 %d 次 %s"
                  % (label, cnt, [hex(x) for x in first]))
    for delta in deltas:
        foff = (rt or 0) - delta
        if not (0 <= foff < len(data) - 512):
            print("[诊断] delta=0x%x 时 random_table 文件偏移越界（0x%x）" % (delta, foff))
            continue
        print("[诊断] delta=0x%x random_table 文件偏移=0x%x" % (delta, foff))
        for i in range(8):
            row = data[foff + i * 64: foff + (i + 1) * 64]
            qs = [_st.unpack_from("<Q", row, k)[0] for k in range(0, 64, 8)]
            print("   [%d] " % i + " ".join("%016x" % q for q in qs[:4])
                  + "  |  " + " ".join("%016x" % q for q in qs[4:]))


def build_offsets(syms: Dict[str, int], text_base: int) -> Tuple[Dict[str, int], Dict[str, str], List[str]]:
    offs: Dict[str, int] = {}
    used: Dict[str, str] = {}
    missing: List[str] = []
    for field, candidates in SYMBOL_MAP:
        hit = None
        for name in candidates:
            if name in syms:
                hit = name
                break
        if hit is None:
            offs[field] = 0
            missing.append(field)
            continue
        delta = syms[hit] - text_base
        if delta < 0 or delta >= IMAGE_SPAN:
            offs[field] = 0
            missing.append(field)
            continue
        offs[field] = delta
        used[field] = hit
    # 别名：SLIDE_INIT_TASK_OFF / SLIDE_ROOT_TASK_GROUP_OFF 复用
    return offs, used, missing


TARGET_HEADER_TEMPLATE = """#ifndef TARGET_H
#define TARGET_H

/* 由 collect_symbols.py 自动生成：{note}
 * 内核：{uname}   _text 符号：{text_sym}=0x{text_base:016x}
 * 未解析的符号见 symbols.json 的 missing 列表（对应值写 0，切勿当成真值）。 */

#define KIMAGE_TEXT_BASE_DEFAULT 0x{text_base:016x}ULL

#define P0_PAGE_OFFSET 0xffffff8000000000ULL
#define P0_PHYS_OFFSET {phys_offset}
#define P0_KERNEL_PHYS_LOAD {kernel_phys_load}
#define KERNELSNITCH_IDENTITY_START 0xffffff8000000000ULL
#define KERNELSNITCH_IDENTITY_END 0xffffff9000000000ULL
#define DIRECT_MAP_BASE 0xffffff8000000000ULL
#define DIRECT_MAP_END 0xffffffc000000000ULL
#define VMEMMAP_START {vmemmap_start}

#define PERF_LEAK_RETURNS_KIMAGE_BASE 1

{symbol_macros}
#define SLIDE_INIT_TASK_OFF INIT_TASK_OFF
#define SLIDE_ROOT_TASK_GROUP_OFF ROOT_TASK_GROUP_OFF

#define MM_STRUCT_SZ 0x{mm_struct_sz:03x}
#define MM_ORDER 3
#define PIPE_OBJS_PER_SLAB 32

#define DUMP_SKIP_ZEROES (KIMAGE_TEXT_BASE + g_ksym.dump_skip_zeroes_off)
#define STAMP_LOCK_SCRATCH_IMAGE (DUMP_SKIP_ZEROES + 0x840ULL)
#define ROOT_BOOTSTRAP_ATTEMPTS 0
#define ROOT_SLOT_COUNT 16
#define ROOT_SLOT_START 0
#define ROOT_CHILD_COMM "ionroot2"
#define ROOT_SPAWN_AFTER_STAMP 1
#define STAMP_FAKE_TASK_IMAGE DUMP_SKIP_ZEROES
#define STAMP_PER_OP_LOCK_BASE_IMAGE (DUMP_SKIP_ZEROES + 0x840ULL)
#define STAMP_PER_OP_LOCK_STRIDE 0x20ULL
#define STAMP_PER_OP_SENTINEL_BASE_IMAGE (DUMP_SKIP_ZEROES + 0xa40ULL)
#define STAMP_PER_OP_SENTINEL_STRIDE 0x50ULL
#define STAMP_PER_OP_COUNT 16
#define STAMP_BOOTSTRAP_DELAY_TICKS 14
#define SELINUX_ZERO_PC_IMAGE (DUMP_SKIP_ZEROES + 0xfc0ULL)

#define STAMP_VIA_SELECT 2
#define STAMP_WAITER_OFF 200
#define STAMP_PAYLOAD_BYTES 64
#define STAMP_CONTINUOUS 0
#define STAMP_THEN_PARK 0
#define STAMP_SYNC_FINAL 1
#define STAMP_TWO_PHASE 1
#define STAMP_INLINE_RETURN 0
#define STAMP_BURST 128
#define STAMP_WFE_PARK 1
#define STAMP_FINAL_SCHED_IDLE 1
#define CONSUMER_DELAY_USEC 0
#define CONSUMER_DELAY_TICKS 14
#define CONSUMER_DELAY_SPINS 0
#define ROOT_READ_MAX_ATTEMPTS 1
#define ROOT_CHAIN_SEARCH_ROUNDS 1
#define ROOT_CHILD_BURST 1
#define ROOT_CHILD_SETTLE_USEC 500000
#define ROOT_SKIP_WAIT_QUIET 1

#define CONSUMER_NICE 19
#define OWNER_NICE 10
#define CONSUMER_INLINE 1

#define LOCK_OFF 0x1000
#define FOPS_OFF 0x2000
#define W0_OFF 0x2400
#define FAKE_TASK_OFF 0x3000

#define WAITER_TREE_ENTRY_OFF 0x00
#define WAITER_PI_TREE_ENTRY_OFF 0x18
#define WAITER_TASK_OFF 0x30
#define WAITER_LOCK_OFF 0x38
#define WAITER_PRIO_OFF 0x40
#define WAITER_DEADLINE_OFF 0x48

#define FAKE_WAITER_PI_TREE_ENTRY_OFF WAITER_PI_TREE_ENTRY_OFF
#define FAKE_WAITER_TASK_OFF WAITER_TASK_OFF
#define FAKE_WAITER_LOCK_OFF WAITER_LOCK_OFF
#define FAKE_WAITER_DEADLINE_OFF WAITER_DEADLINE_OFF

/* 5.4 task_struct / cred / file_operations 布局（沿用同版本 5.4 目标；
 * 若带 CONFIG_ 差异需按本机 vmlinux 复核） */
#define FAKE_TASK_USAGE_OFF 0x38
#define FAKE_TASK_PRIO_OFF 0x7c
#define FAKE_TASK_NORMAL_PRIO_OFF 0x84
#define FAKE_TASK_TASK_GROUP_OFF 0x310
#define FAKE_TASK_PI_LOCK_OFF 0x814
#define FAKE_TASK_PI_WAITERS_OFF 0x820
#define FAKE_TASK_PI_TOP_TASK_OFF 0x830
#define FAKE_TASK_PI_BLOCKED_ON_OFF 0x838

#define CFG_PAGE_OFF 0x10
#define CFG_NEEDS_READ_FILL_OFF 0x40
#define CFG_BIN_BUFFER_OFF 0x48
#define CFG_BIN_BUFFER_SIZE_OFF 0x50
#define CFG_CB_MAX_SIZE_OFF 0x54

#define TASK_PID_OFF 0x588
#define TASK_TGID_OFF 0x58c
#define TASK_REAL_PARENT_OFF 0x598
#define TASK_ATOMIC_FLAGS_OFF 0x550
#define TASK_REAL_CRED_OFF 0x738
#define TASK_CRED_OFF 0x740
#define TASK_COMM_OFF 0x750
#define TASK_TASKS_OFF 0x488
#define TASK_PID_LINK0_OFF 0x5f8
#define TASK_THREAD_INFO_FLAGS_OFF 0x00
#define TASK_SECCOMP_OFF 0x7f0

#define CRED_UID_OFF 0x14
#define CRED_SECUREBITS_OFF 0x34
#define CRED_CAPS_OFF 0x38
#define CRED_SECURITY_OFF 0x88
#define CRED_USER_OFF 0x90

#define SELINUX_CRED_BLOB_OFF 0
#define SELINUX_CRED_OSID_OFF 0
#define SELINUX_CRED_SID_OFF 4

#define SECCOMP_MODE_OFF 0x00
#define SECCOMP_FILTER_COUNT_OFF 0x04
#define SECCOMP_FILTER_OFF 0x08
#define TIF_SECCOMP_BIT 11
#define PFA_NO_NEW_PRIVS_BIT 0

#define STRUCT_PAGE_SIZE 0x40
#define STRUCT_PAGE_COMPOUND_HEAD_OFF 0x08
#define STRUCT_SLAB_CACHE_OFF 0x18
#define STRUCT_PAGE_TYPE_OFF 0x30

#define PIPE_BUFFER_SIZE 0x28
#define PIPE_BUFFER_SLOTS 32
#define PIPE_BUF_FLAG_CAN_MERGE 0x10

#define FOPS_OWNER_OFF 0x00
#define FOPS_LLSEEK_OFF 0x08
#define FOPS_READ_OFF 0x10
#define FOPS_WRITE_OFF 0x18
#define FOPS_READ_ITER_OFF 0x20
#define FOPS_WRITE_ITER_OFF 0x28
#define FOPS_IOCTL_OFF 0x50
#define FOPS_COMPAT_IOCTL_OFF 0x58
#define FOPS_MMAP_OFF 0x60
#define FOPS_OPEN_OFF 0x70
#define FOPS_RELEASE_OFF 0x80
#define FOPS_SPLICE_READ_OFF 0xc8
#define FOPS_SHOW_FDINFO_OFF 0xe0

#endif
"""


def render_target_header(offs: Dict[str, int], text_base: int, text_sym: str,
                         note: str, uname: str, layout: Dict[str, str]) -> str:
    lines = []
    for field, _cands in SYMBOL_MAP:
        macro = MACRO_BY_FIELD[field]
        value = offs.get(field, 0)
        comment = "" if value else "  /* 未解析：0 = 不可用 */"
        lines.append("#define %-32s 0x%08xULL%s" % (macro, value, comment))
    return TARGET_HEADER_TEMPLATE.format(
        note=note, uname=uname, text_sym=text_sym, text_base=text_base,
        phys_offset=layout.get("P0_PHYS_OFFSET", "0x40000000ULL"),
        kernel_phys_load=layout.get("P0_KERNEL_PHYS_LOAD", "0x40080000ULL"),
        vmemmap_start=layout.get("VMEMMAP_START", "0xfffffffeffe00000ULL"),
        mm_struct_sz=int(layout.get("MM_STRUCT_SZ", "0x380"), 16),
        symbol_macros="\n".join(lines) + "\n",
    )


def render_registry_entry(offs: Dict[str, int], text_base: int, label: str,
                          device: str, banner: str, fingerprint: str) -> str:
    body = ["  {",
            '    .label = "%s",' % label,
            '    .device_match = "%s",' % device,
            '    .banner_match = "%s",' % banner,
            '    .fp_match = "%s",' % fingerprint,
            "    .ksym = {",
            "      .kimage_text_base = 0x%016xULL," % text_base]
    for field, _cands in SYMBOL_MAP:
        body.append("      .%s = 0x%08xULL," % (field, offs.get(field, 0)))
    body += ["    },", "  },"]
    return "\n".join(body) + "\n"


CONF_HEADER = """# GhostLock 5.4 / pgim10 —— 运行时偏移覆盖文件
# 用法：adb push 到 /data/local/tmp/ionstack.conf（也可用 IONSTACK_CONFIG 指定路径）
# 所有值都是「相对 _text 的偏移」，十六进制。改这里不用重新编译载荷。
# 键名与 src/config.h 的 struct ksym_config 一一对应。
"""


def render_conf(offs: Dict[str, int], text_base: int, used: Dict[str, str]) -> str:
    out = [CONF_HEADER,
           "# 链接期基址（仅供参考；KASLR 开着时别覆盖，载荷会自己算出运行时基址）\n",
           "# kimage_text_base = 0x%016x\n" % text_base]
    for field, _c in SYMBOL_MAP:
        out.append("%s = 0x%x%s\n" % (field, offs.get(field, 0),
                                       "" if used.get(field) else "   # 未解析"))
    return "".join(out)


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="把内核符号表转成 GhostLock 5.4 的 offsets")
    ap.add_argument("--symbols", required=True, help="nm 风格文本（name<TAB>addr）")
    ap.add_argument("--out-target", default="target.h")
    ap.add_argument("--out-registry", default="registry-entry.c")
    ap.add_argument("--out-json", default="symbols.json")
    ap.add_argument("--uname", default="5.4.233-qgki-22709-g578111018ad8")
    ap.add_argument("--label", default="OPPO K10 Pro 5G (PGIM10/OP529B) 13.1.0.192(CN01)")
    ap.add_argument("--device", default="OP529B")
    ap.add_argument("--banner", default="-g578111018ad8")
    ap.add_argument("--fingerprint", default="PGIM10_13.1.0.192")
    ap.add_argument("--image", help="内核 Image（给了就能从镜像内容推导 boot_id/selinux/scratch）")
    ap.add_argument("--with-type", action="store_true", help="符号表带第三列类型")
    ap.add_argument("--out-conf", help="输出运行时可改的 ionstack conf")
    ap.add_argument("--diagnose", action="store_true", help="打印 random_table 原始字节等诊断")
    args = ap.parse_args(argv)

    loaded = load_symbols(args.symbols, with_type=True)
    if not loaded:
        print("错误：%s 里没有解析出符号" % args.symbols, file=sys.stderr)
        return 2
    syms = {name: (v[0] if isinstance(v, tuple) else v) for name, v in loaded.items()}
    types = {name: (v[1] if isinstance(v, tuple) else "") for name, v in loaded.items()}
    text_base, text_sym, diag = find_text_base(syms)
    offs, used, missing = build_offsets(syms, text_base)

    if args.image and args.diagnose:
        diagnose(syms, open(args.image, "rb").read(), text_base)

    # 从镜像内容/结构布局推导剩下几个靠符号名拿不到的字段
    derived: Dict[str, str] = {}
    data = b""
    if args.image:
        with open(args.image, "rb") as f:
            data = f.read()
        boot = derive_boot_id(syms, data, text_base)
        dbg = boot.pop("_debug", None)
        if dbg is not None:
            derived["_boot_id_debug"] = json.dumps(dbg, ensure_ascii=False)
        for field, (value, why) in boot.items():
            if 0 <= value < IMAGE_SPAN:
                offs[field] = value
                used[field] = why
                derived[field] = why
        sel = derive_selinux(syms, text_base)
        if sel is not None and 0 <= sel[0] < IMAGE_SPAN:
            offs["selinux_enforcing_off"] = sel[0]
            used["selinux_enforcing_off"] = sel[1]
            derived["selinux_enforcing_off"] = sel[1]
        deltas = file_va_deltas(syms, data)
        scratch = pick_scratch(syms, types, text_base, data,
                               deltas[0] if deltas else None,
                               reserved={v for v in used.values() if isinstance(v, str)})
        if scratch and 0 <= scratch[0][0] < IMAGE_SPAN - 0x2000:
            offs["dump_skip_zeroes_off"] = scratch[0][0]
            used["dump_skip_zeroes_off"] = "scratch: " + scratch[0][1]
            derived["dump_skip_zeroes_off"] = "scratch: " + scratch[0][1]
            if "panic_scratch" not in syms and len(scratch) > 1:
                # panic_scratch 在本版代码里其实用不到（被 target.h 里的宏覆盖），
                # 但为了不留一个 .text 上的假地址，这里给它另一页 scratch。
                offs["panic_scratch_off"] = scratch[1][0]
                used["panic_scratch_off"] = "scratch2: " + scratch[1][1]
                derived["panic_scratch_off"] = "scratch2: " + scratch[1][1]
    missing = [m for m in missing if not offs.get(m)]
    note = "由 %s 生成" % os.path.basename(args.symbols)

    with open(args.out_target, "w", encoding="utf-8") as f:
        f.write(render_target_header(offs, text_base, text_sym, note, args.uname, {}))
    with open(args.out_registry, "w", encoding="utf-8") as f:
        f.write(render_registry_entry(offs, text_base, args.label, args.device,
                                      args.banner, args.fingerprint))
    report = {
        "uname": args.uname,
        "symbols_total": len(syms),
        "text_symbol": text_sym,
        "text_base": "0x%016x" % text_base,
        "offsets": {k: "0x%08x" % v for k, v in offs.items()},
        "resolved_from": used,
        "missing": missing,
        "derived": derived,
        "diagnostics": diag,
    }
    if args.out_conf:
        with open(args.out_conf, "w", encoding="utf-8") as f:
            f.write(render_conf(offs, text_base, used))
    with open(args.out_json, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print("符号总数：%d，基址取自 %s = 0x%016x（落在镜像范围内的符号 %s 个）"
          % (len(syms), text_sym, text_base, diag["in_span_symbols"]))
    print("诊断：raw_text=%s min=%s max=%s"
          % (diag["raw_text"], diag["min_value"], diag["max_value"]))
    for k in offs:
        print("  %-32s %s  %s" % (k, report["offsets"][k], used.get(k, "（缺失）")))
    if missing:
        print("\n缺失 %d 项：%s（这些功能会不可用，其余照常）"
              % (len(missing), ", ".join(missing)))
    print("\n已写出：%s / %s / %s%s"
          % (args.out_target, args.out_registry, args.out_json,
             (" / " + args.out_conf) if args.out_conf else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
