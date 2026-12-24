#!/usr/bin/env python3
"""
Controlled A/B binary-search builder for WPS Office v18.25.2 black-screen issue.

Both APKs keep WPS's ORIGINAL cn.wps.moffice.base.KApplication, ORIGINAL
WPSCoreComponentFactory, ORIGINAL PreStartActivity, and ALL original components
(zero SafeKApplication, zero classes17.dex injected, zero component stripping!).

  Test A (Office-Lite-TestA-Safe.apk):
    - Pure arm64-v8a (drop 31.45 MB armeabi-v7a) + DEFLATE-9 .so + extractNativeLibs="true"
    - Drop META-INF/ + assets/audience_network.dex
    - Strip sharedUserId + INTERNET + AD_ID + BILLING + ACCESS_ADSERVICES_* + usesCleartextTraffic=false
    - resources.arsc: 100% UNTOUCHED (48.64 MB)

  Test B (Office-Lite-TestB-SlimARSC.apk):
    - Identical to Test A, PLUS ONLY slim_arsc_locales() (resources.arsc: 48.64 MB -> 9.98 MB)

This isolates in ONE 10-second phone test whether the black screen was caused by:
  - slim_arsc_locales() (A works, B black-screens)
  - SafeKApplication / stripped components / dropped assets (BOTH A and B work!)
  - extractNativeLibs / signature / INTERNET strip / KApplication (A itself black-screens)
"""

from __future__ import annotations

import argparse
import hashlib
import struct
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


def patch_manifest_minimal(axml_bytes: bytes) -> tuple[bytes, dict]:
    axml_bytes = S.add_extract_native_libs_true(axml_bytes)
    strings, res_map_bytes, res_ids, top = PA._parse_axml(axml_bytes)
    str_map = {s: i for i, s in enumerate(strings)}
    assert res_ids == sorted(res_ids)

    def sort_attrs(attrs: list[list[int]]) -> list[list[int]]:
        return sorted(attrs, key=lambda a: (0, res_ids[a[1]]) if a[1] < len(res_ids) else (1, a[1]))

    android_ns_idx = str_map[PA.ANDROID_NS_URI]
    cleartext_idx = str_map["usesCleartextTraffic"]
    en_idx = str_map["extractNativeLibs"]

    manifest = next(n for n in top if n.kind == "elem" and strings[n.tag_idx] == "manifest")
    stats = {"perms_removed": 0, "shared_user_removed": False, "extract_native_libs": True}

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

    app_node.attrs = [a for a in app_node.attrs if strings[a[1]] != "sharedUserId"]
    # usesCleartextTraffic=false
    a_ct = PA._find_attr(app_node, strings, "usesCleartextTraffic")
    if a_ct is not None:
        a_ct[2], a_ct[3], a_ct[4] = PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0
    else:
        app_node.attrs.append([android_ns_idx, cleartext_idx, PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0])
    # extractNativeLibs=true
    a_en = PA._find_attr(app_node, strings, "extractNativeLibs")
    if a_en is not None:
        a_en[2], a_en[3], a_en[4] = PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0xFFFFFFFF
    else:
        app_node.attrs.append([android_ns_idx, en_idx, PA.NO_INDEX, PA.TYPE_INT_BOOLEAN, 0xFFFFFFFF])
    app_node.attrs = sort_attrs(app_node.attrs)

    pool_bytes = PA._encode_string_pool_utf16(strings)
    body = bytearray()
    for n in top:
        PA._serialize_node(n, body)
    total = 8 + len(pool_bytes) + len(res_map_bytes) + len(body)
    return struct.pack("<HHI", PA.CHUNK_AXML_FILE, 8, total) + pool_bytes + res_map_bytes + bytes(body), stats


def build_variant(input_apk: Path, out_apk: Path, slim_arsc: bool, ks: Path, zipalign: Path, apksigner: Path, work: Path) -> dict:
    unsigned_apk = work / f"{out_apk.stem}_unsigned.apk"
    aligned_apk = work / f"{out_apk.stem}_aligned.apk"

    with zipfile.ZipFile(input_apk, "r") as zin, zipfile.ZipFile(
        unsigned_apk, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9, allowZip64=True
    ) as zout:
        for zi in zin.infolist():
            n = zi.filename
            if not n or n.endswith("/") or n.startswith("META-INF/") or n.startswith("lib/armeabi-v7a/"):
                continue
            if n == "assets/audience_network.dex":
                continue
            if n == "AndroidManifest.xml":
                data, mstats = patch_manifest_minimal(zin.read(n))
                ctype = zipfile.ZIP_DEFLATED
            elif n == "resources.arsc":
                orig = zin.read(n)
                if slim_arsc:
                    data, astats = S.slim_arsc_locales(orig, icon_res_ids=None)
                else:
                    data, astats = orig, {"orig_bytes": len(orig), "new_bytes": len(orig)}
                ctype = zipfile.ZIP_STORED
            elif n.endswith(".so"):
                data = zin.read(n)
                ctype = zipfile.ZIP_DEFLATED
            else:
                data = zin.read(n)
                ctype = zi.compress_type
            info = zipfile.ZipInfo(n, date_time=zi.date_time)
            info.compress_type = ctype
            info.external_attr = zi.external_attr
            zout.writestr(info, data)

    R.run([str(zipalign), "-f", "-p", "4", str(unsigned_apk), str(aligned_apk)])
    out_apk.parent.mkdir(parents=True, exist_ok=True)
    R.run([
        str(apksigner), "sign",
        "--ks", str(ks), "--ks-pass", "pass:android", "--ks-key-alias", "androiddebugkey",
        "--out", str(out_apk), str(aligned_apk),
    ])
    R.run([str(apksigner), "verify", str(out_apk)])
    sz = out_apk.stat().st_size
    sha = hashlib.sha256(out_apk.read_bytes()).hexdigest()
    return {"name": out_apk.name, "size": sz, "sha256": sha, "manifest": mstats, "arsc": astats}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input-apk", required=True, type=Path)
    ap.add_argument("--out-dir", required=True, type=Path)
    args = ap.parse_args()

    zipalign = R.find_sdk_tool("zipalign")
    apksigner = R.find_sdk_tool("apksigner")

    with tempfile.TemporaryDirectory(prefix="yanggu_ab_") as tmp:
        work = Path(tmp)
        ks = work / "debug.keystore"
        R.run([
            "keytool", "-genkeypair", "-keystore", str(ks),
            "-storepass", "android", "-alias", "androiddebugkey",
            "-keypass", "android", "-keyalg", "RSA", "-keysize", "2048",
            "-validity", "10000", "-dname", "CN=YangguOffice,O=Offline,C=CN",
        ])
        res_a = build_variant(args.input_apk, args.out_dir / "Office-Lite-TestA-Safe.apk", False, ks, zipalign, apksigner, work)
        print("BUILT A:", res_a)
        res_b = build_variant(args.input_apk, args.out_dir / "Office-Lite-TestB-SlimARSC.apk", True, ks, zipalign, apksigner, work)
        print("BUILT B:", res_b)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
