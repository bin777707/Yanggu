#!/usr/bin/env python3
"""
Route B Pure-Offline Single-APK Repackager for WPS Office v18.25.2 (cn.wps.moffice_eng).

Strategy ("keep core engine untouched, wrap with clean MD2 home UI & strip bloat"):
  1. Merge office-oth.zip + officeA-res+lib.zip into one base APK (keeping classes.dex..classes16.dex
     and ALL 23 arm64-v8a core native .so libraries completely untouched!).
  2. Drop 31.45 MB legacy 32-bit armeabi-v7a/*.so + Meta audience_network.dex (3.29 MB)
     + promo/billing/ad properties & banners (keeps rect_detect_v3.zip, model.tnn, numfmt, dict, etc.).
  3. Decode ONLY AndroidManifest.xml with apktool (preserving classes*.dex untouched via -s):
       - Remove 21 network / ad / billing / push / overlay permissions (OS-enforced pure offline!).
       - Remove ~102 ad / tracker / push / billing <activity>, <service>, <receiver>, <provider> entries.
       - Move MAIN / LAUNCHER from WPS's bloated PreStartActivity / oversea_scanner_launcher
         to our clean native MD2 com.yanggu.office.CleanHomeActivity.
       - Replace launcher icon with user-approved #E95144 folded-paper W icon.
       - Set app label cleanly to "Office".
  4. Compile repack_v18/src/com/yanggu/office/CleanHomeActivity.java -> classes17.dex via javac + d8.
  5. Rebuild APK, zipalign, sign with apksigner, emit SHA-256 and exact byte savings report.

Use --dry-run to audit both archives without requiring apktool/d8/apksigner.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ANDROID_NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ANDROID_NS)

STRIP_PERMISSIONS = {
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.CHANGE_NETWORK_STATE",
    "android.permission.CHANGE_WIFI_STATE",
    "android.permission.ACCESS_ADSERVICES_AD_ID",
    "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
    "android.permission.ACCESS_ADSERVICES_TOPICS",
    "android.permission.GET_ACCOUNTS",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.NFC",
    "com.android.vending.BILLING",
    "com.applovin.array.apphub.permission.BIND_APPHUB_SERVICE",
    "com.google.android.c2dm.permission.RECEIVE",
    "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
    "com.google.android.gms.permission.AD_ID",
    "com.google.android.providers.gsf.permission.READ_GSERVICES",
    "com.google.android.providers.gsf.permission.WRITE_GSERVICES",
    "com.miui.systemAdSolution.LOCAL_AD_PROVIDER",
    "com.miui.systemAdSolution.adSwitch.PROVIDER",
    "miui.permission.ACCESS_CAST_PROVIDER",
    "miui.permission.ACCESS_MILINK_CAST",
}

AD_COMPONENT_KEYWORDS = (
    "facebook", "applovin", "bytedance", "pangle", "unity3d", "mopub",
    "ironsource", "vungle", "admob", "gms.ads", "firebase", "crashlytics",
    "billing", "com.adjust.", "appsflyer", "ad_services", "adservices",
    "measurement", "analytics", "push", "fcm", "messaging", "mipush",
    "huawei", "oppo", "vivo", "meizu", "getui", "umeng", "sensorsdata",
    "bugly", "apminsight", "omid", "mbridge", "mintegral", "chartboost",
    "inmobi", "liftoff", "fyber", "tapjoy", "criteo", "pubmatic",
    "verizon", "yahoo", "smaato", "bidmachine", "yandex", "mobilefuse",
    "amazon.device.ads", "zeus.gmc", "ttsdk", "bykv", "miglobaladsdk",
)

DROP_ENTRY_PREFIXES = (
    "META-INF/",
    "lib/armeabi-v7a/",
    "assets/audience_network.dex",
    "assets/user_pop_banner.json",
    "assets/premium_center/",
    "assets/AiToolsWebview/",
    "assets/chatpdf/",
    "assets/normalTranslate/",
    "assets/streamingTranslation/",
    "assets/help/",
    "billing.properties",
    "firebase-",
    "play-services-ads",
    "play-services-measurement",
    "play-services-analytics",
    "play-services-tagmanager",
    "play-services-clearcut",
    "play-services-cloud-messaging",
    "user-messaging-platform.properties",
    "client_analytics.proto",
)

# Zip entries that should remain uncompressed (STORE) for Android 11+ compatibility
NO_COMPRESS_EXTS = (".so", ".arsc")


def strip_root_prefix(name: str, expected_prefix: str) -> str:
    if name.startswith(expected_prefix):
        return name[len(expected_prefix):]
    return name


def should_drop_entry(rel: str) -> bool:
    if not rel or rel.endswith("/"):
        return True
    for p in DROP_ENTRY_PREFIXES:
        if rel.startswith(p):
            return True
    return False


def build_base_merged_apk(oth_zip: Path, reslib_zip: Path, out_apk: Path, dry_run: bool) -> dict:
    stats = {"kept": 0, "dropped": 0, "kept_bytes": 0, "dropped_bytes": 0}
    seen = set()

    def iter_zip(zp: Path, root: str):
        with zipfile.ZipFile(zp) as zf:
            for zi in zf.infolist():
                rel = strip_root_prefix(zi.filename, root)
                if not rel or rel.endswith("/"):
                    continue
                if should_drop_entry(rel):
                    stats["dropped"] += 1
                    stats["dropped_bytes"] += zi.file_size
                    continue
                if rel in seen:
                    continue
                seen.add(rel)
                stats["kept"] += 1
                stats["kept_bytes"] += zi.file_size
                if not dry_run:
                    yield rel, zf.read(zi.filename)

    if dry_run:
        list(iter_zip(oth_zip, "office-oth/"))
        list(iter_zip(reslib_zip, "officeA-res+lib/"))
        return stats

    with zipfile.ZipFile(out_apk, "w", allowZip64=True) as zout:
        for rel, data in iter_zip(oth_zip, "office-oth/"):
            ctype = zipfile.ZIP_STORED if rel.endswith(NO_COMPRESS_EXTS) else zipfile.ZIP_DEFLATED
            zout.writestr(rel, data, compress_type=ctype)
        for rel, data in iter_zip(reslib_zip, "officeA-res+lib/"):
            ctype = zipfile.ZIP_STORED if rel.endswith(NO_COMPRESS_EXTS) else zipfile.ZIP_DEFLATED
            zout.writestr(rel, data, compress_type=ctype)
    return stats


CORE_KEEP_SUBSTRINGS = (
    "documentmanager",
    "prestartactivity",
    "kapplication",
    "newscanactivity",
    "startpdfhomeactivity",
    "pdf_edit",
    "pdf_sign",
    "pdf_fill_form",
    "doc2pdf",
    "doc2longpic",
    "img2pdf",
)


def patch_manifest(manifest_path: Path) -> dict:
    tree = ET.parse(manifest_path)
    root = tree.getroot()
    pkg_name = root.attrib.get("package", "cn.wps.moffice_eng")
    name_attr = f"{{{ANDROID_NS}}}name"
    label_attr = f"{{{ANDROID_NS}}}label"
    icon_attr = f"{{{ANDROID_NS}}}icon"
    exported_attr = f"{{{ANDROID_NS}}}exported"
    theme_attr = f"{{{ANDROID_NS}}}theme"
    extract_attr = f"{{{ANDROID_NS}}}extractNativeLibs"
    cleartext_attr = f"{{{ANDROID_NS}}}usesCleartextTraffic"

    stats = {"perms_removed": 0, "components_removed": 0, "launchers_moved": 0}

    # 1. Strip network/ad/billing/push permissions (OS-enforced pure offline!)
    for elem in list(root.findall("uses-permission")):
        pname = elem.attrib.get(name_attr, "")
        if pname in STRIP_PERMISSIONS:
            root.remove(elem)
            stats["perms_removed"] += 1

    app = root.find("application")
    if app is None:
        raise RuntimeError("Missing <application> element in AndroidManifest.xml")

    app.attrib[label_attr] = "Office"
    app.attrib[extract_attr] = "true"
    app.attrib[cleartext_attr] = "false"
    app.attrib[icon_attr] = "@mipmap/ic_launcher_yanggu"

    # 2. Remove ad/tracker/push/billing components & detach old LAUNCHER filters
    for child in list(app):
        tag = child.tag
        if tag in ("activity", "activity-alias", "service", "receiver", "provider"):
            cname = child.attrib.get(name_attr, "")
            low = cname.lower()
            is_core = any(k in low for k in CORE_KEEP_SUBSTRINGS)
            if not is_core and any(k in low for k in AD_COMPONENT_KEYWORDS):
                app.remove(child)
                stats["components_removed"] += 1
                continue
            if tag in ("activity", "activity-alias"):
                for intent_filter in list(child.findall("intent-filter")):
                    has_launcher = any(
                        cat.attrib.get(name_attr) == "android.intent.category.LAUNCHER"
                        for cat in intent_filter.findall("category")
                    )
                    if has_launcher:
                        child.remove(intent_filter)
                        stats["launchers_moved"] += 1

    # 3. Earliest-startup crash logger provider (runs BEFORE Application/Activities)
    ET.SubElement(app, "provider", {
        name_attr: "com.yanggu.office.CrashInitProvider",
        f"{{{ANDROID_NS}}}authorities": f"{pkg_name}.yanggu.crashinit",
        exported_attr: "false",
        f"{{{ANDROID_NS}}}initOrder": "999999",
    })

    # 4. Built-in crash report viewer (one-tap Copy Log)
    ET.SubElement(app, "activity", {
        name_attr: "com.yanggu.office.CrashReportActivity",
        label_attr: "崩溃检查与诊断日志",
        exported_attr: "true",
        theme_attr: "@android:style/Theme.DeviceDefault.NoActionBar",
        f"{{{ANDROID_NS}}}configChanges": "orientation|screenSize|keyboardHidden|uiMode",
    })

    # 5. Add our pure local MD2 CleanHomeActivity as the single MAIN / LAUNCHER
    home = ET.SubElement(app, "activity", {
        name_attr: "com.yanggu.office.CleanHomeActivity",
        label_attr: "Office",
        exported_attr: "true",
        theme_attr: "@android:style/Theme.DeviceDefault.NoActionBar",
        f"{{{ANDROID_NS}}}configChanges": "orientation|screenSize|keyboardHidden|uiMode",
    })
    flt = ET.SubElement(home, "intent-filter")
    ET.SubElement(flt, "action", {name_attr: "android.intent.action.MAIN"})
    ET.SubElement(flt, "category", {name_attr: "android.intent.category.LAUNCHER"})

    tree.write(manifest_path, encoding="utf-8", xml_declaration=True)
    return stats


def inject_approved_icons(decoded_dir: Path, icon_res_root: Path) -> int:
    copied = 0
    for density in ("mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"):
        src = icon_res_root / f"mipmap-{density}" / "ic_launcher.png"
        if src.exists():
            dst_dir = decoded_dir / "res" / f"mipmap-{density}"
            dst_dir.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst_dir / "ic_launcher_yanggu.png")
            copied += 1
    return copied


def compile_clean_home_dex(src_java_or_dir: Path, android_jar: Path, d8_bin: Path, out_dex_dir: Path) -> Path:
    cls_dir = out_dex_dir / "classes"
    cls_dir.mkdir(parents=True, exist_ok=True)
    if src_java_or_dir.is_dir():
        java_files = sorted(str(p) for p in src_java_or_dir.rglob("*.java"))
    else:
        java_files = sorted(str(p) for p in src_java_or_dir.parent.rglob("*.java"))
    if not java_files:
        raise RuntimeError(f"No Java sources found under {src_java_or_dir}")
    run([
        "javac", "-encoding", "UTF-8", "--release", "8", "-cp", str(android_jar),
        "-d", str(cls_dir), *java_files,
    ])
    class_files = sorted(str(p) for p in cls_dir.rglob("*.class"))
    run([str(d8_bin), "--min-api", "23", "--output", str(out_dex_dir), *class_files])
    dex = out_dex_dir / "classes.dex"
    if not dex.exists():
        raise RuntimeError("d8 did not emit classes.dex")
    return dex


def run(cmd: list[str]) -> None:
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def find_sdk_tool(name: str) -> Path:
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or ""
    if sdk:
        matches = sorted(Path(sdk).glob(f"build-tools/*/{name}"), reverse=True)
        if matches:
            return matches[0]
    found = shutil.which(name)
    if found:
        return Path(found)
    raise RuntimeError(f"Required Android SDK tool not found: {name}")


def find_android_jar() -> Path:
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or ""
    if sdk:
        for pref in ("android-35", "android-34"):
            p = Path(sdk) / "platforms" / pref / "android.jar"
            if p.exists():
                return p
        jars = sorted(
            (p for p in Path(sdk).glob("platforms/android-*/android.jar") if "beta" not in p.parent.name.lower()),
            reverse=True,
        )
        if jars:
            return jars[0]
        jars = sorted(Path(sdk).glob("platforms/android-*/android.jar"), reverse=True)
        if jars:
            return jars[0]
    raise RuntimeError("android.jar not found under ANDROID_HOME/platforms/")


def main() -> int:
    parser = argparse.ArgumentParser(description="Repack WPS v18.25.2 into a pure-offline single APK with MD2 home UI.")
    parser.add_argument("--oth", type=Path, default=None, help="Path to office-oth.zip")
    parser.add_argument("--reslib", type=Path, default=None, help="Path to officeA-res+lib.zip")
    parser.add_argument("--merged-apk", type=Path, default=None, help="Pre-merged slim base APK/ZIP (skips step 1 merge)")
    parser.add_argument("--out", default=Path("Office-Pure-Offline-v18.25.2-arm64.apk"), type=Path)
    parser.add_argument("--icon-res", default=Path("office_md2/android/app/src/main/res"), type=Path)
    parser.add_argument("--home-java", default=Path("repack_v18/src/com/yanggu/office/CleanHomeActivity.java"), type=Path)
    parser.add_argument("--apktool", default="apktool")
    parser.add_argument("--keystore", type=Path, default=None)
    parser.add_argument("--ks-pass", default="android")
    parser.add_argument("--key-alias", default="androiddebugkey")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    if args.merged_apk is None and (args.oth is None or args.reslib is None):
        parser.error("Either --merged-apk or both --oth and --reslib are required")

    if args.dry_run:
        st = build_base_merged_apk(args.oth, args.reslib, args.out, dry_run=True)
        print(f"[DRY RUN] Kept {st['kept']} entries ({st['kept_bytes']/1e6:.2f} MB), "
              f"Dropped {st['dropped']} entries ({st['dropped_bytes']/1e6:.2f} MB)")
        return 0

    zipalign = find_sdk_tool("zipalign")
    apksigner = find_sdk_tool("apksigner")
    d8 = find_sdk_tool("d8")
    android_jar = find_android_jar()

    with tempfile.TemporaryDirectory(prefix="yanggu_repack_") as tmp:
        work = Path(tmp)
        merged_apk = args.merged_apk if args.merged_apk is not None else (work / "merged_base.apk")
        decoded = work / "decoded"
        rebuilt_apk = work / "rebuilt.apk"
        with_dex_apk = work / "with_dex.apk"
        aligned_apk = work / "aligned.apk"
        dex_out = work / "dex_out"

        if args.merged_apk is not None:
            print(f"1/6 Using pre-merged slim base APK: {merged_apk} ({merged_apk.stat().st_size:,} B)")
        else:
            print("1/6 Merging office-oth.zip + officeA-res+lib.zip (arm64-v8a only, ad bloat stripped)...")
            mstats = build_base_merged_apk(args.oth, args.reslib, merged_apk, dry_run=False)
            print(f"    Kept {mstats['kept']} entries ({mstats['kept_bytes']/1e6:.2f} MB), "
                  f"dropped {mstats['dropped']} entries ({mstats['dropped_bytes']/1e6:.2f} MB)")

        print("2/5 Patching binary AndroidManifest.xml losslessly (keeps resources.arsc + all 16 DEX + all 23 arm64 .so untouched)...")
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import patch_axml

        icon_map = {
            "res/b_O.png": args.icon_res / "mipmap-mdpi" / "ic_launcher.png",
            "res/jM_.png": args.icon_res / "mipmap-mdpi" / "ic_launcher.png",
            "res/juY.png": args.icon_res / "mipmap-hdpi" / "ic_launcher.png",
            "res/t3u.png": args.icon_res / "mipmap-xhdpi" / "ic_launcher.png",
            "res/PSw.png": args.icon_res / "mipmap-xxhdpi" / "ic_launcher.png",
            "res/Gqe.png": args.icon_res / "mipmap-xxxhdpi" / "ic_launcher.png",
        }
        icon_bytes = {k: v.read_bytes() for k, v in icon_map.items() if v.exists()}

        print("3/5 Compiling CleanHomeActivity + CrashLogger + CrashInitProvider + CrashReportActivity -> classes17.dex...")
        dex17 = compile_clean_home_dex(args.home_java, android_jar, d8, dex_out)

        print("4/5 Reassembling single pure-offline APK (injecting classes17.dex + #E95144 folded-paper W icons)...")
        icons_swapped = 0
        with zipfile.ZipFile(merged_apk, "r") as zin, zipfile.ZipFile(with_dex_apk, "w", allowZip64=True) as zout:
            for zi in zin.infolist():
                name = zi.filename
                if name.startswith("META-INF/"):
                    continue
                if name == "AndroidManifest.xml":
                    orig = zin.read(name)
                    data, pstats = patch_axml.patch_android_manifest_axml(
                        orig,
                        strip_permissions=STRIP_PERMISSIONS,
                        ad_keywords=AD_COMPONENT_KEYWORDS,
                        core_keep_substrings=CORE_KEEP_SUBSTRINGS,
                        app_label_override="Office",
                        strip_shared_user_id=True,
                    )
                    print(
                        f"    Manifest patched: perms_removed={pstats['perms_removed']}, "
                        f"components_removed={pstats['components_removed']}, "
                        f"launchers_moved={pstats['launchers_moved']}, "
                        f"shared_user_removed={pstats['shared_user_removed']}"
                    )
                    ctype = zipfile.ZIP_DEFLATED
                elif name == "resources.arsc":
                    orig = zin.read(name)
                    data, flipped = patch_axml.disable_adaptive_icon_in_arsc(orig, 0x7F0823BA)
                    print(f"    resources.arsc: disabled anydpi-v26 adaptive icon wrapper (flipped={flipped}, size unchanged={len(data) == len(orig)})")
                    ctype = zipfile.ZIP_STORED
                elif name in icon_bytes:
                    data = icon_bytes[name]
                    ctype = zi.compress_type
                    icons_swapped += 1
                else:
                    data = zin.read(name)
                    ctype = zipfile.ZIP_STORED if name.endswith(NO_COMPRESS_EXTS) else zi.compress_type
                info = zipfile.ZipInfo(name, date_time=zi.date_time)
                info.compress_type = ctype
                info.external_attr = zi.external_attr
                zout.writestr(info, data)
            zout.write(dex17, "classes17.dex", compress_type=zipfile.ZIP_DEFLATED)
        print(f"    Swapped {icons_swapped}/{len(icon_map)} launcher icon PNGs with approved #E95144 folded-paper W")

        print("5/5 Aligning & signing final single offline APK...")
        run([str(zipalign), "-f", "-p", "4", str(with_dex_apk), str(aligned_apk)])

        ks = args.keystore
        if ks is None:
            ks = work / "debug.keystore"
            run([
                "keytool", "-genkeypair", "-v", "-keystore", str(ks),
                "-storepass", "android", "-alias", "androiddebugkey",
                "-keypass", "android", "-keyalg", "RSA", "-keysize", "2048",
                "-validity", "10000", "-dname", "CN=YangguOffice,O=Offline,C=CN",
            ])

        args.out.parent.mkdir(parents=True, exist_ok=True)
        run([
            str(apksigner), "sign",
            "--ks", str(ks),
            "--ks-pass", f"pass:{args.ks_pass}",
            "--ks-key-alias", args.key_alias,
            "--out", str(args.out),
            str(aligned_apk),
        ])
        run([str(apksigner), "verify", "--verbose", str(args.out)])

    size = args.out.stat().st_size
    sha = hashlib.sha256(args.out.read_bytes()).hexdigest()
    print(f"\nSUCCESS: {args.out} ({size} B / {size/1e6:.2f} MB)\nSHA-256: {sha}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
