#!/usr/bin/env python3
"""
Modernization repackager for legacy Office 10.3.3 (cn.wps.moffice_eng, 2018).

Strategy — keep the core document engine untouched (all classes*.dex and the
essential native libs stay byte-for-byte), strip dead weight, modernize the
manifest for current Android, rebuild & sign:

  1. Entry surgery (zip level):
       - drop META-INF/ (re-signed from scratch)
       - drop 4 dead 32-bit SDK .so libraries (getui / weibo / baidu-RC4 /
         KSO-stat; zero or unreachable loadLibrary references)
       - drop ad / push / share-SDK / online-store assets
  2. Lossless binary AndroidManifest.xml patch (patch_manifest_v10):
       targetSdk 23->28, strip 13 permissions, remove 99 components, strip the
       ksofatracking scheme filter, backfill exported, drop sharedUserId,
       usesCleartextTraffic=false, install SafeApplication crash shield +
       CrashInitProvider + :crash CrashReportActivity.
  3. resources.arsc locale slimming (default + en + zh only, IDs unchanged).
  4. Recompress kept .so with DEFLATE-9 (extractNativeLibs defaults to true).
  5. Inject classes16.dex (SafeApplication + crash trio, javac + d8).
  6. zipalign -f -p 4, apksigner sign (v1+v2+v3) and verify.

Usage:
  python3 repack_v10/repack_v10.py --apk Office_10.3.3.apk \
      --out dist/Office-10.3.3-Modern.apk
  # local structure-only dry build (no SDK tools required):
  python3 repack_v10/repack_v10.py --apk ... --out ... --dex dummy.dex --stage-only
"""

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch_manifest_v10 as PM  # noqa: E402
import slim_arsc as SA  # noqa: E402

# ---------------------------------------------------------------------------
# Entry removal policy
# ---------------------------------------------------------------------------
DROP_EXACT: set[str] = {
    "assets/dmc_config.json",                    # Cheetah/Mobvista ad config
    "assets/com.tencent.open.config.json",       # QQ share SDK config
}
DROP_PREFIXES: tuple[str, ...] = (
    "META-INF/",
    # dead 32-bit SDK native libs (see docs/APK_ANALYSIS_10.3.3.md §5)
    "lib/armeabi/libgetuiext2.so",               # Getui push (SDK absent from dex)
    "lib/armeabi/libweibosdkcore.so",            # Weibo share (component removed)
    "lib/armeabi/libBDRC4_V1_1.so",              # Baidu share RC4 (component removed)
    "lib/armeabi/libKSOStatEncryption.so",       # KSO stat encryption (0 dex refs)
    # ad / push / share-SDK assets
    "assets/tapjoy/",
    "assets/pushresources/",
    "assets/libwbsafeedit/",
    "assets/drawable-hdpi/timeline_",
    "assets/drawable-hdpi/weibosdk_",
    "assets/drawable-xhdpi/timeline_",
    "assets/drawable-xhdpi/weibosdk_",
    # online template / theme stores (require INTERNET, stripped)
    "assets/template/html/",
    "assets/theme/html/",
    # foreign-language doc templates (offline user needs default/en/zh only)
    "assets/template/ar/",
    "assets/template/iw/",
    "assets/template/ja-JP/",
    "assets/template/ru-RU/",
)

SO_PREFIX = "lib/"


def should_drop(name: str) -> bool:
    if not name or name.endswith("/"):
        return True
    if name in DROP_EXACT:
        return True
    return any(name.startswith(p) for p in DROP_PREFIXES)


# ---------------------------------------------------------------------------
# Android SDK tool discovery (CI runner has ANDROID_HOME preinstalled)
# ---------------------------------------------------------------------------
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
        jars = sorted(Path(sdk).glob("platforms/android-*/android.jar"), reverse=True)
        if jars:
            return jars[0]
    raise RuntimeError("android.jar not found under ANDROID_HOME/platforms/")


def run(cmd: list[str]) -> None:
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def compile_injected_dex(src_dir: Path, android_jar: Path, d8: Path, out_dir: Path) -> bytes:
    cls_dir = out_dir / "classes"
    cls_dir.mkdir(parents=True, exist_ok=True)
    java_files = sorted(str(p) for p in src_dir.rglob("*.java"))
    if not java_files:
        raise RuntimeError(f"No Java sources under {src_dir}")
    run([
        "javac", "-encoding", "UTF-8", "--release", "8",
        "-cp", str(android_jar), "-d", str(cls_dir), *java_files,
    ])
    class_files = sorted(str(p) for p in cls_dir.rglob("*.class"))
    run([str(d8), "--min-api", "14", "--output", str(out_dir), *class_files])
    dex = out_dir / "classes.dex"
    if not dex.exists():
        raise RuntimeError("d8 did not emit classes.dex")
    return dex.read_bytes()


def main() -> int:
    ap = argparse.ArgumentParser(description="Modernization repack of Office 10.3.3")
    ap.add_argument("--apk", type=Path, required=True, help="Input Office_10.3.3.apk")
    ap.add_argument("--out", type=Path, default=Path("dist/Office-10.3.3-Modern.apk"))
    ap.add_argument("--dex", type=Path, default=None,
                    help="Prebuilt classes16.dex (skips javac+d8; used for local dry runs)")
    ap.add_argument("--src", type=Path, default=Path(__file__).resolve().parent / "src",
                    help="Java sources for the injected dex")
    ap.add_argument("--stage-only", action="store_true",
                    help="Build the unsigned APK only (no zipalign/sign; local validation)")
    ap.add_argument("--skip-slim", action="store_true", help="Keep resources.arsc untouched")
    ap.add_argument("--keystore", type=Path, default=None)
    ap.add_argument("--ks-pass", default="android")
    ap.add_argument("--key-alias", default="androiddebugkey")
    args = ap.parse_args()

    if not args.apk.is_file():
        ap.error(f"input APK not found: {args.apk}")

    # --- prepare injected dex ------------------------------------------------
    if args.dex is not None:
        dex_bytes = args.dex.read_bytes()
        dex_source = f"prebuilt {args.dex}"
    else:
        if args.stage_only:
            ap.error("--stage-only without --dex would inject nothing; pass --dex or drop --stage-only")
        dex_bytes = None  # filled below inside tempdir
        dex_source = "javac+d8"

    stats = {
        "kept_entries": 0, "dropped_entries": 0,
        "kept_bytes": 0, "dropped_bytes": 0,
        "so_recompressed": 0, "icons": 0,
    }

    with tempfile.TemporaryDirectory(prefix="yanggu_v10_") as tmp:
        work = Path(tmp)
        if dex_bytes is None:
            dex_bytes = compile_injected_dex(args.src, find_android_jar(), find_sdk_tool("d8"), work / "dex")

        out_parent = args.out.parent
        out_parent.mkdir(parents=True, exist_ok=True)
        tmp_out = work / "staged.apk"

        with zipfile.ZipFile(args.apk, "r") as zin, \
                zipfile.ZipFile(tmp_out, "w", allowZip64=True) as zout:
            for zi in zin.infolist():
                name = zi.filename
                if should_drop(name):
                    stats["dropped_entries"] += 1
                    stats["dropped_bytes"] += zi.file_size
                    continue
                data = zin.read(name)

                if name == "AndroidManifest.xml":
                    data, mstats = PM.patch_manifest(data)
                    print(f"[manifest] {mstats}")
                elif name == "resources.arsc" and not args.skip_slim:
                    data, astats = SA.slim_arsc_locales(data)
                    saved = astats["orig_bytes"] - astats["new_bytes"]
                    print(f"[arsc] locales slimmed: {astats['dropped_chunks']} chunks dropped, "
                          f"strings {astats['orig_strings']} -> {astats['new_strings']}, "
                          f"saved {saved:,} B ({astats['orig_bytes']:,} -> {astats['new_bytes']:,})")

                if name.startswith(SO_PREFIX) and name.endswith(".so"):
                    ctype, clevel = zipfile.ZIP_DEFLATED, 9
                    stats["so_recompressed"] += 1
                elif name == "resources.arsc":
                    ctype, clevel = zipfile.ZIP_DEFLATED, 9
                elif zi.compress_type == zipfile.ZIP_STORED:
                    ctype, clevel = zipfile.ZIP_STORED, None
                else:
                    ctype, clevel = zipfile.ZIP_DEFLATED, 9

                info = zipfile.ZipInfo(name, date_time=zi.date_time)
                info.compress_type = ctype
                info.external_attr = zi.external_attr
                if clevel is None:
                    zout.writestr(info, data)
                else:
                    zout.writestr(info, data, compress_type=ctype, compresslevel=clevel)

                stats["kept_entries"] += 1
                stats["kept_bytes"] += len(data)

            injected = zipfile.ZipInfo("classes16.dex", date_time=(2026, 12, 25, 0, 0, 0))
            injected.compress_type = zipfile.ZIP_DEFLATED
            zout.writestr(injected, dex_bytes, compresslevel=9)
            stats["kept_entries"] += 1
            stats["kept_bytes"] += len(dex_bytes)

        print(f"[zip] kept {stats['kept_entries']} entries ({stats['kept_bytes']:,} B), "
              f"dropped {stats['dropped_entries']} entries ({stats['dropped_bytes']:,} B), "
              f"so_recompressed={stats['so_recompressed']}, dex={dex_source} ({len(dex_bytes):,} B)")

        if args.stage_only:
            shutil.copyfile(tmp_out, args.out)
            size = args.out.stat().st_size
            sha = hashlib.sha256(args.out.read_bytes()).hexdigest()
            print(f"\nSTAGED (unsigned): {args.out} ({size:,} B)\nSHA-256: {sha}")
            return 0

        # --- align + sign ----------------------------------------------------
        zipalign = find_sdk_tool("zipalign")
        apksigner = find_sdk_tool("apksigner")
        aligned = work / "aligned.apk"
        run([str(zipalign), "-f", "-p", "4", str(tmp_out), str(aligned)])

        ks = args.keystore
        if ks is None:
            ks = work / "debug.keystore"
            run([
                "keytool", "-genkeypair", "-v", "-keystore", str(ks),
                "-storepass", args.ks_pass, "-alias", args.key_alias,
                "-keypass", args.ks_pass, "-keyalg", "RSA", "-keysize", "2048",
                "-validity", "10000", "-dname", "CN=YangguOffice,O=Offline,C=CN",
            ])
        run([
            str(apksigner), "sign",
            "--ks", str(ks), "--ks-pass", f"pass:{args.ks_pass}",
            "--ks-key-alias", args.key_alias,
            "--out", str(args.out), str(aligned),
        ])
        run([str(apksigner), "verify", "--verbose", str(args.out)])

    size = args.out.stat().st_size
    sha = hashlib.sha256(args.out.read_bytes()).hexdigest()
    print(f"\nSUCCESS: {args.out} ({size:,} B / {size / 1e6:.2f} MB)\nSHA-256: {sha}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
