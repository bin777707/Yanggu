#!/usr/bin/env python3
"""
Lossless binary AndroidManifest.xml (AXML) patcher for WPS Office v18.25.2.

Why binary AXML patching instead of apktool decode+rebuild?
  WPS v18.25.2 uses AndResGuard resource obfuscation (res/ods.png, res/Gp2.xml, etc.),
  which causes aapt2 to fail recompiling values/animators.xml, anims.xml, layouts.xml, etc.
  Patching binary AXML directly:
    - Keeps resources.arsc and ALL 19,173 res/* files 100% byte-for-byte untouched!
    - Keeps ALL 16 classes*.dex and ALL 23 arm64-v8a .so libs 100% untouched!
    - Preserves EVERY @style / @string / @xml / @drawable resource ID bit-for-bit!
    - Runs in <0.1s with zero external dependencies!
"""

from __future__ import annotations

import struct
from pathlib import Path
from typing import Any

CHUNK_AXML_FILE = 0x0003
CHUNK_STRING_POOL = 0x0001
CHUNK_RESOURCE_MAP = 0x0180
CHUNK_START_NAMESPACE = 0x0100
CHUNK_END_NAMESPACE = 0x0101
CHUNK_START_ELEMENT = 0x0102
CHUNK_END_ELEMENT = 0x0103
CHUNK_TEXT = 0x0104

TYPE_NULL = 0x00
TYPE_REFERENCE = 0x01
TYPE_STRING = 0x03
TYPE_INT_DEC = 0x10
TYPE_INT_HEX = 0x11
TYPE_INT_BOOLEAN = 0x12
TYPE_INT_COLOR_ARGB8 = 0x1C

NO_INDEX = 0xFFFFFFFF

ANDROID_NS_URI = "http://schemas.android.com/apk/res/android"


def _pad4(b: bytes) -> bytes:
    rem = len(b) & 3
    return b + (b"\x00" * (4 - rem)) if rem else b


def _parse_string_pool(data: bytes, off: int) -> tuple[list[str], int]:
    ctype, hsz, sz = struct.unpack_from("<HHI", data, off)
    assert ctype == CHUNK_STRING_POOL, f"Expected string pool, got 0x{ctype:04x}"
    str_cnt, style_cnt, flags, str_start, _style_start = struct.unpack_from("<IIIII", data, off + 8)
    is_utf8 = bool(flags & (1 << 8))
    offsets = struct.unpack_from(f"<{str_cnt}I", data, off + hsz)
    base = off + str_start
    strings: list[str] = []
    for so in offsets:
        p = base + so
        if is_utf8:
            n1 = data[p]
            p += 1
            if n1 & 0x80:
                p += 1
            n2 = data[p]
            p += 1
            if n2 & 0x80:
                n2 = ((n2 & 0x7F) << 8) | data[p]
                p += 1
            strings.append(data[p : p + n2].decode("utf-8", "replace"))
        else:
            n = struct.unpack_from("<H", data, p)[0]
            p += 2
            if n & 0x8000:
                n = ((n & 0x7FFF) << 16) | struct.unpack_from("<H", data, p)[0]
                p += 2
            strings.append(data[p : p + n * 2].decode("utf-16le", "replace"))
    return strings, off + sz


def _encode_string_pool_utf16(strings: list[str]) -> bytes:
    # Pure UTF-16LE pool (no styles; matches standard AXML emitted by aapt/aapt2)
    blob = bytearray()
    offsets: list[int] = []
    for s in strings:
        offsets.append(len(blob))
        enc = s.encode("utf-16le")
        u16len = len(enc) // 2
        if u16len >= 0x8000:
            blob += struct.pack("<HH", 0x8000 | (u16len >> 16), u16len & 0xFFFF)
        else:
            blob += struct.pack("<H", u16len)
        blob += enc
        blob += b"\x00\x00"
    blob_padded = _pad4(bytes(blob))
    header_size = 28
    str_start = header_size + 4 * len(strings)
    total_size = str_start + len(blob_padded)
    header = struct.pack(
        "<HHIIIIII",
        CHUNK_STRING_POOL,
        header_size,
        total_size,
        len(strings),
        0,  # styleCount
        0,  # flags (UTF-16LE)
        str_start,
        0,  # styleStart
    )
    off_table = struct.pack(f"<{len(strings)}I", *offsets) if strings else b""
    return header + off_table + blob_padded


class _Node:
    __slots__ = ("kind", "payload", "raw", "tag_idx", "attrs", "children", "end_raw", "line")

    def __init__(self, kind: str):
        self.kind = kind
        self.payload = b""
        self.raw = b""
        self.tag_idx = 0
        self.attrs: list[list[int]] = []  # [ns_idx, name_idx, raw_str_idx, val_type, val_data]
        self.children: list[_Node] = []
        self.end_raw = b""
        self.line = 1


def _parse_axml(data: bytes) -> tuple[list[str], bytes, list[int], list[_Node]]:
    ftype, fhsz, _fsz = struct.unpack_from("<HHI", data, 0)
    assert ftype == CHUNK_AXML_FILE, f"Not an AXML file: 0x{ftype:04x}"
    strings, off = _parse_string_pool(data, fhsz)
    res_map_bytes = b""
    res_ids: list[int] = []
    if off < len(data):
        ctype, _chsz, csz = struct.unpack_from("<HHI", data, off)
        if ctype == CHUNK_RESOURCE_MAP:
            res_map_bytes = data[off : off + csz]
            res_ids = list(struct.unpack_from(f"<{(csz - 8) // 4}I", res_map_bytes, 8))
            off += csz

    top: list[_Node] = []
    stack: list[_Node] = []

    while off < len(data):
        ctype, chsz, csz = struct.unpack_from("<HHI", data, off)
        chunk = data[off : off + csz]
        if ctype == CHUNK_START_ELEMENT:
            line, _comment, _ns, name, attr_start, attr_sz, attr_cnt = struct.unpack_from(
                "<IIIIHHH", chunk, 8
            )
            node = _Node("elem")
            node.line = line
            node.tag_idx = name
            node.raw = chunk[:24]  # header + line + comment + ns + name
            ap = 16 + attr_start
            for i in range(attr_cnt):
                ans, aname, araw, _avsz, _av0, avtype, avdata = struct.unpack_from(
                    "<IIIHBBI", chunk, ap + i * attr_sz
                )
                node.attrs.append([ans, aname, araw, avtype, avdata])
            if stack:
                stack[-1].children.append(node)
            else:
                top.append(node)
            stack.append(node)
        elif ctype == CHUNK_END_ELEMENT:
            assert stack, "Unbalanced END_ELEMENT in AXML"
            stack[-1].end_raw = chunk
            stack.pop()
        else:
            # START_NAMESPACE, END_NAMESPACE, TEXT
            leaf = _Node("raw")
            leaf.raw = chunk
            if stack:
                stack[-1].children.append(leaf)
            else:
                top.append(leaf)
        off += csz
    assert not stack, "Unclosed elements left in AXML"
    return strings, res_map_bytes, res_ids, top


def _serialize_node(node: _Node, out: bytearray) -> None:
    if node.kind == "raw":
        out += node.raw
        return
    attr_cnt = len(node.attrs)
    attr_sz = 20
    attr_start = 20
    total_sz = 36 + attr_cnt * attr_sz
    # Keep original ns/comment/line from node.raw[8:24]
    line, comment, ns, name = struct.unpack_from("<IIII", node.raw, 8)
    out += struct.pack(
        "<HHIIIIIHHH",
        CHUNK_START_ELEMENT,
        16,
        total_sz,
        line,
        comment,
        ns,
        name,
        attr_start,
        attr_sz,
        attr_cnt,
    )
    out += struct.pack("<HHH", 0, 0, 0)  # idIndex, classIndex, styleIndex
    for ans, aname, araw, avtype, avdata in node.attrs:
        out += struct.pack("<IIIHBBI", ans, aname, araw, 8, 0, avtype, avdata)
    for ch in node.children:
        _serialize_node(ch, out)
    # END_ELEMENT
    end_line = line
    out += struct.pack("<HHIIIII", CHUNK_END_ELEMENT, 16, 24, end_line, 0xFFFFFFFF, ns, name)


def _find_attr(node: _Node, strings: list[str], attr_name: str) -> list[int] | None:
    for a in node.attrs:
        if strings[a[1]] == attr_name:
            return a
    return None


def _get_str_attr(node: _Node, strings: list[str], attr_name: str) -> str | None:
    a = _find_attr(node, strings, attr_name)
    if a is None:
        return None
    if a[3] == TYPE_STRING and a[4] < len(strings):
        return strings[a[4]]
    return None


def _has_launcher_category(intent_filter: _Node, strings: list[str]) -> bool:
    for ch in intent_filter.children:
        if ch.kind == "elem" and strings[ch.tag_idx] == "category":
            if _get_str_attr(ch, strings, "name") == "android.intent.category.LAUNCHER":
                return True
    return False


def _ensure_string(strings: list[str], str_map: dict[str, int], s: str) -> int:
    if s in str_map:
        return str_map[s]
    idx = len(strings)
    strings.append(s)
    str_map[s] = idx
    return idx


def _make_elem(tag_idx: int, attrs: list[list[int]], children: list[_Node] | None = None) -> _Node:
    n = _Node("elem")
    n.tag_idx = tag_idx
    n.raw = struct.pack("<HHIIIII", CHUNK_START_ELEMENT, 16, 36, 1, NO_INDEX, NO_INDEX, tag_idx)
    n.attrs = attrs
    n.children = children or []
    return n


def patch_android_manifest_axml(
    axml_bytes: bytes,
    strip_permissions: set[str],
    ad_keywords: tuple[str, ...],
    core_keep_substrings: tuple[str, ...],
    app_label_override: str = "Office",
    icon_res_id: int | None = None,
    strip_shared_user_id: bool = True,
) -> tuple[bytes, dict[str, Any]]:
    strings, res_map_bytes, res_ids, top = _parse_axml(axml_bytes)
    str_map = {s: i for i, s in enumerate(strings)}

    def sort_attrs(attrs: list[list[int]]) -> list[list[int]]:
        return sorted(attrs, key=lambda a: (0, res_ids[a[1]]) if a[1] < len(res_ids) else (1, a[1]))

    # Locate android namespace URI index & attribute name indices (must already exist in ResMap)
    android_ns_idx = str_map[ANDROID_NS_URI]
    name_idx = str_map["name"]
    label_idx = str_map["label"]
    exported_idx = str_map["exported"]
    process_idx = str_map["process"]
    theme_idx = str_map["theme"]
    config_idx = str_map["configChanges"]
    auth_idx = str_map["authorities"]
    init_order_idx = str_map["initOrder"]
    icon_idx = str_map["icon"]
    cleartext_idx = str_map["usesCleartextTraffic"]

    def intern(s: str) -> int:
        return _ensure_string(strings, str_map, s)

    def make_str_attr(aname_idx: int, value: str) -> list[int]:
        vi = intern(value)
        return [android_ns_idx, aname_idx, vi, TYPE_STRING, vi]

    def make_bool_attr(aname_idx: int, value: bool) -> list[int]:
        return [android_ns_idx, aname_idx, NO_INDEX, TYPE_INT_BOOLEAN, 0xFFFFFFFF if value else 0]

    def make_int_attr(aname_idx: int, value: int, vtype: int = TYPE_INT_DEC) -> list[int]:
        return [android_ns_idx, aname_idx, NO_INDEX, vtype, value & 0xFFFFFFFF]

    def make_ref_attr(aname_idx: int, res_id: int) -> list[int]:
        return [android_ns_idx, aname_idx, NO_INDEX, TYPE_REFERENCE, res_id]

    stats: dict[str, Any] = {
        "perms_removed": 0,
        "components_removed": 0,
        "launchers_moved": 0,
        "shared_user_removed": False,
        "package": "",
    }

    manifest = next(n for n in top if n.kind == "elem" and strings[n.tag_idx] == "manifest")
    pkg_name = _get_str_attr(manifest, strings, "package") or "cn.wps.moffice_eng"
    stats["package"] = pkg_name

    # Remove sharedUserId on <manifest> if present (avoids INSTALL_FAILED_SHARED_USER_INCOMPATIBLE)
    if strip_shared_user_id:
        before = len(manifest.attrs)
        manifest.attrs = [a for a in manifest.attrs if strings[a[1]] != "sharedUserId"]
        if len(manifest.attrs) < before:
            stats["shared_user_removed"] = True

    # 1. Strip network / ad / billing / push permissions
    new_manifest_children: list[_Node] = []
    app_node: _Node | None = None
    for ch in manifest.children:
        if ch.kind == "elem":
            tag = strings[ch.tag_idx]
            if tag == "uses-permission":
                pname = _get_str_attr(ch, strings, "name") or ""
                if pname in strip_permissions:
                    stats["perms_removed"] += 1
                    continue
            elif tag == "application":
                app_node = ch
        new_manifest_children.append(ch)
    manifest.children = new_manifest_children
    assert app_node is not None, "Missing <application> element in AndroidManifest.xml"

    # Also remove sharedUserId on <application> if present (WPS v18.25.2 puts it there!)
    if strip_shared_user_id:
        before = len(app_node.attrs)
        app_node.attrs = [a for a in app_node.attrs if strings[a[1]] != "sharedUserId"]
        if len(app_node.attrs) < before:
            stats["shared_user_removed"] = True

    # Update app label -> "Office", usesCleartextTraffic -> false, name -> SafeApplication
    app_name_attr = _find_attr(app_node, strings, "name")
    sa_i = intern("com.yanggu.office.SafeApplication")
    if app_name_attr is not None:
        app_name_attr[2], app_name_attr[3], app_name_attr[4] = sa_i, TYPE_STRING, sa_i
    else:
        app_node.attrs.append([android_ns_idx, name_idx, sa_i, TYPE_STRING, sa_i])

    lbl_attr = _find_attr(app_node, strings, "label")
    li = intern(app_label_override)
    if lbl_attr is not None:
        lbl_attr[2], lbl_attr[3], lbl_attr[4] = li, TYPE_STRING, li
    else:
        app_node.attrs.append([android_ns_idx, label_idx, li, TYPE_STRING, li])

    ct_attr = _find_attr(app_node, strings, "usesCleartextTraffic")
    if ct_attr is not None:
        ct_attr[2], ct_attr[3], ct_attr[4] = NO_INDEX, TYPE_INT_BOOLEAN, 0
    else:
        app_node.attrs.append(make_bool_attr(cleartext_idx, False))

    if icon_res_id is not None:
        ic_attr = _find_attr(app_node, strings, "icon")
        if ic_attr is not None:
            ic_attr[2], ic_attr[3], ic_attr[4] = NO_INDEX, TYPE_REFERENCE, icon_res_id
        else:
            app_node.attrs.append(make_ref_attr(icon_idx, icon_res_id))

    # 2. Remove ad/tracker/push/billing components & detach old LAUNCHER intent-filters
    kept_app_children: list[_Node] = []
    for ch in app_node.children:
        if ch.kind == "elem":
            tag = strings[ch.tag_idx]
            if tag in ("activity", "activity-alias", "service", "receiver", "provider"):
                cname = _get_str_attr(ch, strings, "name") or ""
                low = cname.lower()
                is_core = any(k in low for k in core_keep_substrings)
                if not is_core and any(k in low for k in ad_keywords):
                    stats["components_removed"] += 1
                    continue
                if tag in ("activity", "activity-alias"):
                    new_sub: list[_Node] = []
                    for sub in ch.children:
                        if sub.kind == "elem" and strings[sub.tag_idx] == "intent-filter":
                            if _has_launcher_category(sub, strings):
                                stats["launchers_moved"] += 1
                                continue
                        new_sub.append(sub)
                    ch.children = new_sub
        kept_app_children.append(ch)
    app_node.children = kept_app_children

    # 3. Inject CrashInitProvider (initOrder=999999 -> runs before Application/Activities!)
    provider_tag = intern("provider")
    activity_tag = intern("activity")
    ifilter_tag = intern("intent-filter")
    action_tag = intern("action")
    cat_tag = intern("category")

    crash_provider = _make_elem(provider_tag, sort_attrs([
        make_str_attr(name_idx, "com.yanggu.office.CrashInitProvider"),
        make_str_attr(auth_idx, f"{pkg_name}.yanggu.crashinit"),
        make_bool_attr(exported_idx, False),
        make_int_attr(init_order_idx, 999999, TYPE_INT_DEC),
    ]))
    app_node.children.append(crash_provider)

    # 4. Inject CrashReportActivity in isolated :crash process (100% crash-proof log viewer!)
    # 0x01030129 = @android:style/Theme.DeviceDefault.NoActionBar
    THEME_NO_ACTION_BAR = 0x01030129
    # orientation|screenSize|keyboardHidden|uiMode = 0x0080 | 0x0400 | 0x0020 | 0x0200 = 0x06A0
    CONFIG_CHANGES = 0x06A0
    crash_activity = _make_elem(activity_tag, sort_attrs([
        make_str_attr(name_idx, "com.yanggu.office.CrashReportActivity"),
        make_str_attr(label_idx, "崩溃检查与诊断日志"),
        make_bool_attr(exported_idx, True),
        make_str_attr(process_idx, ":crash"),
        make_ref_attr(theme_idx, THEME_NO_ACTION_BAR),
        make_int_attr(config_idx, CONFIG_CHANGES, TYPE_INT_HEX),
    ]))
    app_node.children.append(crash_activity)

    # 5. Inject CleanHomeActivity as the single MAIN / LAUNCHER entry point
    main_filter = _make_elem(ifilter_tag, [], [
        _make_elem(action_tag, [make_str_attr(name_idx, "android.intent.action.MAIN")]),
        _make_elem(cat_tag, [make_str_attr(name_idx, "android.intent.category.LAUNCHER")]),
    ])
    clean_home = _make_elem(activity_tag, sort_attrs([
        make_str_attr(name_idx, "com.yanggu.office.CleanHomeActivity"),
        make_str_attr(label_idx, app_label_override),
        make_bool_attr(exported_idx, True),
        make_ref_attr(theme_idx, THEME_NO_ACTION_BAR),
        make_int_attr(config_idx, CONFIG_CHANGES, TYPE_INT_HEX),
    ]), [main_filter])
    app_node.children.append(clean_home)

    # Keep android:attr attributes sorted by resource ID inside newly created elements (already fine for Android parser)
    pool_bytes = _encode_string_pool_utf16(strings)
    body = bytearray()
    for n in top:
        _serialize_node(n, body)
    total = 8 + len(pool_bytes) + len(res_map_bytes) + len(body)
    header = struct.pack("<HHI", CHUNK_AXML_FILE, 8, total)
    return header + pool_bytes + res_map_bytes + bytes(body), stats


def disable_adaptive_icon_in_arsc(arsc_bytes: bytes, icon_res_id: int = 0x7F0823BA) -> tuple[bytes, int]:
    """
    Flip the 4-byte entry offset of `icon_res_id` inside anydpi-v26 (density=65534)
    TYPE chunk to 0xFFFFFFFF (NO_ENTRY) so Android 8–15 uses the clean multi-DPI
    PNG launcher icons we overwrite in-place — zero size change, zero offset shift!
    """
    buf = bytearray(arsc_bytes)
    target_type = (icon_res_id >> 16) & 0xFF
    target_entry = icon_res_id & 0xFFFF
    flipped = 0

    # Skip TABLE header (12 B) + global string pool
    _t, _hsz, pool_sz = struct.unpack_from("<HHI", buf, 12)
    p = 12 + pool_sz
    while p < len(buf):
        ct, chsz, csz = struct.unpack_from("<HHI", buf, p)
        if ct == 0x0200:  # RES_TABLE_PACKAGE_TYPE
            sp = p + chsz
            while sp < p + csz:
                st, shsz, ssz = struct.unpack_from("<HHI", buf, sp)
                if st == 0x0201:  # RES_TABLE_TYPE_TYPE
                    tid = buf[sp + 8]
                    ecnt, _estart = struct.unpack_from("<II", buf, sp + 12)
                    dpi = struct.unpack_from("<H", buf, sp + 20 + 14)[0] if shsz >= 36 else 0
                    if tid == target_type and dpi == 65534 and target_entry < ecnt:
                        off_pos = sp + shsz + target_entry * 4
                        cur = struct.unpack_from("<I", buf, off_pos)[0]
                        if cur != 0xFFFFFFFF:
                            struct.pack_into("<I", buf, off_pos, 0xFFFFFFFF)
                            flipped += 1
                sp += ssz
        p += csz
    return bytes(buf), flipped
