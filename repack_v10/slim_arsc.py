"""
Locale slimming for resources.arsc (extracted from the proven v18 Lite pipeline).
Drops foreign-language TYPE chunks (keeps default + en + zh), compacts the
global string pool, preserves ALL resource IDs byte-identically.
"""

from __future__ import annotations

import struct

KEEP_LANGS = {b"\x00\x00", b"en", b"zh"}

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
    icon_res_id: int | None = None,
    keep_langs: set[bytes] = KEEP_LANGS,
) -> tuple[bytes, dict]:
    """
    Remove unused foreign-language TYPE chunks from resources.arsc, disable the
    anydpi-v26 adaptive wrapper for `icon_res_id` (if given), and compact the
    global string pool by dropping unreferenced strings. Preserves ALL resource IDs!
    """
    t_type, t_hsz, t_sz = struct.unpack_from("<HHI", arsc_bytes, 0)
    assert t_type == 0x0002
    pkg_count = struct.unpack_from("<I", arsc_bytes, 8)[0]

    raw_strings, raw_styles, is_utf8, p = _read_pool_raw_items(arsc_bytes, t_hsz)
    icon_type = ((icon_res_id >> 16) & 0xFF) if icon_res_id is not None else -1
    icon_entry = (icon_res_id & 0xFFFF) if icon_res_id is not None else -1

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
                if tid == icon_type and dpi == 65534 and icon_entry < ecnt:
                    off_pos = shsz + icon_entry * 4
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


