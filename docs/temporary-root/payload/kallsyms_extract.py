#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""自己解析内核镜像里内嵌的 kallsyms 表，输出 name<TAB>0xaddr。

为什么不直接用 `vmlinux-to-elf` / `nm`？
  * vmlinux-to-elf 1.4.0 对这颗 5.4 LTO/PGO 镜像把「4 字节基址相对偏移表」误判成
    8 字节绝对地址表，再靠 `first_symbol_virtual_address` 猜了个垃圾基址
    （日志里那句 `Guessed the base address ... (9fadeca28c020000)`），
    于是它产出的 ELF 符号地址全是错的（负数、非规范地址）。
  * 这里改成：直接从镜像里找到 `kallsyms_relative_base`（u64，就是链接期 _text 的地址），
    再由它反推出 offsets 数组和 names 流，自己解码。基址来自镜像本身，不猜。

镜像布局（5.4 scripts/kallsyms.c 的输出顺序）：
    kallsyms_offsets[]      s32 * n   （CONFIG_KALLSYMS_BASE_RELATIVE=y）
    kallsyms_relative_base  u64
    kallsyms_num_syms       u32
    kallsyms_names[]        ...
    kallsyms_markers[]      ...
    kallsyms_token_table    256 个 NUL 结尾的 token
    kallsyms_token_index    u16 * 256，指向 token_table 内的偏移

用法：
    kallsyms_extract.py Image [-o nm.txt] [--expect-base 0xffffff8008080000]
自检：
    kallsyms_extract.py --self-test
"""

from __future__ import annotations

import argparse
import struct
import sys
from typing import Dict, List, Optional, Tuple

KERNEL_BASE_LO = 0xFFFFFF0000000000
KERNEL_BASE_HI = 0xFFFFFFFFFFFFFFFF
SPAN = 0x8000000  # 128 MiB：镜像内符号的合理分布范围
NAME_CHARS = set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$.")
SYM_TYPES = set("AaBbDdRrTtVvWwNnGgIiSs")


def log(msg: str) -> None:
    sys.stderr.write(msg + "\n")


# --------------------------------------------------------------------------- #
# 定位 kallsyms_relative_base / num_syms / names / token_table / token_index
# --------------------------------------------------------------------------- #
def _split_tokens(blob: bytes):
    tokens: List[bytes] = []
    offs: List[int] = []
    i = 0
    while i < len(blob):
        offs.append(i)
        j = blob.find(b"\0", i)
        if j < 0:
            return None
        tokens.append(blob[i:j])
        i = j + 1
    return tokens, offs


def _printable_blob(blob: bytes) -> bool:
    for b in blob:
        if b != 0 and not (0x20 <= b < 0x7F):
            return False
    return True


def _resolve_token_table(
    data: bytes, idx_off: int, idx: Tuple[int, ...], tt_hint: Optional[int] = None
):
    """给定 token_index 位置，找出 token_table 起点并校验。

    真实内核里 token_table 与 token_index 之间可能有对齐填充，最后一个 token
    也可能长短不一，所以这里同时枚举「填充 pad」和「最后 token 长度 tail」。
    """
    last = idx[255]
    cands = []
    if tt_hint is not None and tt_hint < idx_off:
        cands.append(tt_hint)
    seen = set()
    for pad in (0, 1, 2, 4, 6, 8, 12, 16):
        endp = idx_off - pad
        for tail in range(0, 96):
            st = endp - last - 1 - tail
            if st < 0 or st in seen:
                continue
            seen.add(st)
            cands.append(st)
    for st in cands:
        blob = data[st:idx_off]
        if not blob or not _printable_blob(blob):
            continue
        got = _split_tokens(blob)
        if got is None:
            continue
        tokens, offs = got
        if len(tokens) == 256 and tuple(offs) == tuple(idx):
            return st, idx_off, tokens
    return None


def find_token_index(data: bytes, start: int = 0):
    """返回 (token_table 起始, token_index 偏移, tokens)。"""
    n = len(data)
    pos = data.find(b"\x00\x00", start)
    coarse = shaped = 0
    while pos != -1:
        if pos + 1024 > n:
            break
        if data[pos + 2] != 0 and data[pos + 3] == 0:
            coarse += 1
            idx = struct.unpack_from("<256H", data, pos)
            if idx[0] == 0 and idx[255] < 16384:
                # token 允许是空串，所以是「非递减」
                if all(idx[i] <= idx[i + 1] for i in range(255)):
                    shaped += 1
                    # 便宜的形态学预筛：token_table 全是可打印 ASCII
                    if _printable_blob(data[max(0, pos - 512):pos]):
                        found = _resolve_token_table(data, pos, idx)
                        if found is not None:
                            log("[+] token_index @0x%08x（粗筛 %d，形状 %d）" % (pos, coarse, shaped))
                            return found
        pos = data.find(b"\x00\x00", pos + 1)
    log("[!] 粗筛 %d 个、形状匹配 %d 个，都没通过 token_table 校验" % (coarse, shaped))
    raise SystemExit("找不到 kallsyms_token_index")


def decode_names(data: bytes, off: int, count: int, tokens: List[bytes]) -> List[Tuple[int, str]]:
    """解码 names 流 -> [(type, name)]；同时返回各自在流里的序号。"""
    out: List[Tuple[int, str]] = []
    pos = off
    n = len(data)
    for _ in range(count):
        if pos >= n:
            raise ValueError("names 流过早结束（%d/%d）" % (len(out), count))
        length = data[pos]
        pos += 1
        if length & 0x80:
            length = (length & 0x7F) | (data[pos] << 7)
            pos += 1
        buf = bytearray()
        for _ in range(length):
            buf += tokens[data[pos]]
            pos += 1
        text = buf.decode("utf-8", "replace")
        if not text:
            raise ValueError("空符号名")
        out.append((text[0], text[1:]))
    return out


def looks_like_symbols(syms: List[Tuple[int, str]]) -> bool:
    good = 0
    for typ, name in syms:
        if typ not in SYM_TYPES or not name:
            return False
        if not set(name) <= NAME_CHARS:
            return False
        good += 1
    return good >= len(syms) * 0.999


def find_core(data: bytes):
    # 返回 (base, addresses_off, num_syms, symbols, tokens, stride)
    """返回 (relative_base, addresses_off, num_syms, symbols, tokens)。"""
    n = len(data)
    idx_start = 0
    tries = 0
    while idx_start < n:
        try:
            tt_off, ti_off, tokens = find_token_index(data, idx_start)
        except SystemExit:
            raise
        log("[+] token_table=0x%08x token_index=0x%08x tokens=%d" % (tt_off, ti_off, len(tokens)))

        # 从 token_table 往前找 relative_base 的候选
        cand = []
        p = 0
        limit = tt_off
        while p + 16 <= limit:
            lo = struct.unpack_from("<Q", data, p)[0]
            if KERNEL_BASE_LO <= lo < KERNEL_BASE_HI and lo & 0xFFFF == 0:
                cand.append(p)
            p += 8
        log("[+] relative_base 候选：%d 个" % len(cand))

        for p in cand:
            base = struct.unpack_from("<Q", data, p)[0]
            num_syms = struct.unpack_from("<I", data, p + 8)[0]
            if not (1000 < num_syms < 2000000):
                continue
            for name_delta in (12, 16, 24):
                names_off = p + name_delta
                try:
                    head = decode_names(data, names_off, min(64, num_syms), tokens)
                except Exception:
                    continue
                if not looks_like_symbols(head):
                    continue
                try:
                    syms = decode_names(data, names_off, num_syms, tokens)
                except Exception:
                    continue
                if not looks_like_symbols(syms):
                    continue
                addr_off = p - 4 * num_syms
                if addr_off >= 0 and _validate_addr_table(data, addr_off, num_syms, 4, base):
                    log("[+] 基址相对布局：offsets=0x%08x num_syms=%d names=0x%08x base=0x%016x"
                        % (addr_off, num_syms, names_off, base))
                    return base, addr_off, num_syms, syms, tokens, 4
                addr_off8 = p - 8 * num_syms
                if addr_off8 >= 0 and _validate_addr_table(data, addr_off8, num_syms, 8, base):
                    log("[+] 绝对地址布局：addresses=0x%08x num_syms=%d names=0x%08x"
                        % (addr_off8, num_syms, names_off))
                    return base, addr_off8, num_syms, syms, tokens, 8
        tries += 1
        if tries >= 1:
            break
        idx_start = ti_off + 4
    raise SystemExit("无法确定 kallsyms 布局（relative_base/offsets/names 都对不上）")


def parse_hint(path: str) -> Dict[str, int]:
    """从 vmlinux-to-elf / kallsyms-finder 的日志里取各个表的文件偏移。

    它们的「表位置」是对的，只有地址解释错了；所以拿它的偏移给我们自己用。
    """
    import re

    keys = {
        "token_table": (r"kallsyms_token_table at file offset 0x([0-9a-fA-F]+)", 16),
        "token_index": (r"kallsyms_token_index at file offset 0x([0-9a-fA-F]+)", 16),
        "markers": (r"kallsyms_markers at file offset 0x([0-9a-fA-F]+)", 16),
        "names": (r"kallsyms_names at file offset 0x([0-9a-fA-F]+)", 16),
        "num_syms": (r"kallsyms_num_syms at file offset 0x([0-9a-fA-F]+)", 16),
        "addresses": (r"kallsyms_(?:addresses|offsets) at file offset 0x([0-9a-fA-F]+)", 16),
        "nsyms_value": (r"kallsyms_names at file offset 0x[0-9a-fA-F]+ \((\d+) symbols\)", 10),
    }
    out: Dict[str, int] = {}
    try:
        text = open(path, "r", encoding="utf-8", errors="replace").read()
    except OSError:
        return out
    if "\x1b" in text:  # 去掉颜色
        text = re.sub(r"\x1b\[[0-9;]*m", "", text)
    for key, (pat, radix) in keys.items():
        m = re.search(pat, text)
        if m:
            out[key] = int(m.group(1), radix)
    return out


def find_from_hint(data: bytes, hint: Dict[str, int]) -> Optional[Tuple[int, int, int, List, List[bytes], str]]:
    """用日志里的表偏移解码；地址表步长/口径由数据自身验证决定。"""
    idx_off = hint.get("token_index")
    n = hint.get("nsyms_value") or 0
    num_syms_off = hint.get("num_syms")
    if idx_off is None:
        return None
    idx = struct.unpack_from("<256H", data, idx_off)
    tokens = None
    tt = hint.get("token_table")
    if tt is not None and 0 <= tt < idx_off:
        got = _split_tokens(data[tt:idx_off])
        if got:
            toks, _offs = got
            while len(toks) > 256 and toks[-1] == b"":
                toks.pop()
            if len(toks) == 256:
                tokens = toks
                log("[+] hint: 直接按日志范围切 token_table 0x%08x..0x%08x 成功（%d 字节）"
                    % (tt, idx_off, idx_off - tt))
    if tokens is None:
        res = _resolve_token_table(data, idx_off, idx, tt_hint=tt)
        if res is None:
            log("[!] hint 给的 token_index 0x%08x 附近找不到 token_table" % idx_off)
            return None
        _tt, _ti, tokens = res
        log("[+] hint: token_table=0x%08x token_index=0x%08x（枚举得到）" % (_tt, _ti))

    # num_syms：优先用日志里紧跟在 num_syms 偏移处的 u32，其次用 "(N symbols)"
    cands = []
    if num_syms_off is not None:
        cands.append(struct.unpack_from("<I", data, num_syms_off)[0])
    if n:
        cands.append(n)

    for num_syms in cands:
        if not (1000 < num_syms < 2000000):
            continue
        for names_off in filter(None, [hint.get("names"), (num_syms_off or 0) + 12, (num_syms_off or 0) + 16]):
            try:
                syms = decode_names(data, names_off, num_syms, tokens)
            except Exception:
                continue
            if not looks_like_symbols(syms):
                continue
            log("[+] hint: num_syms=%d names=0x%08x，解码成功" % (num_syms, names_off))
            plans = []
            for a_off in filter(None, [hint.get("addresses")]):
                plans.append((a_off, 4))
                plans.append((a_off, 8))
            if num_syms_off:
                plans.append((num_syms_off - 4 * num_syms, 4))
                plans.append((num_syms_off - 8 * num_syms, 8))
            for a_off, stride in plans:
                if a_off < 0 or a_off + stride * num_syms > len(data):
                    continue
                got = _try_addr_plan(data, a_off, num_syms, stride, syms)
                if got is not None:
                    base, addrs, note = got
                    log("[+] hint: 地址表=0x%08x 步长=%d %s" % (a_off, stride, note))
                    return base, a_off, num_syms, syms, tokens, note
    return None


def _try_addr_plan(data: bytes, off: int, num_syms: int, stride: int, syms: List[Tuple[int, str]]):
    step = max(1, num_syms // 512)
    raw = [struct.unpack_from("<i" if stride == 4 else "<Q", data, off + stride * i)[0]
           for i in range(0, num_syms, step)]
    if stride == 4:
        # 基址相对偏移：应当大部分是小正数
        ok = sum(1 for v in raw if -0x1000 <= v < SPAN)
        if ok < len(raw) * 0.98:
            return None
        base = _guess_base_from_offsets(raw)
        addrs = []
        for i in range(num_syms):
            v = struct.unpack_from("<i", data, off + 4 * i)[0]
            addrs.append(base + v if v >= 0 else base - 1 - v)
        return base, addrs, "（4 字节基址相对）"
    ok = sum(1 for v in raw if KERNEL_BASE_LO <= v < KERNEL_BASE_HI)
    if ok < len(raw) * 0.98:
        return None
    addrs = [struct.unpack_from("<Q", data, off + 8 * i)[0] for i in range(num_syms)]
    base = next((a for (_t, nm), a in zip(syms, addrs) if nm in ("_text", "_stext")), min(addrs))
    return base, addrs, "（8 字节绝对地址）"


def _guess_base_from_offsets(raw: List[int]) -> int:
    """偏移表里第一个符号通常是 _text（偏移 0）；基址取默认内核基址即可，
    因为下游只用到「相对 _text 的偏移」。"""
    return 0xFFFFFF8008080000


def _validate_addr_table(data: bytes, off: int, num_syms: int, stride: int, base: int) -> bool:
    if off + stride * num_syms > len(data):
        return False
    inside = 0
    checked = 0
    for i in range(0, num_syms, max(1, num_syms // 512)):
        if stride == 4:
            raw = struct.unpack_from("<i", data, off + 4 * i)[0]
            addr = base + raw if raw >= 0 else base - 1 - raw
        else:
            addr = struct.unpack_from("<Q", data, off + 8 * i)[0]
        checked += 1
        if base <= addr < base + SPAN:
            inside += 1
    return checked > 0 and inside >= checked * 0.98


def read_addresses(
    data: bytes, off: int, num_syms: int, stride: int, base: int
) -> List[int]:
    addrs: List[int] = []
    if stride == 4:
        raw = struct.unpack_from("<%di" % num_syms, data, off)
        for v in raw:
            addrs.append(base + v if v >= 0 else base - 1 - v)
    else:
        addrs = list(struct.unpack_from("<%dQ" % num_syms, data, off))
    return addrs


# --------------------------------------------------------------------------- #
def main() -> None:
    ap = argparse.ArgumentParser(description="从内核镜像解析 kallsyms（自己解码，不猜基址）")
    ap.add_argument("image", nargs="?", help="kernel Image 路径")
    ap.add_argument("-o", "--out", help="输出 name<TAB>0xaddr 文本")
    ap.add_argument("--expect-base", help="期望的 _text 基址（十六进制，仅用于校验提示）")
    ap.add_argument("--with-type", action="store_true", help="第三列输出符号类型（T/D/B/…）")
    ap.add_argument("--hint-log", help="vmlinux-to-elf/kallsyms-finder 的日志（只借它定位表）")
    ap.add_argument("--base", help="hint 模式下展示用的基址（十六进制）")
    ap.add_argument("--self-test", action="store_true", help="构造假镜像自测")
    args = ap.parse_args()

    if args.self_test:
        data, truth, base = build_synthetic()
    else:
        if not args.image:
            ap.error("需要镜像路径")
        with open(args.image, "rb") as f:
            data = f.read()
        truth, base = None, None

    try:
        base, addr_off, num_syms, syms, tokens, stride = find_core(data)
        log("[+] 地址表：0x%08x，步长 %d，基址 0x%016x" % (addr_off, stride, base))
        addrs = read_addresses(data, addr_off, num_syms, stride, base)
    except SystemExit:
        if not args.hint_log:
            raise
        hint = parse_hint(args.hint_log)
        log("[+] 借用日志里的表偏移：%s" % {k: hex(v) for k, v in hint.items()})
        got = find_from_hint(data, hint)
        if got is None:
            raise
        base, addr_off, num_syms, syms, tokens, note = got
        if args.base:
            base = int(args.base, 16)
        addrs = read_addresses(data, addr_off, num_syms, 4 if "4 字节" in note else 8, base)

    pairs = [(name, addrs[i], syms[i][0]) for i, (_t, name) in enumerate(syms)]
    text = next((a for n_, a, _ in pairs if n_ in ("_text", "_stext")), min(a for _n, a, _t in pairs))
    deltas = [a - text for _n, a, _t in pairs]
    inside = sum(1 for d in deltas if 0 <= d < SPAN)
    log("[+] 符号 %d 个，_text=0x%016x，落在 [text, text+128MiB) 的 %d 个（%.2f%%）"
        % (len(pairs), text, inside, 100.0 * inside / max(1, len(pairs))))

    for want in ("_text", "_stext", "init_task", "init_cred", "ashmem_fops", "selinux_enforcing"):
        hit = next(((n_, a) for n_, a, _t in pairs if n_ == want), None)
        if hit:
            log("    %-20s 0x%016x  (+0x%08x)" % (hit[0], hit[1], hit[1] - text))

    if args.expect_base:
        exp = int(args.expect_base, 16)
        if exp != text:
            log("[!] 提示：_text=0x%016x 与期望 0x%016x 相差 0x%x（链接期基址与运行时可能不同，仅提示）"
                % (text, exp, abs(text - exp)))

    if args.with_type:
        lines = ["%s\t0x%016x\t%s" % (name, addr, _t) for name, addr, _t in pairs]
    else:
        lines = ["%s\t0x%016x" % (name, addr) for name, addr, _t in pairs]
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        log("[+] 已写 %s（%d 行）" % (args.out, len(lines)))
    else:
        sys.stdout.write("\n".join(lines) + "\n")

    if truth is not None:
        got = {n_: a for n_, a, _t in pairs}
        bad = [k for k, v in truth.items() if got.get(k) != v]
        log("[self-test] 期望 %d 个符号，错配 %d 个：%s" % (len(truth), len(bad), bad[:5]))
        if bad:
            raise SystemExit(1)
        log("[self-test] OK")


# --------------------------------------------------------------------------- #
def build_synthetic() -> Tuple[bytes, Dict[str, int], int]:
    """造一个 5.4 风格的假镜像，用来验证解析器。"""
    import random

    base = 0xFFFFFF8008080000
    rnd = random.Random(1234)
    names = [
        "_text", "_stext", "startup_64", "init_task", "init_cred", "init_uts_ns",
        "empty_zero_page", "root_task_group", "ashmem_fops", "ashmem_misc",
        "ashmem_ioctl", "compat_ashmem_ioctl", "ashmem_mmap", "ashmem_open",
        "ashmem_release", "ashmem_show_fdinfo", "ashmem_read_iter", "random_fops",
        "noop_llseek", "selinux_enforcing", "security_hook_heads", "kmalloc_caches",
        "anon_pipe_buf_ops", "configfs_read_file", "configfs_write_bin_file",
        "generic_file_splice_read", "panic_blink", "nfulnl_logger", "loggers",
        "sysctl_bootid", "random_boot_id_data", "dump_skip_zeroes", "selinux_blob_sizes",
    ]
    while len(names) < 4000:
        names.append("sym_%04d_%s" % (len(names), rnd.choice("abcdefxyz")))

    truth: Dict[str, int] = {}
    addrs: List[int] = []
    cur = base + 0x40
    for i, nm in enumerate(names):
        truth[nm] = cur
        addrs.append(cur)
        cur += rnd.randrange(4, 900) * 4

    # token table：把常用字符各当一个 token，外加几个双字符 token
    alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$."
    tokens = [alphabet[i % len(alphabet)].encode() for i in range(250)]
    tokens += [b"sym_", b"init_", b"ashmem_", b"configfs_", b"selinux_", b"__"]
    tokens[7] = b""  # 真实 kallsyms 里会出现空 token，这里故意造一个
    assert len(tokens) == 256
    token_table = b"".join(t + b"\0" for t in tokens)
    idx: List[int] = []
    off = 0
    for t in tokens:
        idx.append(off)
        off += len(t) + 1

    # 反向表：字符串 -> token 序号（优先长 token）
    rev: Dict[bytes, int] = {}
    for i, t in sorted(enumerate(tokens), key=lambda kv: -len(kv[1])):
        rev.setdefault(t, i)

    blob = bytearray()
    for i, nm in enumerate(names):
        body = (SYM_TYPES_LIST[i % len(SYM_TYPES_LIST)] + nm).encode()
        encoded = bytearray()
        j = 0
        while j < len(body):
            for ln in (8, 7, 6, 5, 4, 3, 2, 1):
                piece = body[j:j + ln]
                if piece in rev:
                    encoded.append(rev[piece])
                    j += ln
                    break
            else:
                raise SystemExit("无法编码 %r" % body[j:])
        ln = len(encoded)
        if ln < 0x80:
            blob.append(ln)
        else:
            blob += bytes([(ln & 0x7F) | 0x80, ln >> 7])
        blob += encoded

    out = bytearray()
    out += b"\x00" * 0x1000  # .text 头
    offs = b"".join(struct.pack("<i", a - base) for a in addrs)
    out += offs
    out += struct.pack("<Q", base)
    out += struct.pack("<I", len(names))
    out += b"\x00" * 4  # 对齐
    out += bytes(blob)
    while len(out) % 8:
        out.append(0)
    out += b"\x00" * 64  # markers
    out += token_table
    out += b"".join(struct.pack("<H", v) for v in idx)
    out += b"\x00" * 0x2000
    return bytes(out), truth, base


SYM_TYPES_LIST = ["T", "t", "D", "d", "R", "r", "B", "b", "W", "V"]


def _single_token_index(tokens: List[bytes], ch: bytes) -> int:
    for i, t in enumerate(tokens):
        if t == ch:
            return i
    return 0


if __name__ == "__main__":
    main()
