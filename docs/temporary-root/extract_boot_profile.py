#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从官方 OTA / 全量包中提取 boot 分区，并生成 Help Root 适配所需的标定清单。

零第三方依赖（纯标准库），支持：
  * Android OTA 全量包 zip（内含 payload.bin，非 payload_properties 的增量包）
  * 裸 payload.bin
  * 裸 boot.img（ANDROID! 头，header v0~v4）
  * 裸 vmlinux（ELF，仅解析标识，不处理符号）

典型用法：
  # 从 8.33 GB 官方全量包中解出 boot.img 并生成检查报告
  python3 extract_boot_profile.py \
      --input PGIM10domestic_11_13.1.0.192CN01_2023111412260116.zip \
      --partition boot --boot-out boot.img --out profile.json

  # 只想看这个包里有哪些分区
  python3 extract_boot_profile.py --input <包.zip> --list

  # 已经有 boot.img，只做校验
  python3 extract_boot_profile.py --input boot.img --out profile.json

输出的 profile.json 含：包/分区元数据、kernel 版本串、IKCONFIG、SHA-256，
以及后续制作 GhostLock54 / KernelSU 配置时仍需人工标定的字段清单。
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
import struct
import sys
import tempfile
import zipfile
from typing import Any, Dict, Iterator, List, Optional, Tuple

PAYLOAD_MAGIC = b"CrAU"
BOOT_MAGIC = b"ANDROID!"
ELF_MAGIC = b"\x7fELF"
BLOCK_SIZE = 4096

OP_REPLACE = 0
OP_REPLACE_BZ = 1
OP_MOVE = 2
OP_BSDIFF = 3
OP_SOURCE_COPY = 4
OP_SOURCE_BSDIFF = 5
OP_ZERO = 6
OP_DISCARD = 7
OP_REPLACE_XZ = 8
OP_PUFFDIFF = 9
OP_BROTLI_BSDIFF = 10
OP_ZUCCHINI = 11
OP_LZ4DIFF_BSDIFF = 12
OP_LZ4DIFF_PUFFDIFF = 13

OP_NAMES = {
    0: "REPLACE", 1: "REPLACE_BZ", 2: "MOVE", 3: "BSDIFF", 4: "SOURCE_COPY",
    5: "SOURCE_BSDIFF", 6: "ZERO", 7: "DISCARD", 8: "REPLACE_XZ",
    9: "PUFFDIFF", 10: "BROTLI_BSDIFF", 11: "ZUCCHINI",
    12: "LZ4DIFF_BSDIFF", 13: "LZ4DIFF_PUFFDIFF",
}

DEFAULT_PARTITIONS = ("boot", "init_boot", "vendor_boot", "recovery")


# --------------------------------------------------------------------------
# 极简 protobuf 解析（只处理 varint / length-delimited / fixed32 / fixed64）
# --------------------------------------------------------------------------

class ProtoError(Exception):
    pass


def read_varint(buf: bytes, pos: int) -> Tuple[int, int]:
    result = 0
    shift = 0
    while True:
        if pos >= len(buf):
            raise ProtoError("varint 越界")
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, pos
        shift += 7
        if shift > 63:
            raise ProtoError("varint 过长")


def parse_message(buf: bytes) -> List[Tuple[int, int, Any]]:
    """返回 [(field_number, wire_type, value), ...]，value 为 int 或 bytes。"""
    out: List[Tuple[int, int, Any]] = []
    pos = 0
    n = len(buf)
    while pos < n:
        key, pos = read_varint(buf, pos)
        field, wire = key >> 3, key & 0x7
        if field == 0:
            raise ProtoError("非法 field 0")
        if wire == 0:
            val, pos = read_varint(buf, pos)
        elif wire == 1:
            val = buf[pos:pos + 8]
            pos += 8
        elif wire == 2:
            ln, pos = read_varint(buf, pos)
            if pos + ln > n:
                raise ProtoError("length-delimited 越界")
            val = buf[pos:pos + ln]
            pos += ln
        elif wire == 5:
            val = buf[pos:pos + 4]
            pos += 4
        else:
            raise ProtoError("不支持的 wire type %d" % wire)
        if pos > n:
            raise ProtoError("越界")
        out.append((field, wire, val))
    return out


def try_parse_message(buf: bytes) -> Optional[List[Tuple[int, int, Any]]]:
    try:
        return parse_message(buf)
    except ProtoError:
        return None


def is_printable_name(b: bytes) -> bool:
    if not b or len(b) > 64:
        return False
    try:
        s = b.decode("ascii")
    except UnicodeDecodeError:
        return False
    return all(0x21 <= ord(c) <= 0x7E for c in s)


# --------------------------------------------------------------------------
# payload.bin
# --------------------------------------------------------------------------

class PayloadBase:
    """AOSP update_engine payload 的公共逻辑（解析 manifest、按分区还原）。

    子类只需提供 `_read_data(offset, length)`：本地文件或 HTTP Range 都行，
    这样子类和远程流式提取（remote_ota_fetch.py）能共用同一套解析代码。
    """

    manifest: Dict[str, Any]
    data_start: int
    version: int
    manifest_size: int
    sig_size: int

    # -- manifest ---------------------------------------------------------
    def _parse_manifest(self, blob: bytes) -> Dict[str, Any]:
        fields = parse_message(blob)
        partitions: Dict[str, Dict[str, Any]] = {}
        minor_version = None
        for field, wire, val in fields:
            if wire != 2:
                if field == 12 and wire == 0:
                    minor_version = val
                continue
            sub = try_parse_message(val)
            if sub is None:
                continue
            part = self._as_partition(sub)
            if part:
                partitions[part["name"]] = part
            for f2, w2, v2 in sub:
                if f2 == 12 and w2 == 0:
                    minor_version = v2
        return {"minor_version": minor_version, "partitions": partitions}

    def _as_partition(self, sub: List[Tuple[int, int, Any]]) -> Optional[Dict[str, Any]]:
        name = None
        ops: List[Dict[str, Any]] = []
        part_size = None
        hash_hex = None
        for f, w, v in sub:
            if f == 1 and w == 2 and is_printable_name(v):
                name = v.decode("ascii")
            elif f == 3 and w == 0:
                part_size = v
            elif f == 4 and w == 2 and len(v) == 32:
                hash_hex = v.hex()
            elif f == 8 and w == 2:
                op = self._as_operation(v)
                if op:
                    ops.append(op)
        if not name or not ops:
            return None
        # 分区大小也可能只在 new_partition_info（field 7）里
        if part_size is None:
            for f, w, v in sub:
                if f == 7 and w == 2:
                    inner = try_parse_message(v) or []
                    for f2, w2, v2 in inner:
                        if f2 == 1 and w2 == 0:
                            part_size = v2
        return {"name": name, "size": part_size, "hash_sha256": hash_hex,
                "operations": ops}

    def _as_operation(self, blob: bytes) -> Optional[Dict[str, Any]]:
        try:
            sub = parse_message(blob)
        except ProtoError:
            return None
        op_type = None
        data_offset = 0
        data_length = 0
        dst: List[Tuple[int, int]] = []
        for f, w, v in sub:
            if f == 1 and w == 0:
                op_type = v
            elif f == 2 and w == 0:
                data_offset = v
            elif f == 3 and w == 0:
                data_length = v
            elif f == 6 and w == 2:
                ext = try_parse_message(v) or []
                start = num = None
                for f2, w2, v2 in ext:
                    if f2 == 1 and w2 == 0:
                        start = v2
                    elif f2 == 2 and w2 == 0:
                        num = v2
                if start is not None and num is not None:
                    dst.append((start, num))
        if op_type is None:
            return None
        return {"type": op_type, "data_offset": data_offset,
                "data_length": data_length, "dst_extents": dst}

    # -- 查询 / 提取 ------------------------------------------------------
    @property
    def partitions(self) -> Dict[str, Dict[str, Any]]:
        return self.manifest["partitions"]

    def summary(self) -> List[Dict[str, Any]]:
        out = []
        for name, part in sorted(self.partitions.items(),
                                 key=lambda kv: -sum(n for _, n in
                                                     (op["dst_extents"][0] if op["dst_extents"] else (0, 0)
                                                      for op in kv[1]["operations"]))):
            kinds = sorted({OP_NAMES.get(op["type"], str(op["type"])) for op in part["operations"]})
            size = part["size"]
            if size is None:
                end = 0
                for op in part["operations"]:
                    for start, num in op["dst_extents"]:
                        end = max(end, (start + num) * BLOCK_SIZE)
                size = end
            out.append({"name": name, "size": size, "encode": kinds,
                        "operations": len(part["operations"])})
        return out

    def _read_data(self, offset: int, length: int) -> bytes:
        raise NotImplementedError

    def extract(self, name: str, out_path: str) -> Dict[str, Any]:
        part = self.partitions.get(name)
        if not part:
            raise KeyError("payload 中没有分区 %r；可用: %s" %
                           (name, ", ".join(sorted(self.partitions))))
        end = 0
        for op in part["operations"]:
            for start, num in op["dst_extents"]:
                end = max(end, (start + num) * BLOCK_SIZE)
        # 分区大小是权威值；extent 覆盖范围可能因稀疏布局略小于它
        total = max(end, part["size"] or 0)
        buf = bytearray(total)

        for idx, op in enumerate(part["operations"]):
            kind = op["type"]
            if kind == OP_ZERO:
                continue
            if kind == OP_REPLACE:
                raw = self._read_data(op["data_offset"], op["data_length"])
                source: bytes = raw
            elif kind == OP_REPLACE_XZ:
                import lzma
                source = lzma.decompress(self._read_data(op["data_offset"], op["data_length"]))
            elif kind == OP_REPLACE_BZ:
                import bz2
                source = bz2.decompress(self._read_data(op["data_offset"], op["data_length"]))
            else:
                raise RuntimeError(
                    "分区 %s 的第 %d 个操作是 %s，属于增量 OTA（需要旧系统镜像参与还原），"
                    "无法直接解出完整镜像。请改用全量包（全量包所有数据操作都应为 REPLACE）。"
                    % (name, idx, OP_NAMES.get(kind, kind)))

            pos = 0
            for start, num in op["dst_extents"]:
                length = num * BLOCK_SIZE
                chunk = source[pos:pos + length]
                if len(chunk) < length:
                    raise IOError("extent 数据不足")
                off = start * BLOCK_SIZE
                buf[off:off + length] = chunk
                pos += length

        data = bytes(buf)
        with open(out_path, "wb") as f:
            f.write(data)
        return {"partition": name, "extracted_bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest()}


class Payload(PayloadBase):
    """本地 payload.bin（OTA 包内的主数据文件）。"""

    def __init__(self, path: str):
        self.path = path
        self.size = os.path.getsize(path)
        with open(path, "rb") as f:
            magic = f.read(4)
            if magic != PAYLOAD_MAGIC:
                raise ValueError(
                    "不是 payload.bin（magic=%r，应为 b'CrAU'）。"
                    "若是 OPPO ozip/加密包，需先用官方工具解包。" % magic)
            version = struct.unpack("<Q", f.read(8))[0]
            manifest_size = struct.unpack("<Q", f.read(8))[0]
            sig_size = 0
            if version >= 2:
                sig_size = struct.unpack("<I", f.read(4))[0]
            self.version = version
            self.header_size = 4 + 8 + 8 + (4 if version >= 2 else 0)
            manifest_blob = f.read(manifest_size)
        self.sig_size = sig_size
        self.manifest_size = manifest_size
        self.data_start = self.header_size + manifest_size + sig_size
        self.manifest = self._parse_manifest(manifest_blob)

    def _read_data(self, offset: int, length: int) -> bytes:
        with open(self.path, "rb") as f:
            f.seek(self.data_start + offset)
            data = f.read(length)
        if len(data) != length:
            raise IOError("数据段截断（可能在下载未完成）")
        return data


# --------------------------------------------------------------------------
# boot.img
# --------------------------------------------------------------------------

def parse_boot_image(data: bytes) -> Dict[str, Any]:
    if data[:8] != BOOT_MAGIC:
        raise ValueError("不是 Android boot image（magic 不是 ANDROID!）")
    info: Dict[str, Any] = {"magic": "ANDROID!"}
    # v3/v4 的 header_version 在偏移 40；v0~v2 的 page_size 在 36、版本在 40 之外
    page_size = struct.unpack("<I", data[36:40])[0]
    header_version = struct.unpack("<I", data[40:44])[0]
    kernel_size = struct.unpack("<I", data[8:12])[0]
    # v3/v4 头：kernel_size @8、ramdisk_size @12；v0~v2：kernel @8、ramdisk @16
    ramdisk_size = struct.unpack("<I", data[12:16] if header_version >= 3 else data[16:20])[0]
    info.update({"header_version": header_version, "kernel_size": kernel_size,
                 "ramdisk_size": ramdisk_size})

    if header_version >= 3:
        header_size = struct.unpack("<I", data[20:24])[0] or 4096
        kernel_off = header_size
        info["header_size"] = header_size
        info["page_size"] = 4096
    else:
        if page_size not in (2048, 4096, 8192, 16384, 65536):
            page_size = 4096  # 部分厂商头不规范，按 4096 兜底
        kernel_off = page_size
        info["page_size"] = page_size

    kernel = data[kernel_off:kernel_off + kernel_size]
    info["kernel"] = kernel
    ramdisk = data[kernel_off + _align(kernel_size, info["page_size"]):][:ramdisk_size]
    info["ramdisk"] = ramdisk
    return info


def _align(value: int, align: int) -> int:
    if align <= 0:
        return value
    return (value + align - 1) // align * align


def find_version_strings(blob: bytes, needle: bytes = b"Linux version ") -> List[str]:
    out: List[str] = []
    start = 0
    while True:
        idx = blob.find(needle, start)
        if idx < 0:
            break
        end = idx
        while end < len(blob) and 0x20 <= blob[end] <= 0x7E:
            end += 1
        text = blob[idx:end].decode("ascii", "replace")
        if text not in out:
            out.append(text)
        start = idx + 1
        if len(out) > 8:
            break
    return out


def find_vermagic(kernel: bytes) -> Optional[str]:
    """在 Image 里找 vermagic 字符串（模块加载时会逐字符比对）。"""
    needle = b"vermagic="
    start = 0
    for _ in range(8):
        idx = kernel.find(needle, start)
        if idx < 0:
            return None
        end = idx + len(needle)
        while end < len(kernel) and 0x20 <= kernel[end] <= 0x7E:
            end += 1
        text = kernel[idx + len(needle):end].decode("ascii", "replace").strip()
        # vermagic 形如 "5.4.233-qgki-22709-g578111018ad8 SMP preempt mod_unload modversions aarch64"
        if text.count(" ") >= 3 and any(ch.isdigit() for ch in text):
            return text
        start = idx + 1
    return None


def extract_ikconfig(kernel: bytes) -> Optional[str]:
    idx = kernel.find(b"IKCFG_ST")
    if idx < 0:
        return None
    gz = kernel.find(b"\x1f\x8b\x08", idx, idx + 64)
    if gz < 0:
        return None
    try:
        raw = gzip.GzipFile(fileobj=io.BytesIO(kernel[gz:])).read()
    except Exception:  # 截断的 gzip 也尽量给出已解压部分
        try:
            d = __import__("zlib").decompressobj(31)
            raw = d.decompress(kernel[gz:])
        except Exception:
            return None
    end = raw.find(b"IKCFG_ED")
    if end >= 0:
        raw = raw[:end]
    return raw.decode("utf-8", "replace")


# --------------------------------------------------------------------------
# 输入分发
# --------------------------------------------------------------------------

def open_input(path: str, tmpdir: str, partition: str) -> Tuple[str, Optional[Payload], Optional[str]]:
    """返回 (kind, payload, boot_image_path)。"""
    with open(path, "rb") as f:
        head = f.read(8)

    if head[:4] == PAYLOAD_MAGIC:
        return "payload", Payload(path), None

    if head == BOOT_MAGIC:
        return "boot", None, path

    if head[:4] == ELF_MAGIC:
        return "elf", None, path

    if head[:2] == b"PK":
        with zipfile.ZipFile(path) as zf:
            names = zf.namelist()
            payload_name = next((n for n in names if n.endswith("payload.bin")), None)
            if payload_name:
                dest = os.path.join(tmpdir, "payload.bin")
                _extract_from_zip(zf, payload_name, dest)
                return "payload", Payload(dest), None
            boot_name = next((n for n in names if n.rsplit("/", 1)[-1] in
                              ("boot.img", "%s.img" % partition)), None)
            if boot_name:
                dest = os.path.join(tmpdir, os.path.basename(boot_name))
                _extract_from_zip(zf, boot_name, dest)
                return "boot", None, dest
            raise ValueError(
                "zip 内没有 payload.bin 或 boot.img；条目示例: %s"
                % ", ".join(names[:20]))

    raise ValueError("无法识别的输入格式（magic=%r）。若是 OPPO ozip 加密包，请先用官方工具解包。"
                     % head[:4])


def _extract_from_zip(zf: zipfile.ZipFile, name: str, dest: str) -> None:
    with zf.open(name) as src, open(dest, "wb") as dst:
        while True:
            chunk = src.read(1 << 20)
            if not chunk:
                break
            dst.write(chunk)


# --------------------------------------------------------------------------
# 报告
# --------------------------------------------------------------------------

CHECKLIST = [
    {"id": "vermagic", "why": "kernelsu.ko / ghostlock54 模块加载必须与之逐字符一致",
     "how": "boot.img 内 kernel 解压后搜索 'vermagic=' 或读 include/generated/utsrelease.h"},
    {"id": "linux_banner", "why": "确认 uname -r 与设备完全一致",
     "how": "boot.img kernel 段内搜索 'Linux version '"},
    {"id": "ikconfig", "why": "核对 CONFIG_ 项（KALLSYMS / KASLR / MODULE_SIG / CFI / STACKPROTECTOR）",
     "how": "kernel 段内 IKCFG_ST 后的 gzip 数据"},
    {"id": "text_base", "why": "KASLR 泄漏后计算内核基址",
     "how": "vmlinux-to-elf 解析 _text 虚拟地址，或 /proc/kallsyms（需可读）"},
    {"id": "symbol_offsets", "why": "init_task / init_cred / selinux_state / __log_buf / futex_wait_requeue_pi",
     "how": "vmlinux-to-elf 恢复符号；无符号时用 ksymtab + kcrctab 反查"},
    {"id": "struct_offsets", "why": "task->cred / real_cred / cred->uid / task->seccomp",
     "how": "按 5.4.233 源码 + 编译器配置生成 pahole/BTF 或手工推导"},
    {"id": "module_symvers", "why": "finit_module 时内核会校验导出符号 CRC",
     "how": "从 ksymtab 与 kcrctab 段重建 Module.symvers（参考 mksymvers_k11.py）"},
    {"id": "futex_geometry", "why": "CVE-2026-43499 的栈泄漏与 stamp 偏移",
     "how": "按 boot.img 的编译配置（CFI/SCS/stackprotector）实测标定"},
    {"id": "page_size", "why": "页大小影响 extent 与内存布局",
     "how": "设备端 getconf PAGE_SIZE；本机通常 4096"},
]


def build_profile(kind: str, payload: Optional[Payload], boot_path: Optional[str],
                  extracted: Optional[Dict[str, Any]], expect_kernel: Optional[str]) -> Dict[str, Any]:
    profile: Dict[str, Any] = {"source_kind": kind}
    if payload is not None:
        profile["payload"] = {
            "version": payload.version,
            "minor_version": payload.manifest.get("minor_version"),
            "manifest_size": payload.manifest_size,
            "data_start": payload.data_start,
            "partitions": payload.summary(),
        }
    if extracted:
        profile["extracted"] = extracted

    if boot_path:
        with open(boot_path, "rb") as f:
            blob = f.read()
        profile["input_sha256"] = hashlib.sha256(blob).hexdigest()
        profile["input_bytes"] = len(blob)
        try:
            boot = parse_boot_image(blob)
            kernel = boot.pop("kernel")
            ramdisk = boot.pop("ramdisk")
            profile["boot_image"] = boot
            profile["kernel_sha256"] = hashlib.sha256(kernel).hexdigest()
            profile["kernel_bytes"] = len(kernel)
            profile["ramdisk_bytes"] = len(ramdisk)
            profile["kernel_version_strings"] = find_version_strings(kernel)
            if not profile["kernel_version_strings"]:
                # 内核可能是压缩的（vmlinux.gz / Image.lz4）
                for magic, name in ((b"\x1f\x8b\x08", "gzip"),
                                    (b"\x04\x22\x4d\x18", "lz4"),
                                    (b"BZh", "bzip2"),
                                    (b"\xfd7zXZ", "xz")):
                    if kernel.find(magic, 0, 4096) >= 0:
                        profile["kernel_compression"] = name
                        break
            vermagic = find_vermagic(kernel)
            if vermagic:
                profile["vermagic"] = vermagic
            ikconfig = extract_ikconfig(kernel)
            profile["_ikconfig_text"] = ikconfig  # 由调用方写出后删除
            if ikconfig:
                profile["ikconfig_bytes"] = len(ikconfig)
                profile["ikconfig_sha256"] = hashlib.sha256(ikconfig.encode()).hexdigest()
                interesting = ("CONFIG_RANDOMIZE_BASE", "CONFIG_KALLSYMS",
                               "CONFIG_MODULE_SIG", "CONFIG_CFI_CLANG",
                               "CONFIG_STACKPROTECTOR", "CONFIG_SHADOW_CALL_STACK",
                               "CONFIG_PAGE_SIZE", "CONFIG_ARM64_4K_PAGES",
                               "CONFIG_MODVERSIONS", "CONFIG_SECURITY_SELINUX")
                profile["ikconfig_subset"] = {
                    k: v for k, v in
                    (line.split("=", 1) for line in ikconfig.splitlines()
                     if "=" in line and not line.startswith("#"))
                    if k in interesting
                }
        except ValueError:
            if blob[:4] == ELF_MAGIC:
                profile["vmlinux"] = {"bytes": len(blob),
                                      "kernel_version_strings": find_version_strings(blob)}

    got = None
    for s in profile.get("kernel_version_strings", []):
        after = s.split("Linux version ", 1)[-1]
        got = after.split(" ", 1)[0]
        break
    if got:
        profile["kernel_release"] = got
    if expect_kernel:
        profile["expect_kernel"] = expect_kernel
        hits = [s for s in profile.get("kernel_version_strings", [])
                if expect_kernel in s]
        profile["kernel_match"] = bool(hits)
    return profile


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="从 OTA / boot.img 提取分区并生成 Help Root 适配标定清单")
    ap.add_argument("--input", required=True, help="OTA zip / payload.bin / boot.img / vmlinux")
    ap.add_argument("--partition", default="boot", help="要提取的分区名（默认 boot）")
    ap.add_argument("--boot-out", help="提取出的镜像保存路径")
    ap.add_argument("--out", help="检查报告 profile.json 保存路径")
    ap.add_argument("--expect-kernel", default="5.4.233-qgki-22709-g578111018ad8",
                    help="期望的内核串（默认本机 PGIM10 的串）")
    ap.add_argument("--list", action="store_true", help="只列出 payload 内分区")
    args = ap.parse_args(argv)

    with tempfile.TemporaryDirectory() as tmpdir:
        try:
            kind, payload, boot_path = open_input(args.input, tmpdir, args.partition)
        except (ValueError, KeyError, OSError, RuntimeError, zipfile.BadZipFile) as exc:
            print("错误：%s" % exc, file=sys.stderr)
            return 2

        if args.list:
            if payload is None:
                print("输入不是 payload.bin（kind=%s），无需列出分区" % kind)
                return 0
            print("%-24s %14s  %-28s %s" % ("分区", "字节", "操作", "操作数"))
            for item in payload.summary():
                print("%-24s %14d  %-28s %d" % (
                    item["name"], item["size"], ",".join(item["encode"]), item["operations"]))
            return 0

        extracted = None
        out_boot = args.boot_out
        if payload is not None:
            if out_boot is None:
                out_boot = "%s.img" % args.partition
            try:
                extracted = payload.extract(args.partition, out_boot)
            except (KeyError, RuntimeError, IOError) as exc:
                print("错误：%s" % exc, file=sys.stderr)
                return 3
            print("已提取 %s -> %s (%d 字节)" % (args.partition, out_boot, extracted["extracted_bytes"]))
            boot_path = out_boot
        elif boot_path and kind == "boot" and out_boot and os.path.abspath(out_boot) != os.path.abspath(boot_path):
            with open(boot_path, "rb") as src, open(out_boot, "wb") as dst:
                dst.write(src.read())
            boot_path = out_boot

        profile = build_profile(kind, payload, boot_path, extracted, args.expect_kernel)
        profile["adaptation_checklist"] = CHECKLIST

        if profile.get("kernel_release"):
            print("内核版本串 : %s" % profile["kernel_release"])
        if "kernel_match" in profile:
            print("与本机匹配 : %s" % ("是 ✅" if profile["kernel_match"] else "否 ❌（不要用这个包做配置）"))
        if "kernel_sha256" in profile:
            print("kernel SHA256: %s" % profile["kernel_sha256"])

        text = json.dumps(profile, indent=2, ensure_ascii=False)
        if args.out:
            with open(args.out, "w", encoding="utf-8") as f:
                f.write(text + "\n")
            print("报告已写入 %s" % args.out)
        else:
            print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
