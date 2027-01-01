#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""只下载「需要的那几十 MB」：从远端 OTA 直链里流式抽取 boot / init_boot 镜像。

原理：官方 OTA 里的 payload.bin 通常以「存储(STORED)」方式放在 zip 中，因此只需要
几次 HTTP Range 请求，就能把 boot 分区拼回来（大约 100 MB 以内），不必整包下载。

两条定位路线：
  A. 标准 zip：读尾部 EOCD / ZIP64 → 中央目录 → payload.bin 的偏移与大小
  B. 兜底扫描（--find-payload 或 zip 结构异常时）：在文件头部窗口里扫 "CrAU" 魔数，
     校验 payload 头部与 manifest，直接定位 payload 起点
     （OPPO 的 component-ota 包尾部常带自身签名/加密尾，EOCD 不一定好解析）

依赖：仅标准库（同目录 extract_boot_profile.py 复用 protobuf / boot.img 解析）。

用法：
  python3 remote_ota_fetch.py --url <OTA直链> --partition boot \
      --boot-out boot.img --out profile.json \
      --expect-kernel 5.4.233-qgki-22709-g578111018ad8

  # 只探针：文件大小、zip 条目、payload 分区与操作类型
  python3 remote_ota_fetch.py --url <OTA直链> --list-only

  # 强制走头部扫描（不管 zip 结构是否可解析）
  python3 remote_ota_fetch.py --url <OTA直链> --find-payload --list-only
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import struct
import sys
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from extract_boot_profile import (  # noqa: E402
    BLOCK_SIZE,
    CHECKLIST,
    OP_NAMES,
    PAYLOAD_MAGIC,
    PayloadBase,
    build_profile,
    parse_boot_image,
)

USER_AGENT = ("Mozilla/5.0 (Linux; Android 13; PGIM10) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36")


class RangeUnsupported(RuntimeError):
    pass


# --------------------------------------------------------------------------
# HTTP Range
# --------------------------------------------------------------------------

class RangeReader:
    """带重试的最小 HTTP Range 读取器。"""

    def __init__(self, url: str, retries: int = 4, timeout: int = 120, verbose: bool = True):
        self.url = url
        self.retries = retries
        self.timeout = timeout
        self.verbose = verbose
        self._size: Optional[int] = None
        self.bytes_downloaded = 0
        self.requests = 0

    def _request(self, headers: Dict[str, str], method: str = "GET") -> Any:
        req = urllib.request.Request(self.url, headers=headers, method=method)
        return urllib.request.urlopen(req, timeout=self.timeout)

    def size(self) -> int:
        if self._size is not None:
            return self._size
        last_err: Optional[Exception] = None
        for attempt in range(self.retries):
            try:
                self.requests += 1
                with self._request({"Range": "bytes=0-0", "User-Agent": USER_AGENT}) as resp:
                    cr = resp.headers.get("Content-Range")
                    if cr and "/" in cr:
                        total = cr.rsplit("/", 1)[1].strip()
                        if total.isdigit():
                            self._size = int(total)
                            resp.read(1)
                            self.bytes_downloaded += 1
                            return self._size
                    length = resp.headers.get("Content-Length")
                    if resp.status == 200 and length and length.isdigit():
                        self._size = int(length)
                        if self.verbose:
                            print("警告：服务器不支持 Range（返回 200），只能整包下载", file=sys.stderr)
                        return self._size
                raise RangeUnsupported("无法从 Content-Range 得知文件大小")
            except (urllib.error.URLError, urllib.error.HTTPError, OSError) as exc:
                last_err = exc
                time.sleep(2 * (attempt + 1))
        raise RuntimeError("探测文件大小失败：%s" % last_err)

    def read(self, offset: int, length: int) -> bytes:
        if length <= 0:
            return b""
        total = self.size()
        offset = max(0, min(offset, total))
        length = min(length, total - offset)
        if length <= 0:
            return b""
        last_err: Optional[Exception] = None
        for attempt in range(self.retries):
            try:
                self.requests += 1
                with self._request({
                    "Range": "bytes=%d-%d" % (offset, offset + length - 1),
                    "User-Agent": USER_AGENT,
                    "Accept": "*/*",
                }) as resp:
                    if resp.status == 206:
                        body = resp.read()
                    elif resp.status == 200:
                        if offset > 0:
                            raise RangeUnsupported(
                                "服务器不支持 Range（200），无法只取尾部/局部数据")
                        body = resp.read(length)
                    else:
                        raise IOError("HTTP %s" % resp.status)
                if len(body) != length:
                    if len(body) > length:
                        body = body[:length]
                    else:
                        raise IOError("读取长度不足：%d/%d" % (len(body), length))
                self.bytes_downloaded += len(body)
                return body
            except RangeUnsupported:
                raise
            except (urllib.error.URLError, urllib.error.HTTPError, OSError, IOError) as exc:
                last_err = exc
                time.sleep(2 * (attempt + 1))
        raise RuntimeError("Range 请求失败（offset=%d len=%d）：%s" % (offset, length, last_err))


# --------------------------------------------------------------------------
# zip：只读中央目录 + 单个条目
# --------------------------------------------------------------------------

class ZipEntry:
    __slots__ = ("name", "method", "csize", "usize", "lho")

    def __init__(self, name: str, method: int, csize: int, usize: int, lho: int):
        self.name = name
        self.method = method
        self.csize = csize
        self.usize = usize
        self.lho = lho

    def as_dict(self) -> Dict[str, Any]:
        return {"name": self.name, "method": self.method,
                "compressed": self.csize, "uncompressed": self.usize,
                "local_header_offset": self.lho}


def _u16(b: bytes, off: int) -> int:
    return struct.unpack_from("<H", b, off)[0]


def _u32(b: bytes, off: int) -> int:
    return struct.unpack_from("<I", b, off)[0]


def _u64(b: bytes, off: int) -> int:
    return struct.unpack_from("<Q", b, off)[0]


def read_central_directory(rr: RangeReader, tail: int = 1 << 20) -> Tuple[List[ZipEntry], Dict[str, Any]]:
    total = rr.size()
    tail_len = min(total, tail)
    blob = rr.read(total - tail_len, tail_len)
    base_of_tail = total - tail_len

    idx = blob.rfind(b"PK\x05\x06")
    if idx < 0:
        raise ValueError("尾部 %d 字节内没有 zip EOCD 签名（OPPO 的包常带加密尾，可改用 --find-payload）"
                         % tail_len)
    eocd_off = base_of_tail + idx
    cd_size = _u32(blob, idx + 12)
    cd_offset = _u32(blob, idx + 16)
    entries = _u16(blob, idx + 10)
    info: Dict[str, Any] = {"eocd_offset": eocd_off, "zip64": False}

    if entries == 0xFFFF or cd_size == 0xFFFFFFFF or cd_offset == 0xFFFFFFFF:
        loc = blob.rfind(b"PK\x06\x07", 0, idx)
        z64_off = None
        if loc >= 0:
            z64_off = _u64(blob, loc + 8)
        elif eocd_off >= 20:
            guard = rr.read(eocd_off - 20, 20)
            if guard[:4] == b"PK\x06\x07":
                z64_off = _u64(guard, 8)
        if z64_off is None:
            raise ValueError("声明为 ZIP64 但找不到 ZIP64 定位器")
        z64 = rr.read(z64_off, 56)
        if z64[:4] != b"PK\x06\x06":
            raise ValueError("ZIP64 EOCD 签名不符")
        cd_size = _u64(z64, 40)
        cd_offset = _u64(z64, 48)
        entries = _u64(z64, 32)
        info["zip64"] = True

    info.update({"cd_offset": cd_offset, "cd_size": cd_size, "entries": entries,
                 "file_size": total})

    cd = rr.read(cd_offset, cd_size)
    out: List[ZipEntry] = []
    pos = 0
    while pos + 46 <= len(cd) and cd[pos:pos + 4] == b"PK\x01\x02":
        method = _u16(cd, pos + 10)
        csize = _u32(cd, pos + 20)
        usize = _u32(cd, pos + 24)
        nlen = _u16(cd, pos + 28)
        elen = _u16(cd, pos + 30)
        clen = _u16(cd, pos + 32)
        lho = _u32(cd, pos + 42)
        name = cd[pos + 46:pos + 46 + nlen].decode("utf-8", "replace")
        extra = cd[pos + 46 + nlen:pos + 46 + nlen + elen]
        ep = 0
        while ep + 4 <= len(extra):
            tag = _u16(extra, ep)
            size = _u16(extra, ep + 2)
            if tag == 0x0001:
                body = extra[ep + 4:ep + 4 + size]
                bp = 0
                if usize == 0xFFFFFFFF and bp + 8 <= len(body):
                    usize = _u64(body, bp); bp += 8
                if csize == 0xFFFFFFFF and bp + 8 <= len(body):
                    csize = _u64(body, bp); bp += 8
                if lho == 0xFFFFFFFF and bp + 8 <= len(body):
                    lho = _u64(body, bp); bp += 8
            ep += 4 + size
        out.append(ZipEntry(name, method, csize, usize, lho))
        pos += 46 + nlen + elen + clen
    return out, info


def entry_data_start(rr: RangeReader, entry: ZipEntry) -> int:
    lh = rr.read(entry.lho, 30)
    if lh[:4] != b"PK\x03\x04":
        raise ValueError("条目 %s 的本地头签名不符" % entry.name)
    nlen = _u16(lh, 26)
    elen = _u16(lh, 28)
    return entry.lho + 30 + nlen + elen


# --------------------------------------------------------------------------
# 远端 payload
# --------------------------------------------------------------------------

class RemotePayload(PayloadBase):
    """把远端 payload.bin 当成本地文件用（通过 Range 读取）。

    注意：OPPO/一加（allawn）的 component-ota 包里，payload 头部是**大端**的
    （标准 AOSP 是小端），所以这里显式记录 endian，由 open_remote_payload 探测。
    """

    def __init__(self, rr: RangeReader, base: int, version: int, manifest_size: int,
                 sig_size: int, endian: str = "<"):
        self.rr = rr
        self.base = base
        self.endian = endian
        self.version = version
        self.manifest_size = manifest_size
        self.sig_size = sig_size
        self.header_size = 24 if version >= 2 else 20
        if not (0 < manifest_size <= (64 << 20)):
            raise ValueError("manifest 大小异常：%d" % manifest_size)
        manifest = rr.read(base + self.header_size, manifest_size)
        self.data_start = base + self.header_size + manifest_size + sig_size
        self.manifest = self._parse_manifest(manifest)
        if not self.manifest["partitions"]:
            raise ValueError("manifest 里没有解析出任何分区")

    def _read_data(self, offset: int, length: int) -> bytes:
        return self.rr.read(self.data_start + offset, length)

    def probe_partition_head(self, partition: str = "boot", n: int = 8) -> bytes:
        """取某个分区第一条数据的最前面几个字节，用于验证 data_start 猜得对不对。"""
        part = self.partitions.get(partition)
        if not part:
            return b""
        for op in part["operations"]:
            if op["data_length"] and op["type"] in (0, 1, 8):
                return self._read_data(op["data_offset"], n)
        return b""


def open_remote_payload(rr: RangeReader, base: int, verbose: bool = True) -> RemotePayload:
    """探测 payload 头部（小端/大端 + 签名长度），返回可用的 RemotePayload。

    判定顺序：manifest 能解析出分区 → 该分区的数据开头看起来像 boot 镜像
    （"ANDROID!" 魔数）；这样即使头部字节序或 sig_size 有差异也能自愈。
    """
    head = rr.read(base, 32)
    if head[:4] != PAYLOAD_MAGIC:
        raise ValueError("远端 payload 的 magic 不是 CrAU（拿到 %r）" % head[:4])

    candidates = []
    for endian in ("<", ">"):
        version = struct.unpack_from(endian + "Q", head, 4)[0]
        msize = struct.unpack_from(endian + "Q", head, 12)[0]
        if version > 16 or not (0 < msize <= (64 << 20)):
            continue
        sig_options: List[int] = [0]
        if version >= 2:
            sig_be = struct.unpack_from(">I", head, 20)[0]
            sig_le = struct.unpack_from("<I", head, 20)[0]
            # 大端头部优先试大端签名长度，再试小端
            sig_options = ([sig_be, sig_le, 0] if endian == ">" else [sig_le, sig_be, 0])
        for sig in sig_options:
            if sig > (1 << 20):
                continue
            candidates.append((endian, version, msize, sig))

    errors: List[str] = []
    best: Optional[RemotePayload] = None
    for endian, version, msize, sig in candidates:
        try:
            payload = RemotePayload(rr, base, version, msize, sig, endian)
        except Exception as exc:  # noqa: BLE001
            errors.append("%s v=%d m=%d sig=%d: %s" % (endian, version, msize, sig, exc))
            continue
        head_bytes = payload.probe_partition_head("boot", 8)
        looks_boot = head_bytes[:8] == b"ANDROID!"
        if verbose:
            print("  候选：endian=%s version=%d manifest=%d sig=%d → 分区 %d 个，"
                  "boot 数据开头=%r%s"
                  % (endian, version, msize, sig, len(payload.partitions),
                     head_bytes[:8], "（命中）" if looks_boot else ""))
        if looks_boot:
            return payload
        if best is None:
            best = payload
    if best is not None:
        return best
    raise ValueError("无法解析 payload 头部（尝试 %d 种组合）：%s"
                     % (len(candidates), errors[:4]))


def find_payload_by_scan(rr: RangeReader, windows: List[int], verbose: bool = True) -> Tuple[RemotePayload, int]:
    """在文件头部窗口里扫 CrAU，逐个校验，返回可用的 payload。"""
    total = rr.size()
    last_err: Optional[Exception] = None
    for window in windows:
        window = min(window, total)
        if verbose:
            print("扫描前 %.1f MB 找 payload 起点…" % (window / 1048576))
        blob = rr.read(0, window)
        pos = 0
        while True:
            idx = blob.find(PAYLOAD_MAGIC, pos)
            if idx < 0:
                break
            pos = idx + 1
            try:
                payload = open_remote_payload(rr, idx, verbose=verbose)
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                continue
            if verbose:
                print("在偏移 %d 找到合法 payload（version=%d, manifest=%d 字节, 分区 %d 个）"
                      % (idx, payload.version, payload.manifest_size,
                         len(payload.partitions)))
            return payload, idx
        if window >= total:
            break
    raise ValueError("扫描头部 %s 字节未找到合法 payload（最后一次错误：%s）"
                     % (windows, last_err))


# --------------------------------------------------------------------------
# 主流程
# --------------------------------------------------------------------------

def pick_entry(entries: List[ZipEntry], wanted: List[str]) -> Optional[ZipEntry]:
    by_name = {e.name.rsplit("/", 1)[-1]: e for e in entries}
    for w in wanted:
        if w in by_name:
            return by_name[w]
    return None


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="从远端 OTA 直链流式抽取 boot 分区")
    ap.add_argument("--url", required=True)
    ap.add_argument("--partition", default="boot")
    ap.add_argument("--boot-out", default="boot.img")
    ap.add_argument("--out", default="profile.json")
    ap.add_argument("--ikconfig-out", default=None,
                    help="把内核 IKCONFIG 解出的 .config 写到这里（移植/编译模块时要用）")
    ap.add_argument("--expect-kernel", default="5.4.233-qgki-22709-g578111018ad8")
    ap.add_argument("--list-only", action="store_true")
    ap.add_argument("--find-payload", action="store_true",
                    help="跳过 zip 解析，直接在文件头部扫描 payload 起点")
    ap.add_argument("--tail-window", type=int, default=1 << 20)
    ap.add_argument("--scan-windows", default="8388608,33554432,67108864",
                    help="头部扫描窗口（字节，逗号分隔，从小到大）")
    args = ap.parse_args(argv)

    rr = RangeReader(args.url)
    report: Dict[str, Any] = {"url": args.url}

    try:
        total = rr.size()
    except Exception as exc:  # noqa: BLE001
        print("错误：无法访问该直链：%s" % exc, file=sys.stderr)
        return 2
    print("远端文件大小：%s 字节（%.2f GiB）" % (total, total / (1024 ** 3)))
    report["remote_size"] = total

    entries: List[ZipEntry] = []
    zip_error: Optional[str] = None
    if not args.find_payload:
        try:
            entries, zipinfo = read_central_directory(rr, args.tail_window)
            report["zip"] = zipinfo
            report["entries"] = [e.as_dict() for e in entries[:300]]
            print("zip 条目数：%d（zip64=%s，中央目录 %d 字节 @ %d）"
                  % (zipinfo["entries"], zipinfo["zip64"], zipinfo["cd_size"], zipinfo["cd_offset"]))
            for e in entries[:40]:
                print("  %-46s method=%d  %10d -> %10d" % (e.name, e.method, e.csize, e.usize))
            if len(entries) > 40:
                print("  ... 其余 %d 项省略" % (len(entries) - 40))
        except Exception as exc:  # noqa: BLE001
            zip_error = str(exc)
            report["zip_error"] = zip_error
            print("zip 解析未成功：%s（将改用头部扫描）" % zip_error, file=sys.stderr)

    # ---- 定位 payload ----
    payload: Optional[RemotePayload] = None
    payload_base: Optional[int] = None

    payload_entry = pick_entry(entries, ["payload.bin"]) if entries else None
    if payload_entry is not None and payload_entry.method == 0:
        try:
            base = entry_data_start(rr, payload_entry)
            print("payload.bin 数据起点：%d（来自 zip 中央目录），探测头部字节序：" % base)
            payload = open_remote_payload(rr, base)
            payload_base = base
            print("  采用：endian=%s manifest=%d sig=%d data_start=%d（%s）"
                  % (payload.endian, payload.manifest_size, payload.sig_size,
                     payload.data_start,
                     "大端头部，OPPO 自家变体" if payload.endian == ">" else "标准小端"))
        except Exception as exc:  # noqa: BLE001
            print("按 zip 偏移读取 payload 失败：%s（改用扫描）" % exc, file=sys.stderr)
            payload = None
    elif payload_entry is not None:
        msg = "zip 里的 payload.bin 是压缩存储（method=%d），无法局部解压" % payload_entry.method
        report["payload_error"] = msg
        print("错误：%s" % msg, file=sys.stderr)

    boot_entry = pick_entry(entries, ["%s.img" % args.partition, "boot.img"]) if entries else None

    if payload is None:
        windows = [int(x) for x in args.scan_windows.split(",") if x.strip()]
        try:
            payload, payload_base = find_payload_by_scan(rr, windows)
        except Exception as exc:  # noqa: BLE001
            print("错误：%s" % exc, file=sys.stderr)
            if boot_entry is not None and boot_entry.method == 0:
                # 退化方案：zip 里直接就有 boot.img
                base = entry_data_start(rr, boot_entry)
                data = rr.read(base, boot_entry.usize)
                with open(args.boot_out, "wb") as f:
                    f.write(data)
                print("已直接从 zip 取出 %s -> %s（%d 字节）"
                      % (boot_entry.name, args.boot_out, len(data)))
                return 0
            report["error"] = str(exc)
            with open(args.out, "w", encoding="utf-8") as f:
                json.dump(report, f, ensure_ascii=False, indent=2)
                f.write("\n")
            return 6

    if payload_base is not None:
        report["payload_base"] = payload_base
    report["payload"] = {
        "version": payload.version,
        "endian": payload.endian,
        "manifest_size": payload.manifest_size,
        "sig_size": payload.sig_size,
        "data_start": payload.data_start,
        "partitions": payload.summary(),
    }
    print("payload 分区数：%d" % len(payload.partitions))
    for item in payload.summary():
        print("  %-26s %14d  %s" % (item["name"], item["size"], ",".join(item["encode"])))

    if args.list_only:
        if payload is not None and args.partition in payload.partitions:
            part = payload.partitions[args.partition]
            data_len = sum(op["data_length"] for op in part["operations"])
            print("\n分区 %s：%d 个操作，数据段合计 %.1f MB"
                  % (args.partition, len(part["operations"]), data_len / 1048576))
            kinds = sorted({OP_NAMES.get(op["type"], str(op["type"])) for op in part["operations"]})
            print("操作类型：%s" % ",".join(kinds))
        report["meta"] = {"bytes_downloaded": rr.bytes_downloaded, "requests": rr.requests}
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
            f.write("\n")
        print("\n本次下载 %.2f MB（%d 次请求）→ %s"
              % (rr.bytes_downloaded / 1048576, rr.requests, args.out))
        return 0

    if args.partition not in payload.partitions:
        print("错误：payload 里没有分区 %r" % args.partition, file=sys.stderr)
        return 5

    try:
        extracted_info = payload.extract(args.partition, args.boot_out)
    except Exception as exc:  # noqa: BLE001
        print("错误：提取失败：%s" % exc, file=sys.stderr)
        report["error"] = str(exc)
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
            f.write("\n")
        return 7
    print("已流式提取 %s -> %s（%d 字节）"
          % (args.partition, args.boot_out, extracted_info["extracted_bytes"]))

    profile = build_profile("remote-ota", None, args.boot_out, extracted_info, args.expect_kernel)
    ikconfig_text = profile.pop("_ikconfig_text", None)
    if ikconfig_text and args.ikconfig_out:
        with open(args.ikconfig_out, "w", encoding="utf-8") as f:
            f.write(ikconfig_text)
        print("内核 .config 已写出：%s（%d 字节）" % (args.ikconfig_out, len(ikconfig_text)))
    profile["adaptation_checklist"] = CHECKLIST
    profile["remote"] = {"url": args.url, "size": total,
                         "bytes_downloaded": rr.bytes_downloaded,
                         "http_requests": rr.requests,
                         "payload_base": payload_base}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(profile, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print("\n== 结果 ==")
    if profile.get("kernel_release"):
        print("内核版本串：%s" % profile["kernel_release"])
    if "kernel_match" in profile:
        print("与目标内核一致：%s" % ("是 ✅" if profile["kernel_match"] else "否 ❌"))
    print("boot.img SHA256：%s" % extracted_info.get("sha256", "?"))
    print("本次下载总量：%.2f MB / %d 次请求"
          % (rr.bytes_downloaded / 1048576, rr.requests))
    print("报告：%s" % args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
