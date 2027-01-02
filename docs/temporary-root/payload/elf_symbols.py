#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 vmlinux-to-elf 产出的 ELF 里读符号表（不依赖 nm/objdump）。

用法：
  python3 elf_symbols.py vmlinux.elf            # 打印 name<TAB>addr
  python3 elf_symbols.py vmlinux.elf --json     # 打印 JSON
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
from typing import Dict, List, Tuple


def read_elf_symbols(path: str) -> List[Tuple[str, int, int, int]]:
    """返回 [(name, value, size, type), ...]，只处理 64 位小端 ELF。"""
    with open(path, "rb") as f:
        data = f.read()

    if data[:4] != b"\x7fELF":
        raise ValueError("不是 ELF 文件")
    if data[4] != 2 or data[5] != 1:
        raise ValueError("只支持 ELF64 小端（拿到 class=%d data=%d）" % (data[4], data[5]))

    e_shoff = struct.unpack_from("<Q", data, 0x28)[0]
    e_shentsize = struct.unpack_from("<H", data, 0x3A)[0]
    e_shnum = struct.unpack_from("<H", data, 0x3C)[0]

    sections = []
    for i in range(e_shnum):
        off = e_shoff + i * e_shentsize
        (sh_name, sh_type, sh_flags, sh_addr, sh_offset, sh_size,
         sh_link, sh_info, sh_addralign, sh_entsize) = struct.unpack_from("<IIQQQQIIQQ", data, off)
        sections.append({"type": sh_type, "offset": sh_offset, "size": sh_size,
                         "link": sh_link, "entsize": sh_entsize})

    out: List[Tuple[str, int, int, int]] = []
    for sec in sections:
        if sec["type"] != 2:  # SHT_SYMTAB
            continue
        strtab = sections[sec["link"]]
        entsize = sec["entsize"] or 24
        count = sec["size"] // entsize
        for i in range(count):
            off = sec["offset"] + i * entsize
            st_name, st_info, st_other, st_shndx, st_value, st_size = struct.unpack_from(
                "<IBBHQQ", data, off)
            if not st_name:
                continue
            start = strtab["offset"] + st_name
            end = data.find(b"\x00", start)
            name = data[start:end].decode("utf-8", "replace")
            out.append((name, st_value, st_size, st_info & 0xF))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("elf")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--out", default=None)
    args = ap.parse_args(argv)

    syms = read_elf_symbols(args.elf)
    if args.json:
        text = json.dumps({"count": len(syms),
                           "symbols": {name: addr for name, addr, _s, _t in syms}},
                          ensure_ascii=False)
    else:
        text = "\n".join("%s\t%x" % (name, addr) for name, addr, _s, _t in syms)
    if args.out:
        with open(args.out, "w", encoding="utf-8") as f:
            f.write(text + "\n")
        print("符号 %d 个 → %s" % (len(syms), args.out))
    else:
        print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
