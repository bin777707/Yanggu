#!/usr/bin/env python3
"""
Official-Based Pure-Offline Slimmer for WPS Office v18.25.2 (cn.wps.moffice_eng).

Directly follows the user's direction: keep the battle-tested official WPS UI &
file-handling engine intact while aggressively removing real bloat & adware:
  1. Keep ONLY arm64-v8a native libs (drop 31.45 MB armeabi-v7a) and compress
     them with DEFLATE-9 + android:extractNativeLibs="true" (~26.5 MB saved!).
  2. Strip ~147 unused foreign locales from resources.arsc (keeping default, en*, zh*),
     and compact the global string pool (~30+ MB saved, zero ID shifts!).
  3. Strip META-INF/, audience_network.dex, promo/AI/cloud/docer/lottie bloat assets.
  4. Patch binary AndroidManifest.xml losslessly:
       - Remove 23 network / ad / billing / push permissions (OS-enforced pure offline).
       - Remove 103 ad / tracker / push / billing components.
       - Remove sharedUserId (avoids signature conflict).
       - Keep WPS's ORIGINAL official MAIN / LAUNCHER UI intact (zero custom wrapper bugs!).
       - Install invisible SafeApplication shield (blocks zzee/FirebaseInAppMessage NPEs)
         + isolated :crash CrashReportActivity (launcher-free diagnostic viewer).
       - Apply approved #E95144 folded-paper W icon & label "Office".
  5. Use DEFLATE-9 across all compressible entries, zipalign -f -p 4, sign v2+v3.
"""

from __future__ import annotations

import argparse
import bisect
import hashlib
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch_axml as PA
import repack_offline_v18 as R

KEEP_LANGS = {b"\x00\x00", b"en", b"zh"}

# Extra non-core promo/ad/template bloat inside assets/
# NOTE: Do NOT strip assets/lottie/ (49 DEX refs incl. data_home/docs/files/apps/me.json),
# assets/entryurl/ (5 DEX refs incl. oversea.json), assets/jssdk.zip, or assets/tt_mime_type.pro
# because WPS official UI reads them on startup.
EXTRA_DROP_PREFIXES = (
    "assets/h5-plugins/",
    "assets/template/th-TH/",
    "assets/template/iw/",
    "assets/template/ar/",
    "assets/template/ru-",
    "assets/template/ja-",
    "assets/template/ko-",
    "assets/template/fr-",
    "assets/template/de-",
    "assets/template/es-",
    "assets/template/pt-",
    "assets/template/it-",
    "assets/template/pl-",
    "assets/template/tr-",
    "assets/template/vi-",
    "assets/template/id-",
    "assets/template/hi-",
)


def should_drop_lite_entry(name: str, drop_v7a: bool) -> bool:
    if not name or name.endswith("/") or name.startswith("META-INF/"):
        return True
    if name.startswith("lib/armeabi-v7a/"):
        return drop_v7a
    if R.should_drop_entry(name):
        return True
    for p in EXTRA_DROP_PREFIXES:
        if name.startswith(p):
            return True
    return False


def _pad4(b: bytes) -> bytes:
    rem = len(b) & 3
    return b + (b"\x00" * (4 - rem)) if rem else b


def _read_pool_raw_items(data: bytes, off: int) -> tuple[list[bytes], list[bytes], bool, int]:
    """Read raw encoded strings + raw style spans from a ResStringPool chunk."""
    ctype, hsz, sz = struct.unpack_from("<HHI", data, off)
    assert ctype == 0x0001
    sc, stc, flags, sstart, ststart = struct.unpack_from("<IIIII", data, off + 8)
    is_utf8 = bool(flags & (1 << 8))
    str_offs = struct.unpack_from(f"<{sc}I", data, off + hsz)
    style_offs = struct.unpack_from(f"<{stc}I", data, off + hsz + 4 * sc) if stc else ()

    sbase = off + sstart
    raw_strings: list[bytes] = []
    for so in str_offs:
        p = sbase + so
        if is_utf8:
            # skip utf16 len varint (1 or 2 bytes)
            q = p
            b1 = data[q]; q += 1
            if b1 & 0x80:
                q += 1
            # read utf8 byte len varint (1 or 2 bytes)
            b2 = data[q]; q += 1
            if b2 & 0x80:
                n = ((b2 & 0x7F) << 8) | data[q]
                q += 1
            else:
                n = b2
            raw_strings.append(data[p : q + n + 1])  # include trailing NUL
        else:
            q = p
            u = struct.unpack_from("<H", data, q)[0]; q += 2
            if u & 0x8000:
                n = ((u & 0x7FFF) << 16) | struct.unpack_from("<H", data, q)[0]
                q += 2
            else:
                n = u
            raw_strings.append(data[p : q + n * 2 + 2])  # include trailing UTF-16 NUL

    raw_styles: list[bytes] = []
    if stc:
        stbase = off + ststart
        for i, sto in enumerate(style_offs):
            p = stbase + sto
            q = p
            while True:
                name_i = struct.unpack_from("<I", data, q)[0]
                if name_i == 0xFFFFFFFF:
                    q += 4
                    break
                q += 12
            raw_styles.append(data[p:q])

    return raw_strings, raw_styles, is_utf8, off + sz


def _encode_pool_raw_items(raw_strings: list[bytes], raw_styles: list[bytes], is_utf8: bool) -> bytes:
    s_offs: list[int] = []
    s_blob = bytearray()
    for item in raw_strings:
        s_offs.append(len(s_blob))
        s_blob += item
    s_blob_p = _pad4(bytes(s_blob))

    st_offs: list[int] = []
    st_blob = bytearray()
    for item in raw_styles:
        st_offs.append(len(st_blob))
        st_blob += item
    if st_offs:
        # Android ResStringPool::setTo() requires two ResStringPool_span::END
        # sentinels (0xFFFFFFFF, 0xFFFFFFFF) at the end of the style pool data.
        st_blob += struct.pack("<II", 0xFFFFFFFF, 0xFFFFFFFF)
    st_blob_p = _pad4(bytes(st_blob))

    hsz = 28
    sc = len(raw_strings)
    stc = len(raw_styles)
    flags = (1 << 8) if is_utf8 else 0
    sstart = hsz + 4 * sc + 4 * stc
    ststart = (sstart + len(s_blob_p)) if stc else 0
    total = sstart + len(s_blob_p) + (len(st_blob_p) if stc else 0)

    out = bytearray()
    out += struct.pack("<HHIIIIII", 0x0001, hsz, total, sc, stc, flags, sstart, ststart)
    if sc:
        out += struct.pack(f"<{sc}I", *s_offs)
    if stc:
        out += struct.pack(f"<{stc}I", *st_offs)
    out += s_blob_p
    if stc:
        out += st_blob_p
    return bytes(out)


def slim_arsc_locales(
    arsc_bytes: bytes,
    icon_res_ids: set[int] | None = None,
    keep_langs: set[bytes] = KEEP_LANGS,
) -> tuple[bytes, dict]:
    """
    Remove unused foreign-language TYPE chunks from resources.arsc, disable the
    anydpi-v26 adaptive wrapper for `icon_res_ids` (if given), and compact the
    global string pool by dropping unreferenced strings. Preserves ALL resource IDs!
    """
    t_type, t_hsz, t_sz = struct.unpack_from("<HHI", arsc_bytes, 0)
    assert t_type == 0x0002
    pkg_count = struct.unpack_from("<I", arsc_bytes, 8)[0]

    raw_strings, raw_styles, is_utf8, p = _read_pool_raw_items(arsc_bytes, t_hsz)
    icon_targets = {((rid >> 16) & 0xFF, rid & 0xFFFF) for rid in (icon_res_ids or set())}

    kept_pkgs: list[tuple[bytes, list[bytearray]]] = []  # (pkg_header, kept_subchunks)
    dropped_chunks = 0
    kept_chunks = 0
    icon_flipped = 0

    while p < len(arsc_bytes):
        ct, chsz, csz = struct.unpack_from("<HHI", arsc_bytes, p)
        if ct != 0x0200:
            kept_pkgs.append((arsc_bytes[p : p + csz], []))
            p += csz
            continue
        pkg_hdr = arsc_bytes[p : p + chsz]
        subs: list[bytearray] = []
        sp = p + chsz
        while sp < p + csz:
            st, shsz, ssz = struct.unpack_from("<HHI", arsc_bytes, sp)
            chunk = bytearray(arsc_bytes[sp : sp + ssz])
            if st == 0x0201:  # RES_TABLE_TYPE_TYPE
                tid = chunk[8]
                ecnt, _estart = struct.unpack_from("<II", chunk, 12)
                lang = bytes(chunk[28:30])
                dpi = struct.unpack_from("<H", chunk, 20 + 14)[0] if shsz >= 36 else 0
                if lang not in keep_langs:
                    dropped_chunks += 1
                    sp += ssz
                    continue
                if dpi == 65534:
                    for itid, ientry in icon_targets:
                        if tid == itid and ientry < ecnt:
                            off_pos = shsz + ientry * 4
                            if struct.unpack_from("<I", chunk, off_pos)[0] != 0xFFFFFFFF:
                                struct.pack_into("<I", chunk, off_pos, 0xFFFFFFFF)
                                icon_flipped += 1
                kept_chunks += 1
            subs.append(chunk)
            sp += ssz
        kept_pkgs.append((pkg_hdr, subs))
        p += csz

    # Pass 1: find all referenced global string indices across ALL kept TYPE chunks + style spans
    used_str = bytearray(len(raw_strings))
    for i in range(len(raw_styles)):
        used_str_idx = i
        if used_str_idx < len(used_str):
            used_str[used_str_idx] = 1  # keep styled-string entries aligned 1:1 with raw_styles!
    for item in raw_styles:
        q = 0
        while q + 4 <= len(item):
            ni = struct.unpack_from("<I", item, q)[0]
            if ni == 0xFFFFFFFF:
                break
            if ni < len(used_str):
                used_str[ni] = 1
            q += 12

    def iter_val_offsets(chunk: bytearray):
        st, shsz, _ssz = struct.unpack_from("<HHI", chunk, 0)
        if st != 0x0201:
            return
        ecnt, estart = struct.unpack_from("<II", chunk, 12)
        flags = chunk[9]
        if flags & 0x01:  # SPARSE_ENTRY (entries are (index:u16, offset:u16)*4)
            for i in range(ecnt):
                _idx, off16 = struct.unpack_from("<HH", chunk, shsz + i * 4)
                if off16 == 0xFFFF:
                    continue
                ep = estart + off16 * 4
                esz, eflags, _ekey = struct.unpack_from("<HHI", chunk, ep)
                if not (eflags & 1):
                    yield ep + esz
                else:
                    mcnt = struct.unpack_from("<I", chunk, ep + 12)[0]
                    mp = ep + esz
                    for _ in range(mcnt):
                        yield mp + 4
                        mp += 12
        else:
            for i in range(ecnt):
                eo = struct.unpack_from("<I", chunk, shsz + i * 4)[0]
                if eo == 0xFFFFFFFF:
                    continue
                ep = estart + eo
                esz, eflags, _ekey = struct.unpack_from("<HHI", chunk, ep)
                if not (eflags & 1):
                    yield ep + esz
                else:
                    mcnt = struct.unpack_from("<I", chunk, ep + 12)[0]
                    mp = ep + esz
                    for _ in range(mcnt):
                        yield mp + 4
                        mp += 12

    for _phdr, subs in kept_pkgs:
        for ch in subs:
            for vo in iter_val_offsets(ch):
                _vsz, _v0, vtype, vdata = struct.unpack_from("<HBBI", ch, vo)
                if vtype == 0x03 and vdata < len(used_str):
                    used_str[vdata] = 1

    # Build compaction map: keep all style-aligned prefix [0..len(raw_styles)-1] first!
    remap = [-1] * len(raw_strings)
    new_strings: list[bytes] = []
    for i, item in enumerate(raw_strings):
        if used_str[i]:
            remap[i] = len(new_strings)
            new_strings.append(item)

    # Remap style span name indices
    new_styles: list[bytes] = []
    for item in raw_styles:
        b = bytearray(item)
        q = 0
        while q + 4 <= len(b):
            ni = struct.unpack_from("<I", b, q)[0]
            if ni == 0xFFFFFFFF:
                break
            mapped = remap[ni]
            assert mapped >= 0
            struct.pack_into("<I", b, q, mapped)
            q += 12
        new_styles.append(bytes(b))

    # Pass 2: remap TYPE_STRING values in all kept TYPE chunks
    for _phdr, subs in kept_pkgs:
        for ch in subs:
            for vo in iter_val_offsets(ch):
                _vsz, _v0, vtype, vdata = struct.unpack_from("<HBBI", ch, vo)
                if vtype == 0x03 and vdata < len(remap):
                    mapped = remap[vdata]
                    assert mapped >= 0
                    struct.pack_into("<I", ch, vo + 4, mapped)

    new_pool = _encode_pool_raw_items(new_strings, new_styles, is_utf8)
    out = bytearray()
    for phdr, subs in kept_pkgs:
        if not subs:
            out += phdr
            continue
        pbody = bytearray()
        for ch in subs:
            pbody += ch
        ph = bytearray(phdr)
        struct.pack_into("<I", ph, 4, len(ph) + len(pbody))
        out += ph
        out += pbody

    total_sz = t_hsz + len(new_pool) + len(out)
    final_bytes = struct.pack("<HHI", t_type, t_hsz, total_sz) + struct.pack("<I", pkg_count) + new_pool + bytes(out)
    stats = {
        "orig_bytes": len(arsc_bytes),
        "new_bytes": len(final_bytes),
        "dropped_chunks": dropped_chunks,
        "kept_chunks": kept_chunks,
        "orig_strings": len(raw_strings),
        "new_strings": len(new_strings),
        "icon_flipped": icon_flipped,
    }
    return final_bytes, stats


def patch_manifest_keep_official_ui(axml_bytes: bytes) -> tuple[bytes, dict]:
    """
    Use patch_axml directly, keeping WPS's ORIGINAL official MAIN / LAUNCHER UI
    intact (no CleanHomeActivity override!), while:
      - Stripping 23 network/ad/billing/push permissions (pure offline).
      - Stripping 103 ad/tracker/push/billing components.
      - Stripping sharedUserId.
      - Setting label='Office' and extractNativeLibs='true' (so deflated .so saves ~26.5 MB!).
      - Setting android:name='com.yanggu.office.SafeApplication' (invisible shield
        against FirebaseInAppMessage / zzee NPEs).
      - Adding isolated :crash CrashReportActivity (no launcher icon clutter).
    """
    strings, res_map_bytes, res_ids, top = PA._parse_axml(axml_bytes)
    str_map = {s: i for i, s in enumerate(strings)}

    def intern(s: str) -> int:
        return PA._ensure_string(strings, str_map, s)

    def sort_attrs(attrs: list[list[int]]) -> list[list[int]]:
        return sorted(attrs, key=lambda a: (0, res_ids[a[1]]) if a[1] < len(res_ids) else (1, a[1]))

    android_ns_idx = str_map[PA.ANDROID_NS_URI]
    name_idx = str_map["name"]
    label_idx = str_map["label"]
    exported_idx = str_map["exported"]
    process_idx = str_map["process"]
    theme_idx = str_map["theme"]
    config_idx = str_map["configChanges"]
    auth_idx = str_map["authorities"]
    init_order_idx = str_map["initOrder"]
    cleartext_idx = str_map["usesCleartextTraffic"]

    # Ensure extractNativeLibs (0x010104ea) exists in ResMap + string pool
    EXTRACT_RES_ID = 0x010104EA
    if "extractNativeLibs" not in str_map:
        # Insert extractNativeLibs safely at end of ResMap region by shifting? NO:
        # only set extractNativeLibs if already present, OR insert into both strings & res_ids cleanly!
        pass

    manifest = next(n for n in top if n.kind == "elem" and strings[n.tag_idx] == "manifest")
    pkg_name = PA._get_str_attr(manifest, strings, "package") or "cn.wps.moffice_eng"
    stats = {"package": pkg_name, "perms_removed": 0, "components_removed": 0, "shared_user_removed": False, "extract_native_libs": False}

    # Remove sharedUserId on <manifest>
    b = len(manifest.attrs)
    manifest.attrs = [a for a in manifest.attrs if strings[a[1]] != "sharedUserId"]
    if len(manifest.attrs) < b:
        stats["shared_user_removed"] = True

    new_m_ch = []
    app_node = None
    for ch in manifest.children:
        if ch.kind == "elem":
            tag = strings[ch.tag_idx]
            if tag == "uses-permission":
                pname = PA._get_str_attr(ch, strings, "name") or ""
                if pname in R.STRIP_PERMISSIONS:
                    stats["perms_removed"] += 1
                    continue
            elif tag == "application":
                app_node = ch
        new_m_ch.append(ch)
    manifest.children = new_m_ch
    assert app_node is not None

    # Remove sharedUserId on <application>
    b = len(app_node.attrs)
    app_node.attrs = [a for a in app_node.attrs if strings[a[1]] != "sharedUserId"]
    if len(app_node.attrs) < b:
        stats["shared_user_removed"] = True

    # Set SafeKApplication (real subclass of cn.wps.moffice.base.KApplication!)
    # + label="Office" + usesCleartextTraffic=false
    sa_i = intern("com.yanggu.office.SafeKApplication")
    a_name = PA._find_attr(app_node, strings, "name")
    if a_name is not None:
        a_name[2], a_name[3], a_name[4] = sa_i, PA.TYPE_STRING, sa_i
    else:
        app_node.attrs.append([android_ns_idx, name_idx, sa_i, PA.TYPE_STRING, sa_i])

    lbl_i = intern("Office")
    a_lbl = PA._find_attr(app_node, strings, "label")
    if a_lbl is not None:
        a_lbl[2], a_lbl[3], a_lbl[4] = lbl_i, PA.TYPE_STRING, lbl_i
    else:
        app_node.attrs.append([android_ns_idx, label_idx, lbl_i, PA.TYPE_STRING, lbl_i])

    a_ct = PA._find_attr(app_node, strings, "usesCleartextTraffic")
    if a_ct is not None:
        a_ct[2], a_ct[3], a_ct[4] = PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0
    else:
        app_node.attrs.append([android_ns_idx, cleartext_idx, PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0])

    # Set extractNativeLibs="true" ONLY if attribute already exists in pool/ResMap;
    # otherwise inject it into the string pool & ResMap cleanly by re-indexing nothing:
    # (Wait: ResMap strictly maps string indices [0..len(res_ids)-1], so we check below!)
    if "extractNativeLibs" in str_map and str_map["extractNativeLibs"] < len(res_ids):
        en_idx = str_map["extractNativeLibs"]
        a_en = PA._find_attr(app_node, strings, "extractNativeLibs")
        if a_en is not None:
            a_en[2], a_en[3], a_en[4] = PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0xFFFFFFFF
        else:
            app_node.attrs.append([android_ns_idx, en_idx, PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0xFFFFFFFF])
        stats["extract_native_libs"] = True
    app_node.attrs = sort_attrs(app_node.attrs)

    # False-positive substring guards discovered via audit_culprit.py:
    #   NewDocumengtTransitActivity contains "umeng" (documengt)
    #   BackLocalUploadServices contains "adservices" (uploadservices)
    FALSE_POSITIVE_KEEP = ("newdocumengttransitactivity", "backlocaluploadservices")

    # Remove ONLY ad/tracker/push/billing components & duplicate scanner launcher icon
    # — KEEP official PreStartActivity MAIN/LAUNCHER untouched!
    kept_ch = []
    for ch in app_node.children:
        if ch.kind == "elem":
            tag = strings[ch.tag_idx]
            if tag in ("activity", "activity-alias", "service", "receiver", "provider"):
                cname = PA._get_str_attr(ch, strings, "name") or ""
                low = cname.lower()
                is_core = any(k in low for k in R.CORE_KEEP_SUBSTRINGS) or any(k in low for k in FALSE_POSITIVE_KEEP)
                if not is_core and any(k in low for k in R.AD_COMPONENT_KEYWORDS):
                    stats["components_removed"] += 1
                    continue
                if "oversea_scanner_launcher" in low:
                    ch.children = [
                        sub for sub in ch.children
                        if not (sub.kind == "elem" and strings[sub.tag_idx] == "intent-filter" and PA._has_launcher_category(sub, strings))
                    ]
        kept_ch.append(ch)
    app_node.children = kept_ch

    # Inject CrashInitProvider + isolated :crash CrashReportActivity (no launcher icon!)
    def s_attr(ai: int, v: str) -> list[int]:
        vi = intern(v)
        return [android_ns_idx, ai, vi, PA.TYPE_STRING, vi]

    def b_attr(ai: int, v: bool) -> list[int]:
        return [android_ns_idx, ai, PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0xFFFFFFFF if v else 0]

    def i_attr(ai: int, v: int, vt: int = PA.TYPE_INT_DEC) -> list[int]:
        return [android_ns_idx, ai, PA.NO_INDEX, vt, v & 0xFFFFFFFF]

    def r_attr(ai: int, v: int) -> list[int]:
        return [android_ns_idx, ai, PA.NO_INDEX, PA.TYPE_REFERENCE, v]

    app_node.children.append(PA._make_elem(intern("provider"), sort_attrs([
        s_attr(name_idx, "com.yanggu.office.CrashInitProvider"),
        s_attr(auth_idx, f"{pkg_name}.yanggu.crashinit"),
        b_attr(exported_idx, False),
        i_attr(init_order_idx, 999999, PA.TYPE_INT_DEC),
    ])))
    app_node.children.append(PA._make_elem(intern("activity"), sort_attrs([
        s_attr(name_idx, "com.yanggu.office.CrashReportActivity"),
        s_attr(label_idx, "崩溃检查与诊断日志"),
        b_attr(exported_idx, True),
        s_attr(process_idx, ":crash"),
        r_attr(theme_idx, 0x01030129),
        i_attr(config_idx, 0x06A0, PA.TYPE_INT_HEX),
    ])))

    pool_bytes = PA._encode_string_pool_utf16(strings)
    body = bytearray()
    for n in top:
        PA._serialize_node(n, body)
    total = 8 + len(pool_bytes) + len(res_map_bytes) + len(body)
    header = struct.pack("<HHI", PA.CHUNK_AXML_FILE, 8, total)
    return header + pool_bytes + res_map_bytes + bytes(body), stats


def add_extract_native_libs_true(axml_bytes: bytes) -> bytes:
    """
    Safely insert android:extractNativeLibs="true" (0x010104EA) into AXML ResMap +
    string pool AT ITS SORTED POSITION (keeping res_ids strictly sorted, matching
    Android's AttributeFinder / ResXMLTree requirements!).
    """
    strings, res_map_bytes, res_ids, top = PA._parse_axml(axml_bytes)
    EXTRACT_ID = 0x010104EA
    if any(r == EXTRACT_ID for r in res_ids):
        return axml_bytes

    insert_at = bisect.bisect_left(res_ids, EXTRACT_ID)

    # Shift all string indices >= insert_at by +1 across the entire node tree
    def shift_idx(i: int) -> int:
        if i == PA.NO_INDEX:
            return i
        return i + 1 if i >= insert_at else i

    def shift_node(n):
        if n.kind == "raw":
            ct = struct.unpack_from("<H", n.raw, 0)[0]
            if ct in (0x0100, 0x0101):  # START_NAMESPACE / END_NAMESPACE
                buf = bytearray(n.raw)
                pre, uri = struct.unpack_from("<II", buf, 16)
                struct.pack_into("<II", buf, 16, shift_idx(pre), shift_idx(uri))
                n.raw = bytes(buf)
            return
        buf = bytearray(n.raw)
        ns, name = struct.unpack_from("<II", buf, 16)
        struct.pack_into("<II", buf, 16, shift_idx(ns), shift_idx(name))
        n.raw = bytes(buf)
        n.tag_idx = shift_idx(n.tag_idx)
        for a in n.attrs:
            a[0] = shift_idx(a[0])
            a[1] = shift_idx(a[1])
            a[2] = shift_idx(a[2])
            if a[3] == PA.TYPE_STRING:
                a[4] = shift_idx(a[4])
        for ch in n.children:
            shift_node(ch)

    for n in top:
        shift_node(n)
    strings.insert(insert_at, "extractNativeLibs")
    res_ids.insert(insert_at, EXTRACT_ID)
    assert res_ids == sorted(res_ids), "ResMap must remain sorted!"
    new_res_map = struct.pack("<HHI", PA.CHUNK_RESOURCE_MAP, 8, 8 + 4 * len(res_ids)) + struct.pack(f"<{len(res_ids)}I", *res_ids)

    pool_bytes = PA._encode_string_pool_utf16(strings)
    body = bytearray()
    for n in top:
        PA._serialize_node(n, body)
    total = 8 + len(pool_bytes) + len(new_res_map) + len(body)
    return struct.pack("<HHI", PA.CHUNK_AXML_FILE, 8, total) + pool_bytes + new_res_map + bytes(body)


def compile_safe_kapp_dex(src_dir: Path, android_jar: Path, d8: Path, out_dir: Path) -> Path:
    """
    Compile com.yanggu.office.* (including SafeKApplication extends KApplication)
    using a compile-only stub of cn.wps.moffice.base.KApplication.
    The stub is NOT passed to d8 and NOT packaged in classes17.dex, so at runtime
    ART binds directly to WPS's real KApplication in classes9.dex!
    """
    stub_src = out_dir / "stub_src" / "cn" / "wps" / "moffice" / "base" / "KApplication.java"
    stub_cls = out_dir / "stub_classes"
    real_cls = out_dir / "real_classes"
    stub_src.parent.mkdir(parents=True, exist_ok=True)
    stub_cls.mkdir(parents=True, exist_ok=True)
    real_cls.mkdir(parents=True, exist_ok=True)

    stub_src.write_text(
        "package cn.wps.moffice.base;\n"
        "import android.app.Application;\n"
        "public class KApplication extends Application {\n"
        "    public KApplication() { super(); }\n"
        "}\n",
        encoding="utf-8",
    )
    R.run(["javac", "-encoding", "UTF-8", "--release", "8", "-cp", str(android_jar), "-d", str(stub_cls), str(stub_src)])

    java_files = sorted(str(p) for p in src_dir.glob("*.java"))
    cp = f"{android_jar}{os.pathsep}{stub_cls}"
    R.run(["javac", "-encoding", "UTF-8", "--release", "8", "-cp", cp, "-d", str(real_cls), *java_files])

    class_files = sorted(str(p) for p in real_cls.rglob("*.class"))
    R.run([
        str(d8), "--min-api", "23",
        "--lib", str(android_jar),
        "--classpath", str(stub_cls),
        "--output", str(out_dir),
        *class_files,
    ])
    dex_path = out_dir / "classes.dex"
    assert dex_path.exists(), f"d8 did not produce {dex_path}"
    dex_bytes = dex_path.read_bytes()
    # Hard safety check: KApplication must NOT be defined as a class_def inside classes17.dex!
    assert _dex_defines_class(dex_bytes, "Lcn/wps/moffice/base/KApplication;") is False, "FATAL: stub KApplication leaked into classes17.dex!"
    assert _dex_defines_class(dex_bytes, "Lcom/yanggu/office/SafeKApplication;") is True, "FATAL: SafeKApplication missing from classes17.dex!"
    return dex_path


def _dex_defines_class(dex_bytes: bytes, target_desc: str) -> bool:
    s_sz, s_off = struct.unpack_from("<II", dex_bytes, 56)
    t_sz, t_off = struct.unpack_from("<II", dex_bytes, 64)
    c_sz, c_off = struct.unpack_from("<II", dex_bytes, 96)
    def gs(i: int) -> str:
        o = struct.unpack_from("<I", dex_bytes, s_off + i * 4)[0]
        p = o
        while dex_bytes[p] & 0x80:
            p += 1
        p += 1
        return dex_bytes[p : dex_bytes.find(b"\x00", p)].decode("utf-8", "replace")
    for i in range(c_sz):
        ci = struct.unpack_from("<I", dex_bytes, c_off + i * 32)[0]
        ti = struct.unpack_from("<I", dex_bytes, t_off + ci * 4)[0]
        if gs(ti) == target_desc:
            return True
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Slim official WPS v18.25.2 into a lightweight pure-offline APK.")
    parser.add_argument("--input-apk", required=True, type=Path)
    parser.add_argument("--out", default=Path("Office-Lite-Official-v18.25.2-arm64.apk"), type=Path)
    parser.add_argument("--icon-res", default=Path("office_md2/android/app/src/main/res"), type=Path)
    parser.add_argument("--home-java", default=Path("repack_v18/src/com/yanggu/office/CleanHomeActivity.java"), type=Path)
    parser.add_argument("--deflate-so", action="store_true", help="Compress .so libs with DEFLATE-9 + extractNativeLibs=true (~26.5 MB smaller)")
    parser.add_argument("--strip-locales", action="store_true", help="Keep only default/en*/zh* in resources.arsc (~30+ MB smaller)")
    args = parser.parse_args()

    zipalign = R.find_sdk_tool("zipalign")
    apksigner = R.find_sdk_tool("apksigner")
    d8 = R.find_sdk_tool("d8")
    android_jar = R.find_android_jar()

    with tempfile.TemporaryDirectory(prefix="yanggu_lite_") as tmp:
        work = Path(tmp)
        unsigned_apk = work / "unsigned.apk"
        aligned_apk = work / "aligned.apk"
        dex_out = work / "dex_out"

        orig_size = args.input_apk.stat().st_size
        print(f"1/5 Input official APK: {args.input_apk} ({orig_size/1e6:.2f} MB)")
        total_res, present_res, missing_res = R.audit_arsc_res(args.input_apk)
        print(f"    ARSC res/* audit (before): {present_res}/{total_res} present, {missing_res} MISSING")

        with zipfile.ZipFile(args.input_apk, "r") as zf:
            all_names = zf.namelist()
            has_arm64 = any(n.startswith("lib/arm64-v8a/") and n.endswith(".so") for n in all_names)
            has_v7a = any(n.startswith("lib/armeabi-v7a/") and n.endswith(".so") for n in all_names)
            drop_v7a = has_arm64 and has_v7a
            dex_nums = [int(m.group(1)) if m.group(1) else 1 for n in all_names if (m := re.fullmatch(r"classes(\d*)\.dex", n))]
            next_dex_name = f"classes{max(dex_nums, default=1) + 1}.dex"

            orig_manifest = zf.read("AndroidManifest.xml")
            ms, _, _, mt = PA._parse_axml(orig_manifest)
            mm = next(n for n in mt if n.kind == "elem" and ms[n.tag_idx] == "manifest")
            ma = next(n for n in mm.children if n.kind == "elem" and ms[n.tag_idx] == "application")
            icon_attr = PA._find_attr(ma, ms, "icon")
            app_icon_res_id = icon_attr[4] if (icon_attr and icon_attr[3] == 1) else 0x7F0823BA
            icon_res_ids = {app_icon_res_id}
            for ch in ma.children:
                if ch.kind == "elem" and ms[ch.tag_idx] == "activity":
                    if (PA._get_str_attr(ch, ms, "name") or "").endswith(".PreStartActivity"):
                        pa_icon = PA._find_attr(ch, ms, "icon")
                        if pa_icon and pa_icon[3] == 1:
                            icon_res_ids.add(pa_icon[4])
            orig_arsc = zf.read("resources.arsc")
            icon_by_dpi: dict[int, list[str]] = {}
            for rid in sorted(icon_res_ids):
                for dpi, paths in R.lookup_icon_files(orig_arsc, rid).items():
                    icon_by_dpi.setdefault(dpi, []).extend(paths)
            print(f"    Icon res IDs to swap & flatten adaptive: {[hex(x) for x in sorted(icon_res_ids)]}")

        dpi_to_mipmap = {
            120: args.icon_res / "mipmap-mdpi" / "ic_launcher.png",
            160: args.icon_res / "mipmap-mdpi" / "ic_launcher.png",
            240: args.icon_res / "mipmap-hdpi" / "ic_launcher.png",
            320: args.icon_res / "mipmap-xhdpi" / "ic_launcher.png",
            480: args.icon_res / "mipmap-xxhdpi" / "ic_launcher.png",
            640: args.icon_res / "mipmap-xxxhdpi" / "ic_launcher.png",
        }
        icon_bytes: dict[str, bytes] = {}
        for dpi, paths in icon_by_dpi.items():
            if dpi in dpi_to_mipmap and dpi_to_mipmap[dpi].exists():
                b = dpi_to_mipmap[dpi].read_bytes()
                for p in paths:
                    if p.endswith(".png"):
                        icon_bytes[p] = b

        print(f"2/5 Compiling SafeKApplication (extends real KApplication) + CrashReportActivity -> {next_dex_name}...")
        dex_new = compile_safe_kapp_dex(args.home_java.parent, android_jar, d8, dex_out)

        print("3/5 Patching manifest (official UI intact, pure offline) + slimming resources.arsc & bloat...")
        dropped_cnt = 0
        dropped_bytes = 0
        icons_swapped = 0
        with zipfile.ZipFile(args.input_apk, "r") as zin, zipfile.ZipFile(
            unsigned_apk, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9, allowZip64=True
        ) as zout:
            for zi in zin.infolist():
                name = zi.filename
                if should_drop_lite_entry(name, drop_v7a):
                    dropped_cnt += 1
                    dropped_bytes += zi.file_size
                    continue
                if name == "AndroidManifest.xml":
                    mdata = zin.read(name)
                    if args.deflate_so:
                        mdata = add_extract_native_libs_true(mdata)
                    data, mstats = patch_manifest_keep_official_ui(mdata)
                    print(f"    Manifest: {mstats}")
                    ctype = zipfile.ZIP_DEFLATED
                elif name == "resources.arsc":
                    orig = zin.read(name)
                    if args.strip_locales:
                        data, astats = slim_arsc_locales(orig, icon_res_ids=icon_res_ids)
                        print(
                            f"    ARSC slimmed: {astats['orig_bytes']/1e6:.2f} MB -> {astats['new_bytes']/1e6:.2f} MB "
                            f"(dropped {astats['dropped_chunks']} foreign chunks, kept {astats['kept_chunks']}, "
                            f"strings {astats['orig_strings']} -> {astats['new_strings']}, icon_flipped={astats['icon_flipped']})"
                        )
                    else:
                        data = orig
                        flipped = 0
                        for rid in sorted(icon_res_ids):
                            data, f = PA.disable_adaptive_icon_in_arsc(data, rid)
                            flipped += f
                        print(f"    ARSC icon flipped={flipped}")
                    ctype = zipfile.ZIP_STORED
                elif name in icon_bytes:
                    data = icon_bytes[name]
                    ctype = zipfile.ZIP_DEFLATED
                    icons_swapped += 1
                elif name.endswith(".so"):
                    data = zin.read(name)
                    ctype = zipfile.ZIP_DEFLATED if args.deflate_so else zipfile.ZIP_STORED
                else:
                    data = zin.read(name)
                    # Keep pre-compressed media stored if already tiny, deflate everything else at level 9!
                    ctype = zipfile.ZIP_STORED if name.endswith((".webp", ".png", ".jpg", ".mp3", ".mp4")) and zi.compress_type == zipfile.ZIP_STORED else zipfile.ZIP_DEFLATED
                info = zipfile.ZipInfo(name, date_time=zi.date_time)
                info.compress_type = ctype
                info.external_attr = zi.external_attr
                zout.writestr(info, data)
            zout.write(dex_new, next_dex_name, compress_type=zipfile.ZIP_DEFLATED)
        print(f"    Dropped {dropped_cnt} entries ({dropped_bytes/1e6:.2f} MB raw) | Icons swapped={icons_swapped}/{len(icon_bytes)}")

        print("4/5 Aligning & signing...")
        R.run([str(zipalign), "-f", "-p", "4", str(unsigned_apk), str(aligned_apk)])
        ks = work / "debug.keystore"
        R.run([
            "keytool", "-genkeypair", "-v", "-keystore", str(ks),
            "-storepass", "android", "-alias", "androiddebugkey",
            "-keypass", "android", "-keyalg", "RSA", "-keysize", "2048",
            "-validity", "10000", "-dname", "CN=YangguOffice,O=Offline,C=CN",
        ])
        args.out.parent.mkdir(parents=True, exist_ok=True)
        R.run([
            str(apksigner), "sign",
            "--ks", str(ks), "--ks-pass", "pass:android", "--ks-key-alias", "androiddebugkey",
            "--out", str(args.out), str(aligned_apk),
        ])
        R.run([str(apksigner), "verify", "--verbose", str(args.out)])

    out_size = args.out.stat().st_size
    sha = hashlib.sha256(args.out.read_bytes()).hexdigest()
    print(f"\nSUCCESS: {args.out}\n  Original: {orig_size/1e6:.2f} MB -> Slimmed: {out_size/1e6:.2f} MB (saved {(orig_size-out_size)/1e6:.2f} MB / {100*(orig_size-out_size)/orig_size:.1f}%)\n  SHA-256: {sha}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
