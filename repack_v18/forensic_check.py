#!/usr/bin/env python3
"""Forensic analyzer for WPS v18.25.2 black-screen / ANR on launch."""

from __future__ import annotations

import re
import struct
import subprocess
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import patch_axml as PA
import slim_official_v18 as S


def run(cmd: list[str], timeout: int = 45) -> tuple[int, str]:
    try:
        p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace", timeout=timeout)
        return p.returncode, p.stdout
    except Exception as e:
        return -99, f"EXC: {e!r}"


def dex_class_info(dex_bytes: bytes, target_desc: str) -> list[str]:
    """Minimal DEX reader: find superclass, interfaces, constructors & methods of target_desc."""
    out = []
    if len(dex_bytes) < 0x70 or dex_bytes[:4] != b"dex\n":
        return out
    string_ids_sz, string_ids_off = struct.unpack_from("<II", dex_bytes, 56)
    type_ids_sz, type_ids_off = struct.unpack_from("<II", dex_bytes, 64)
    method_ids_sz, method_ids_off = struct.unpack_from("<II", dex_bytes, 88)
    class_defs_sz, class_defs_off = struct.unpack_from("<II", dex_bytes, 96)

    def read_uleb128(pos: int) -> tuple[int, int]:
        res = 0
        shift = 0
        while True:
            b = dex_bytes[pos]; pos += 1
            res |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
        return res, pos

    def get_str(idx: int) -> str:
        if idx >= string_ids_sz:
            return "?"
        off = struct.unpack_from("<I", dex_bytes, string_ids_off + idx * 4)[0]
        _u16len, p = read_uleb128(off)
        end = dex_bytes.find(b"\x00", p)
        return dex_bytes[p:end].decode("utf-8", "replace")

    def get_type(idx: int) -> str:
        if idx >= type_ids_sz:
            return "?"
        return get_str(struct.unpack_from("<I", dex_bytes, type_ids_off + idx * 4)[0])

    for i in range(class_defs_sz):
        c_idx, acc, sup_idx, _iface, _src, _ann, cdata_off, _sval = struct.unpack_from(
            "<IIIIIIII", dex_bytes, class_defs_off + i * 32
        )
        cname = get_type(c_idx)
        if cname == target_desc:
            out.append(f"  CLASS {cname} (access=0x{acc:x}) extends {get_type(sup_idx)}")
            if cdata_off:
                p = cdata_off
                sf, p = read_uleb128(p)
                if_, p = read_uleb128(p)
                dm, p = read_uleb128(p)
                vm, p = read_uleb128(p)
                for _ in range(sf + if_):
                    _, p = read_uleb128(p)
                    _, p = read_uleb128(p)
                mid = 0
                for _ in range(dm):
                    diff, p = read_uleb128(p)
                    mid += diff
                    macc, p = read_uleb128(p)
                    _code, p = read_uleb128(p)
                    _mc, mp, mn = struct.unpack_from("<HHI", dex_bytes, method_ids_off + mid * 8)
                    out.append(f"    direct: {get_str(mn)} (acc=0x{macc:x}, proto={mp})")
                mid = 0
                for _ in range(vm):
                    diff, p = read_uleb128(p)
                    mid += diff
                    macc, p = read_uleb128(p)
                    _code, p = read_uleb128(p)
                    _mc, mp, mn = struct.unpack_from("<HHI", dex_bytes, method_ids_off + mid * 8)
                    out.append(f"    virt  : {get_str(mn)} (acc=0x{macc:x}, proto={mp})")
    return out


def main() -> int:
    orig_apk = Path(sys.argv[1])
    slim_apk = Path(sys.argv[2])
    aapt2 = sys.argv[3]
    zipalign = sys.argv[4]

    lines: list[str] = []
    def log(s: str) -> None:
        print(s)
        lines.append(s)

    log("=== 1. zipalign -c -v 4 check (resources.arsc + manifest) ===")
    rc, out = run([zipalign, "-c", "-v", "4", str(slim_apk)])
    log(f"zipalign rc={rc}")
    for l in out.splitlines():
        if any(k in l for k in ("resources.arsc", "AndroidManifest.xml", "Verification", "FAILED", "BAD", "classes17")):
            log("  " + l)

    log("\n=== 2. aapt2 dump resources (SLIM APK full validation!) ===")
    try:
        p = subprocess.run([aapt2, "dump", "resources", str(slim_apk)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
        stderr_txt = p.stderr.decode("utf-8", "replace")
        stdout_bytes = len(p.stdout)
        log(f"aapt2 dump resources rc={p.returncode}, stdout_bytes={stdout_bytes}, stderr_bytes={len(stderr_txt)}")
        if stderr_txt.strip():
            log("  STDERR:\n" + "\n".join(stderr_txt.splitlines()[:40]))
    except Exception as e:
        log(f"aapt2 dump resources EXC: {e!r}")

    log("\n=== 3. aapt2 dump xmltree AndroidManifest.xml (ORIG vs SLIM <application> + launchers) ===")
    for label, apk in (("ORIG", orig_apk), ("SLIM", slim_apk)):
        rc, out = run([aapt2, "dump", "xmltree", str(apk), "--file", "AndroidManifest.xml"])
        log(f"--- {label} (rc={rc}) ---")
        app_block = []
        in_app = False
        for l in out.splitlines():
            if "E: application " in l:
                in_app = True
                app_block.append(l)
                continue
            if in_app:
                if l.startswith("      A: "):
                    app_block.append(l)
                else:
                    in_app = False
        log("\n".join(app_block[:50]))
        # Show PreStartActivity & CrashReportActivity & SafeApplication
        lines_out = out.splitlines()
        for i, l in enumerate(lines_out):
            if any(k in l for k in ("PreStartActivity\"", "PreStartActivity2\"", "CrashInitProvider", "CrashReportActivity", "oversea_scanner_launcher")):
                log(f"  [line {i}] " + "\n  ".join(lines_out[max(0, i-2):min(len(lines_out), i+14)]))

    log("\n=== 4. DEX check: KApplication vs OfficeApp vs PreStartActivity ===")
    targets = [
        "Lcn/wps/moffice/base/KApplication;",
        "Lcn/wps/moffice/OfficeApp;",
        "Lcn/wps/moffice/documentmanager/PreStartActivity;",
        "Lcn/wps/moffice/documentmanager/PreStartActivity2;",
    ]
    with zipfile.ZipFile(orig_apk) as zf:
        for n in sorted(zf.namelist()):
            if re.fullmatch(r"classes\d*\.dex", n):
                d = zf.read(n)
                for t in targets:
                    if t.encode() in d:
                        info = dex_class_info(d, t)
                        if info:
                            log(f"[{n}]")
                            for l in info[:45]:
                                log(l)

    log("\n=== 5. Check ORIG AndroidManifest res_ids sorting & SLIM res_ids sorting ===")
    for label, apk in (("ORIG", orig_apk), ("SLIM", slim_apk)):
        with zipfile.ZipFile(apk) as zf:
            ms, _, rids, mt = PA._parse_axml(zf.read("AndroidManifest.xml"))
        log(f"  {label}: str_cnt={len(ms)}, res_ids_len={len(rids)}, sorted={rids==sorted(rids)}")
        if rids != sorted(rids):
            log(f"    last 8 res_ids: {[hex(x) for x in rids[-8:]]}")

    log("\n=== 6. Check EXTRA_DROP_PREFIXES references in DEX & dropped files list ===")
    with zipfile.ZipFile(orig_apk) as zf:
        dropped_extra = [zi.filename for zi in zf.infolist() if any(zi.filename.startswith(p) for p in S.EXTRA_DROP_PREFIXES)]
        log(f"  EXTRA_DROP count={len(dropped_extra)}, sample={dropped_extra[:25]}")
        # Check which prefixes appear in DEX strings
        dex_blob = b"".join(zf.read(n) for n in zf.namelist() if re.fullmatch(r"classes\d*\.dex", n))
        for p in ("lottie/", "h5-plugins/", "entryurl/", "jssdk.zip", "tt_mime_type.pro", "user_pop_banner.json", "audience_network.dex", "premium_center", "AiToolsWebview", "chatpdf", "normalTranslate"):
            cnt = dex_blob.count(p.encode())
            log(f"  DEX mentions '{p}': {cnt}")

    log("\n=== 7. Check res/kNa.xml & launcher icon in SLIM APK ===")
    rc, out = run([aapt2, "dump", "xmltree", str(slim_apk), "--file", "res/kNa.xml"])
    log(f"res/kNa.xml rc={rc}:\n{out[:1200]}")

    log("\n=== 8. Check resources.arsc header & string-pool flags (ORIG vs SLIM) ===")
    for label, apk in (("ORIG", orig_apk), ("SLIM", slim_apk)):
        with zipfile.ZipFile(apk) as zf:
            arsc = zf.read("resources.arsc")
            zi = zf.getinfo("resources.arsc")
        tt, th, ts = struct.unpack_from("<HHI", arsc, 0)
        pt, ph, ps = struct.unpack_from("<HHI", arsc, th)
        sc, stc, fl, ss, sts = struct.unpack_from("<IIIII", arsc, th + 8)
        log(f"  {label}: compress_type={zi.compress_type}, arsc_len={len(arsc)}, hdr_ts={ts}, pool_sz={ps}, sc={sc}, stc={stc}, flags=0x{fl:x}, ss={ss}, sts={sts}")

    Path("artifacts/forensic.txt").parent.mkdir(parents=True, exist_ok=True)
    Path("artifacts/forensic.txt").write_text("\n".join(lines), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
