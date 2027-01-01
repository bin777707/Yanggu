#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""只下载「需要的那几十 MB」：从远端 OTA 直链里流式抽取 boot / init_boot 镜像。

原理：OTA 全量包是 zip，里面的 payload.bin 基本都以「存储(STORED)」方式存放。
所以我们只需三个小 HTTP Range 请求：
    1) 文件尾部 1~2 MB  ->  zip 中央目录，拿到 payload.bin 的偏移与大小
    2) payload 头部 + manifest（几十 KB） -> 知道 boot 分区的数据在哪儿
    3) boot 分区数据（约 100 MB） -> 直接按 extent 拼回 boot.img
即使原包 8 GB，也只需要下载几十至一百多 MB，CI runner 的磁盘和带宽都扛得住。

依赖：仅标准库（同目录的 extract_boot_profile.py 复用 protobuf/boot.img 解析）。

用法：
  python3 remote_ota_fetch.py --url <OTA直链> --partition boot \
      --boot-out boot.img --out profile.json \
      --expect-kernel 5.4.233-qgki-22709-g578111018ad8

  # 只探针：看大小、是否支持 Range、zip 里有哪些文件
  python3 remote_ota_fetch.py --url <OTA直链> --list-only

  # 服务器不支持 Range 时，交给 --full-download 走整包下载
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

USER_AGENT = "Mozilla/5.0 (Linux; Android 13; PGIM10) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"


class RangeUnsupported(RuntimeError):
    pass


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

    def _request(self, headers: Dict[str, str], method: str = "GET") -> urllib.request.addinfourl:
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
                        # 服务器忽略 Range：把前面不需要的部分丢掉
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
        raise ValueError("尾部没有 zip EOCD 签名，可能不是 zip（或需要更大的尾部窗口）")
    eocd_off = base_of_tail + idx
    cd_size = _u32(blob, idx + 12)
    cd_offset = _u32(blob, idx + 16)
    entries = _u16(blob, idx + 10)

    info: Dict[str, Any] = {"eocd_offset": eocd_off, "zip64": False}

    if entries == 0xFFFF or cd_size == 0xFFFFFFFF or cd_offset == 0xFFFFFFFF:
        loc = blob.rfind(b"PK\x06\x07", 0, idx)
        if loc < 0 and base_of_tail > 0:
            # 定位器可能落在窗口外，单独取一次
            guard = rr.read(eocd_off - 20, 20)
            if guard[:4] == b"PK\x06\x07":
                z64_off = _u64(guard, 8)
                z64 = rr.read(z64_off, 56)
                cd_size = _u64(z64, 40)
                cd_offset = _u64(z64, 48)
                entries = _u64(z64, 32)
                info["zip64"] = True
        elif loc >= 0:
            z64_off = _u64(blob, loc + 8)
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
        # ZIP64 扩展字段 0x0001 按 usize/csize/lho 顺序补齐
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
    """把远端 payload.bin 当成本地文件用（通过 Range 读取）。"""

    def __init__(self, rr: RangeReader, base: int, limit: int):
        self.rr = rr
        self.base = base
        self.limit = limit
        head = rr.read(base, 24)
        if head[:4] != PAYLOAD_MAGIC:
            raise ValueError("远端 payload.bin 的 magic 不是 CrAU（拿到 %r）" % head[:4])
        self.version = _u64(head, 4)
        self.manifest_size = _u64(head, 12)
        self.sig_size = _u32(head, 20) if self.version >= 2 else 0
        self.header_size = 24 if self.version >= 2 else 20
        if self.manifest_size > (64 << 20):
            raise ValueError("manifest 大小异常：%d" % self.manifest_size)
        manifest = rr.read(base + self.header_size, self.manifest_size)
        self.data_start = base + self.header_size + self.manifest_size + self.sig_size
        self.manifest = self._parse_manifest(manifest)

    def _read_data(self, offset: int, length: int) -> bytes:
        return self.rr.read(self.data_start + offset, length)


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
    ap.add_argument("--expect-kernel", default="5.4.233-qgki-22709-g578111018ad8")
    ap.add_argument("--list-only", action="store_true")
    ap.add_argument("--allow-full-download", action="store_true",
                    help="Range 不可用时整包下载（在 CI 上配合 curl 使用更稳）")
    ap.add_argument("--tail-window", type=int, default=1 << 20)
    args = ap.parse_args(argv)

    rr = RangeReader(args.url)
    report: Dict[str, Any] = {"url": args.url}

    try:
        total = rr.size()
    except Exception as exc:  # noqa: BLE001
        print("错误：无法访问该直链：%s" % exc, file=sys.stderr)
        return 2
    print("远端文件大小：%s 字节（%.2f GB）" % (total, total / (1024 ** 3)))
    report["remote_size"] = total

    try:
        entries, zipinfo = read_central_directory(rr, args.tail_window)
    except RangeUnsupported as exc:
        print("错误：%s" % exc, file=sys.stderr)
        if args.allow_full_download:
            print("请改用整包下载 + extract_boot_profile.py", file=sys.stderr)
        return 3
    except Exception as exc:  # noqa: BLE001
        print("错误：解析 zip 失败：%s" % exc, file=sys.stderr)
        return 3

    report["zip"] = zipinfo
    report["entries"] = [e.as_dict() for e in entries[:200]]
    print("zip 条目数：%d（zip64=%s）" % (zipinfo["entries"], zipinfo["zip64"]))
    for e in entries[:40]:
        print("  %-42s method=%d  %10d -> %10d" % (e.name, e.method, e.csize, e.usize))
    if len(entries) > 40:
        print("  ... 其余 %d 项省略" % (len(entries) - 40))

    if args.list_only:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0

    payload_entry = pick_entry(entries, ["payload.bin"])
    boot_entry = pick_entry(entries, ["%s.img" % args.partition, "boot.img"])

    boot_path = args.boot_out
    extracted_info: Optional[Dict[str, Any]] = None

    if payload_entry is not None:
        if payload_entry.method != 0:
            print("错误：payload.bin 是压缩存储（method=%d），无法按 Range 局部解压。"
                  "请整包下载后用 extract_boot_profile.py。" % payload_entry.method,
                  file=sys.stderr)
            return 4
        base = entry_data_start(rr, payload_entry)
        print("payload.bin 数据起点：%d" % base)
        payload = RemotePayload(rr, base, payload_entry.csize)
        report["payload"] = {
            "version": payload.version,
            "manifest_size": payload.manifest_size,
            "data_start": payload.data_start,
            "partitions": payload.summary(),
        }
        print("payload 分区数：%d" % len(payload.partitions))
        for item in payload.summary():
            print("  %-24s %14d  %s" % (item["name"], item["size"], ",".join(item["encode"])))
        if args.partition not in payload.partitions:
            print("错误：payload 里没有分区 %r" % args.partition, file=sys.stderr)
            return 5
        extracted_info = payload.extract(args.partition, boot_path)
        print("已流式提取 %s -> %s（%d 字节，本次共下载 %d 字节）"
              % (args.partition, boot_path, extracted_info["extracted_bytes"],
                 rr.bytes_downloaded))
    elif boot_entry is not None:
        if boot_entry.method != 0:
            print("错误：zip 里的 %s 是压缩存储，需要整包下载。" % boot_entry.name, file=sys.stderr)
            return 4
        base = entry_data_start(rr, boot_entry)
        data = rr.read(base, boot_entry.usize)
        with open(boot_path, "wb") as f:
            f.write(data)
        extracted_info = {"partition": boot_entry.name, "extracted_bytes": len(data),
                         "sha256": hashlib.sha256(data).hexdigest()}
        print("已提取 %s -> %s（%d 字节）" % (boot_entry.name, boot_path, len(data)))
    else:
        print("错误：zip 里既没有 payload.bin 也没有 boot.img。"
              "可能是分卷/加密包，或条目命名不同（见上面的列表）。", file=sys.stderr)
        return 6

    profile = build_profile("remote-ota", None, boot_path, extracted_info, args.expect_kernel)
    profile["adaptation_checklist"] = CHECKLIST
    profile["remote"] = {"url": args.url, "size": total,
                         "bytes_downloaded": rr.bytes_downloaded,
                         "http_requests": rr.requests}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(profile, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print("\n== 结果 ==")
    if profile.get("kernel_release"):
        print("内核版本串：%s" % profile["kernel_release"])
    if "kernel_match" in profile:
        print("与目标内核一致：%s" % ("是 ✅" if profile["kernel_match"] else "否 ❌"))
    print("boot.img SHA256：%s" % (profile.get("extracted", {}).get("sha256", "?")))
    print("本次下载总量：%.2f MB / %d 次请求"
          % (rr.bytes_downloaded / (1024 ** 2), rr.requests))
    print("报告：%s" % args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
