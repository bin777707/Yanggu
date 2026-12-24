#!/usr/bin/env python3
"""
Decisive C/D root-cause test + signature/anti-tamper forensic scan for WPS v18.25.2.

Test C (Office-TestC-PureReSignOnly.apk):
  - ZERO edits to AndroidManifest.xml, resources.arsc, DEX, assets, or .so!
  - ONLY strips META-INF/, zipalign -f -p 4, signs with debug keystore (v2+v3).
  - If Test C ALSO black-screens => WPS v18.25.2 has an anti-tamper signature check!

Test D (Office-TestD-NoExtractLibs.apk):
  - NO add_extract_native_libs_true() (keeps .so ZIP_STORED, untouched ResMap!)
  - Drops META-INF/, lib/armeabi-v7a/, assets/audience_network.dex
  - Uses slim_arsc_locales() (48.64 MB -> 9.98 MB)
  - Strips sharedUserId + INTERNET + AD_ID + BILLING (normal patch_axml, no ResMap edit)
  - If Test C works AND Test D works => add_extract_native_libs_true() / DEFLATE .so was the bug!
"""

from __future__ import annotations

import hashlib
import re
import struct
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch_axml as PA
import repack_offline_v18 as R
import slim_official_v18 as S

MINIMAL_OFFLINE_PERMS = {
    "android.permission.INTERNET",
    "com.google.android.gms.permission.AD_ID",
    "com.android.vending.BILLING",
    "android.permission.ACCESS_ADSERVICES_AD_ID",
    "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
    "android.permission.ACCESS_ADSERVICES_TOPICS",
    "com.google.android.c2dm.permission.RECEIVE",
    "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
    "com.applovin.array.apphub.permission.BIND_APPHUB_SERVICE",
}


def patch_manifest_no_extract_edit(axml_bytes: bytes) -> tuple[bytes, dict]:
    strings, res_map_bytes, res_ids, top = PA._parse_axml(axml_bytes)
    manifest = next(n for n in top if n.kind == "elem" and strings[n.tag_idx] == "manifest")
    stats = {"perms_removed": 0, "shared_user_removed": False}

    # Strip sharedUserId from <manifest> AND <application>
    b = len(manifest.attrs)
    manifest.attrs = [a for a in manifest.attrs if strings[a[1]] != "sharedUserId"]
    if len(manifest.attrs) < b:
        stats["shared_user_removed"] = True

    new_ch = []
    app_node = None
    for ch in manifest.children:
        if ch.kind == "elem":
            tag = strings[ch.tag_idx]
            if tag == "uses-permission":
                pn = PA._get_str_attr(ch, strings, "name") or ""
                if pn in MINIMAL_OFFLINE_PERMS:
                    stats["perms_removed"] += 1
                    continue
            elif tag == "application":
                app_node = ch
        new_ch.append(ch)
    manifest.children = new_ch
    assert app_node is not None
    b = len(app_node.attrs)
    app_node.attrs = [a for a in app_node.attrs if strings[a[1]] != "sharedUserId"]
    if len(app_node.attrs) < b:
        stats["shared_user_removed"] = True

    pool_bytes = PA._encode_string_pool_utf16(strings)
    body = bytearray()
    for n in top:
        PA._serialize_node(n, body)
    total = 8 + len(pool_bytes) + len(res_map_bytes) + len(body)
    return struct.pack("<HHI", PA.CHUNK_AXML_FILE, 8, total) + pool_bytes + res_map_bytes + bytes(body), stats


def forensic_scan(orig_apk: Path) -> str:
    lines: list[str] = []
    with zipfile.ZipFile(orig_apk) as zf:
        axml = zf.read("AndroidManifest.xml")
        ms, _, rids, mt = PA._parse_axml(axml)
        mm = next(n for n in mt if n.kind == "elem" and ms[n.tag_idx] == "manifest")
        ma = next(n for n in mm.children if n.kind == "elem" and ms[n.tag_idx] == "application")
        lines.append("=== <manifest> attrs ===")
        for a in mm.attrs:
            v = ms[a[4]] if a[3] == 3 else (hex(a[4]) if a[3] in (1, 17, 18) else a[4])
            lines.append(f"  {ms[a[1]]} = {v}")
        lines.append("=== <application> attrs ===")
        for a in ma.attrs:
            v = ms[a[4]] if a[3] == 3 else (hex(a[4]) if a[3] in (1, 17, 18) else a[4])
            lines.append(f"  {ms[a[1]]} = {v}")

        # Check original .so & .arsc compression types
        so_ctypes = {}
        for zi in zf.infolist():
            if zi.filename.endswith(".so"):
                so_ctypes[zi.compress_type] = so_ctypes.get(zi.compress_type, 0) + 1
        lines.append(f"=== ORIG .so compress_types: {so_ctypes} ===")
        lines.append(f"=== ORIG resources.arsc compress_type={zf.getinfo('resources.arsc').compress_type} ===")

        # Scan META-INF files (signature version)
        meta = [n for n in zf.namelist() if n.startswith("META-INF/")]
        lines.append(f"=== ORIG META-INF ({len(meta)}): {meta[:20]} ===")

        # Scan DEX & .so for anti-tamper / signature checks
        lines.append("=== Signature/Anti-tamper keyword scan ===")
        for n in sorted(zf.namelist()):
            if re.fullmatch(r"classes\d*\.dex", n):
                d = zf.read(n)
                hits = []
                for kw in (b"WPSCoreComponentFactory", b"checkSign", b"verifySign", b"signature_check", b"SignatureCheck", b"getPackageInfo", b"signingInfo", b"GET_SIGNING_CERTIFICATES", b"exitProcess"):
                    if kw in d:
                        hits.append(f"{kw.decode()}:{d.count(kw)}")
                if hits:
                    lines.append(f"  {n}: {', '.join(hits)}")
        for n in sorted(zf.namelist()):
            if n.startswith("lib/arm64-v8a/") and n.endswith(".so"):
                d = zf.read(n)
                hits = []
                for kw in (b"signatures", b"signingInfo", b"META-INF", b"CERT.RSA", b"anti_debug", b"frida", b"xposed", b"checkSign", b"tamper", b"sha256", b"libkwopdf", b"libdoc_encrypt"):
                    c = d.count(kw)
                    if c:
                        hits.append(f"{kw.decode()}:{c}")
                if hits:
                    lines.append(f"  {n}: {', '.join(hits)}")
    return "\n".join(lines)


def build_c(input_apk: Path, out_apk: Path, ks: Path, zipalign: Path, apksigner: Path, work: Path) -> dict:
    u = work / "c_unsigned.apk"
    a = work / "c_aligned.apk"
    with zipfile.ZipFile(input_apk, "r") as zin, zipfile.ZipFile(u, "w", allowZip64=True) as zout:
        for zi in zin.infolist():
            n = zi.filename
            if not n or n.endswith("/") or n.startswith("META-INF/"):
                continue
            info = zipfile.ZipInfo(n, date_time=zi.date_time)
            info.compress_type = zi.compress_type
            info.external_attr = zi.external_attr
            zout.writestr(info, zin.read(n))
    R.run([str(zipalign), "-f", "-p", "4", str(u), str(a)])
    R.run([str(apksigner), "sign", "--ks", str(ks), "--ks-pass", "pass:android", "--ks-key-alias", "androiddebugkey", "--out", str(out_apk), str(a)])
    R.run([str(apksigner), "verify", str(out_apk)])
    return {"name": out_apk.name, "size": out_apk.stat().st_size, "sha256": hashlib.sha256(out_apk.read_bytes()).hexdigest()}


def build_d(input_apk: Path, out_apk: Path, ks: Path, zipalign: Path, apksigner: Path, work: Path) -> dict:
    u = work / "d_unsigned.apk"
    a = work / "d_aligned.apk"
    with zipfile.ZipFile(input_apk, "r") as zin, zipfile.ZipFile(u, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9, allowZip64=True) as zout:
        for zi in zin.infolist():
            n = zi.filename
            if not n or n.endswith("/") or n.startswith("META-INF/") or n.startswith("lib/armeabi-v7a/"):
                continue
            if n == "assets/audience_network.dex":
                continue
            if n == "AndroidManifest.xml":
                data, mstats = patch_manifest_no_extract_edit(zin.read(n))
                ctype = zipfile.ZIP_DEFLATED
            elif n == "resources.arsc":
                data, astats = S.slim_arsc_locales(zin.read(n), icon_res_ids=None)
                ctype = zipfile.ZIP_STORED
            elif n.endswith(".so"):
                data = zin.read(n)
                ctype = zipfile.ZIP_STORED
            else:
                data = zin.read(n)
                ctype = zi.compress_type
            info = zipfile.ZipInfo(n, date_time=zi.date_time)
            info.compress_type = ctype
            info.external_attr = zi.external_attr
            zout.writestr(info, data)
    R.run([str(zipalign), "-f", "-p", "4", str(u), str(a)])
    R.run([str(apksigner), "sign", "--ks", str(ks), "--ks-pass", "pass:android", "--ks-key-alias", "androiddebugkey", "--out", str(out_apk), str(a)])
    R.run([str(apksigner), "verify", str(out_apk)])
    return {"name": out_apk.name, "size": out_apk.stat().st_size, "sha256": hashlib.sha256(out_apk.read_bytes()).hexdigest(), "manifest": mstats, "arsc": astats}


def main() -> int:
    input_apk = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    scan = forensic_scan(input_apk)
    Path("/tmp/cd_forensic.txt").write_text(scan, encoding="utf-8")
    print(scan)

    zipalign = R.find_sdk_tool("zipalign")
    apksigner = R.find_sdk_tool("apksigner")
    with tempfile.TemporaryDirectory(prefix="yanggu_cd_") as tmp:
        work = Path(tmp)
        ks = work / "debug.keystore"
        R.run([
            "keytool", "-genkeypair", "-keystore", str(ks),
            "-storepass", "android", "-alias", "androiddebugkey",
            "-keypass", "android", "-keyalg", "RSA", "-keysize", "2048",
            "-validity", "10000", "-dname", "CN=YangguOffice,O=Offline,C=CN",
        ])
        print("BUILT C:", build_c(input_apk, out_dir / "Office-TestC-PureReSignOnly.apk", ks, zipalign, apksigner, work))
        print("BUILT D:", build_d(input_apk, out_dir / "Office-TestD-NoExtractLibs.apk", ks, zipalign, apksigner, work))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
