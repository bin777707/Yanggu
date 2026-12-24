#!/usr/bin/env python3
"""Quick CI audit: list every single component/perm/asset removed from official WPS v18.25.2
plus check KApplication/KSupportApplication/PreStartActivity/PreProcessActivity in DEX."""
from __future__ import annotations
import re, struct, subprocess, sys, zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch_axml as PA
import repack_offline_v18 as R
import slim_official_v18 as S


def main() -> int:
    orig_apk = Path(sys.argv[1])
    out: list[str] = []
    def log(s: str) -> None: out.append(s)

    with zipfile.ZipFile(orig_apk) as zf:
        axml = zf.read("AndroidManifest.xml")
        ms, _, rids, mt = PA._parse_axml(axml)
        mm = next(n for n in mt if n.kind == "elem" and ms[n.tag_idx] == "manifest")
        ma = next(n for n in mm.children if n.kind == "elem" and ms[n.tag_idx] == "application")

        log("=== 1. ALL <application> attrs in ORIG ===")
        for a in ma.attrs:
            val = ms[a[4]] if a[3] == 3 else (hex(a[4]) if a[3] in (1, 17, 18) else a[4])
            log(f"  {ms[a[1]]} (t={a[3]}) = {val}")

        log("\n=== 2. REMOVED PERMISSIONS ===")
        for ch in mm.children:
            if ch.kind == "elem" and ms[ch.tag_idx] == "uses-permission":
                pn = PA._get_str_attr(ch, ms, "name") or ""
                if pn in R.STRIP_PERMISSIONS:
                    log(f"  - {pn}")

        log("\n=== 3. REMOVED COMPONENTS (check if ANY WPS core component got hit!) ===")
        removed = []
        for ch in ma.children:
            if ch.kind == "elem" and ms[ch.tag_idx] in ("activity", "activity-alias", "service", "receiver", "provider"):
                tag = ms[ch.tag_idx]
                cn = PA._get_str_attr(ch, ms, "name") or ""
                low = cn.lower()
                is_core = any(k in low for k in R.CORE_KEEP_SUBSTRINGS)
                if not is_core and any(k in low for k in R.AD_COMPONENT_KEYWORDS):
                    kw = next(k for k in R.AD_COMPONENT_KEYWORDS if k in low)
                    io = PA._find_attr(ch, ms, "initOrder")
                    removed.append((tag, cn, kw, io[4] if io else None))
        log(f"Total removed: {len(removed)}")
        # Highlight any cn.wps.* removed components FIRST!
        wps_rm = [x for x in removed if "wps" in x[1].lower() or "kingsoft" in x[1].lower()]
        log(f"\n--- WPS/KINGSOFT components removed ({len(wps_rm)}) ---")
        for tag, cn, kw, io in wps_rm:
            log(f"  [{tag}] {cn}  (matched '{kw}', initOrder={io})")
        log(f"\n--- Non-WPS providers removed ---")
        for tag, cn, kw, io in removed:
            if tag == "provider" and x_not_wps(cn):
                log(f"  [provider] {cn}  (matched '{kw}', initOrder={io})")

        log("\n=== 4. ALL DEX-DROPPED / ASSET-DROPPED ENTRIES ===")
        has_arm64 = any(n.startswith("lib/arm64-v8a/") and n.endswith(".so") for n in zf.namelist())
        has_v7a = any(n.startswith("lib/armeabi-v7a/") and n.endswith(".so") for n in zf.namelist())
        dropped_non_lib = []
        for zi in zf.infolist():
            n = zi.filename
            if n.startswith("META-INF/") or n.startswith("lib/armeabi-v7a/") or n.endswith("/"):
                continue
            if S.should_drop_lite_entry(n, has_arm64 and has_v7a):
                dropped_non_lib.append((zi.file_size, n))
        log(f"Non-lib/non-META-INF dropped: {len(dropped_non_lib)} ({sum(s for s,_ in dropped_non_lib)/1e6:.2f} MB)")
        for sz, n in sorted(dropped_non_lib, key=lambda x: -x[0])[:60]:
            log(f"  {sz/1024:7.1f} KB  {n}")

        log("\n=== 5. Check KApplication / KSupportApplication / PreProcessActivity / OfficeApp ===")
        targets = (
            "Lcn/wps/moffice/base/KApplication;",
            "Lcn/wpsx/support/KSupportApplication;",
            "Lcn/wps/moffice/main/PreProcessActivity;",
        )
        # Check which DEX mentions KApplication or KSupportApplication
        for n in sorted(zf.namelist()):
            if re.fullmatch(r"classes\d*\.dex", n):
                d = zf.read(n)
                for t in targets:
                    if t.encode() in d:
                        info = _dex_class(d, t)
                        if info:
                            log(f"[{n}] {info}")

        log("\n=== 6. Check if KSupportApplication references OfficeApp / Firebase / etc ===")
        for n in sorted(zf.namelist()):
            if re.fullmatch(r"classes\d*\.dex", n):
                d = zf.read(n)
                if b"cn.wps.moffice.OfficeApp" in d:
                    log(f"  {n}: mentions 'cn.wps.moffice.OfficeApp'")
                if b"cn.wps.moffice.base.KApplication" in d:
                    log(f"  {n}: mentions 'cn.wps.moffice.base.KApplication'")
                if b"onBaseContextAttached" in d:
                    log(f"  {n}: mentions 'onBaseContextAttached'")

    Path("/tmp/audit_culprit.txt").write_text("\n".join(out), encoding="utf-8")
    return 0


def x_not_wps(cn: str) -> bool:
    return "wps" not in cn.lower() and "kingsoft" not in cn.lower()


def _dex_class(dex_bytes: bytes, target_desc: str) -> str:
    if len(dex_bytes) < 0x70 or dex_bytes[:4] != b"dex\n":
        return ""
    s_sz, s_off = struct.unpack_from("<II", dex_bytes, 56)
    t_sz, t_off = struct.unpack_from("<II", dex_bytes, 64)
    m_sz, m_off = struct.unpack_from("<II", dex_bytes, 88)
    c_sz, c_off = struct.unpack_from("<II", dex_bytes, 96)
    def uleb(p):
        r = sh = 0
        while True:
            b = dex_bytes[p]; p += 1
            r |= (b & 0x7F) << sh
            if not (b & 0x80): return r, p
            sh += 7
    def gs(i):
        if i >= s_sz: return "?"
        o = struct.unpack_from("<I", dex_bytes, s_off + i * 4)[0]
        _, p = uleb(o)
        return dex_bytes[p:dex_bytes.find(b"\x00", p)].decode("utf-8", "replace")
    def gt(i):
        return gs(struct.unpack_from("<I", dex_bytes, t_off + i * 4)[0]) if i < t_sz else "?"
    for i in range(c_sz):
        ci, acc, si, _, _, _, co, _ = struct.unpack_from("<IIIIIIII", dex_bytes, c_off + i * 32)
        if gt(ci) == target_desc:
            methods = []
            if co:
                p = co
                sf, p = uleb(p); iff, p = uleb(p); dm, p = uleb(p); vm, p = uleb(p)
                for _ in range(sf + iff): _, p = uleb(p); _, p = uleb(p)
                mid = 0
                for _ in range(dm):
                    df, p = uleb(p); mid += df; _, p = uleb(p); _, p = uleb(p)
                    methods.append("D:" + gs(struct.unpack_from("<HHI", dex_bytes, m_off + mid * 8)[2]))
                mid = 0
                for _ in range(vm):
                    df, p = uleb(p); mid += df; _, p = uleb(p); _, p = uleb(p)
                    methods.append("V:" + gs(struct.unpack_from("<HHI", dex_bytes, m_off + mid * 8)[2]))
            return f"{target_desc} extends {gt(si)} | methods={methods[:25]}"
    return ""


if __name__ == "__main__":
    raise SystemExit(main())
