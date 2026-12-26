#!/usr/bin/env python3
"""Mine doubao.com web JS bundles for API endpoints.

Usage: python3 tools/mine_doubao_bundles.py <bundles_dir> <report.md>

Extracts, from every .js file under bundles_dir (recursive):
  - IM factory endpoints  {url:"...", cmd:...}  (endpoint -> cmd constant)
  - plain POST endpoints  {url:"...", method:"POST"...}
  - genBaseURL service methods (MethodName -> /alice/... path + params)
  - literal endpoint sets (/alice/*, /im/*, /samantha/*)
  - contexts for key patterns (profile, upload, top/v1, ...)
Writes a markdown report. No third-party deps.
"""
import glob
import os
import re
import sys
from collections import Counter

KEY_PATTERNS = [
    ("profile/self", r"/alice/profile/self\""),
    ("profile/self_brief", r"/alice/profile/self_brief"),
    ("get_account_info", r"/alice/user/get_account_info"),
    ("profile_brief usage", r"profile_brief"),
    ("prepare_upload", r"/alice/resource/prepare_upload"),
    ("resource/register", r"/alice/resource/register"),
    ("pre_check_fast_upload", r"pre_check_fast_upload"),
    ("get_file_url", r"/alice/message/get_file_url"),
    ("upload/file", r"/alice/upload/file"),
    ("auth_token", r"/alice/upload/auth_token"),
    ("/top/v1", r"/top/v1"),
    ("refreshSTSToken", r"refreshSTSToken"),
    ("fingerprint_meta", r"fingerprint_meta"),
    ("image_ori build", r"image_ori:\{"),
    ("attachment_block build", r"attachment_block:\{"),
    ("BREAK_MSG cmd", r"BREAK_MSG:?\s*\d+|BREAK_MSG\s*=\s*\d+"),
    ("file_info/file_meta", r"file_info|file_meta"),
    ("FormData append", r"\.append\(['\"][^'\"]+['\"]"),
    ("creation_block stream", r"creation_block"),
    ("patch_object enum", r"patch_object"),
    ("creations image_raw", r"image_raw"),
    ("video_raw creation", r"video_raw"),
    ("creation_asset create body", r"CreateCreationAsset|creation_asset/create"),
    ("recommend body", r"CommunityCreationRecommend\(|creation/recommend"),
    ("tab_list body", r"CommunityCreationTabList\(|creation/tab_list"),
    ("AiGenImg enum", r"AiGenImg\s*[:=]"),
    ("mention_skill build", r"mention_skill"),
    ("creation send params", r"CreationTypeImage|ImageStatusSucceed"),
    ("rich media layout block", r"rich_media_layout_block|BLOCK_RICH_MEDIA"),
]


def read_files(root):
    files = glob.glob(os.path.join(root, "**", "*.js"), recursive=True)
    out = []
    for f in sorted(files):
        try:
            with open(f, encoding="utf-8", errors="ignore") as fh:
                out.append((f, fh.read()))
        except OSError:
            pass
    return out


def short(name):
    return os.path.basename(name)[:56]


def main():
    if len(sys.argv) < 3:
        print("usage: mine_doubao_bundles.py <bundles_dir> <report.md>")
        return 2
    bundles_dir, report_path = sys.argv[1], sys.argv[2]
    files = read_files(bundles_dir)
    lines = []
    lines.append("# doubao web bundle mining report")
    lines.append("")
    lines.append(f"- bundles dir: `{bundles_dir}`")
    lines.append(f"- js files: {len(files)}")
    lines.append("")

    # ---- inventory: SDK-marker files ----
    lines.append("## SDK-marker files")
    lines.append("")
    marker_hits = []
    for path, text in files:
        marks = []
        for label, pat in [
            ("refreshSTSToken", r"refreshSTSToken"),
            ("/top/v1", r"/top/v1"),
            ("imageHost", r"imageHost"),
            ("FormData", r"FormData"),
            ("prepare_upload", r"prepare_upload"),
        ]:
            c = len(re.findall(pat, text))
            if c:
                marks.append(f"{label}x{c}")
        if marks:
            marker_hits.append((short(path), len(text), ", ".join(marks)))
    for name, size, marks in sorted(marker_hits, key=lambda x: -x[1])[:40]:
        lines.append(f"- `{name}` ({size} bytes): {marks}")
    if not marker_hits:
        lines.append("- (none)")
    lines.append("")

    # ---- TOP upload SDK analysis ----
    lines.append("## TOP upload SDK analysis")
    lines.append("")
    top_files = [(p, t) for p, t in files if "refreshSTSToken" in t or "/top/v1" in t]
    if not top_files:
        lines.append("- (no file contains refreshSTSToken or /top/v1)")
    for path, text in top_files:
        fields = sorted(set(re.findall(r"\.append\(['\"]([^'\"]+)['\"]", text)) | set(re.findall(r"\.set\(['\"]([^'\"]+)['\"]", text)))
        lines.append(f"### `{short(path)}` ({len(text)} bytes)")
        lines.append(f"- FormData fields: {', '.join(fields) if fields else '(none)'}")
        for pat, label in [(r"/top/v1", "/top/v1 build"), (r"refreshSTSToken", "refreshSTSToken"),
                           (r"Authorization", "Authorization"), (r"\bsign\b", "sign"),
                           (r"hmac|sha256|sha1|md5|HMAC", "hash")]:
            shown = 0
            for m in re.finditer(pat, text):
                seg = text[max(0, m.start() - 200):m.start() + 380].replace("\n", " ")
                lines.append(f"  - [{label}] ...{seg[:580]}...")
                shown += 1
                if shown >= 2:
                    break
            if shown == 0:
                lines.append(f"  - [{label}] (none)")
        lines.append("")

    # ---- TOP SDK deep dive (definition files only) ----
    sdk_files = [(p, t) for p, t in files if "_refreshSTSToken" in t or 'key:"refreshSTSToken"' in t]
    lines.append("## TOP SDK deep dive")
    lines.append("")
    if not sdk_files:
        lines.append("- (no SDK definition file found)")
    for path, text in sdk_files:
        lines.append(f"### `{short(path)}` ({len(text)} bytes)")
        lines.append(f"- url file: {os.path.basename(path)}")
        for pat, label, before, after, maxhits in [
            (r"ApplyImageUpload", "ApplyImageUpload", 900, 1100, 3),
            (r"CommitImageUpload", "CommitImageUpload", 700, 900, 3),
            (r"addAuthorization", "addAuthorization", 300, 1600, 3),
            (r"Authorization", "Authorization hdr", 250, 700, 4),
            (r"proxyStsToken", "proxyStsToken", 350, 550, 3),
            (r"crc32", "crc32", 250, 450, 4),
            (r"\.open\(", "xhr open", 200, 350, 5),
            (r"FormData", "FormData", 250, 500, 5),
            (r"uploadId|UploadId|storeUri|StoreUri|sessionKey|SessionKey", "upload session keys", 250, 450, 4),
            (r"imageHost", "imageHost", 250, 450, 4),
            (r"phase=transfer", "TOS transfer send", 1800, 900, 3),
            (r"\?uploads|action=init", "upload init request", 1200, 700, 3),
            (r"X-Date|X-Session-Token|Content-SHA256|HMAC-SHA256", "sign constants", 350, 500, 5),
            (r'credentialString",value:function', "credentialString def", 200, 800, 2),
            (r"canonicalHeaders", "canonicalHeaders def", 150, 1300, 3),
            (r"hexEncodedBodyHash", "body hash def", 150, 700, 3),
            (r"signedHeaders", "signedHeaders def", 150, 700, 3),
            (r"getSigningKey", "signing key def", 200, 900, 3),
            (r"UploadAddress|StoreInfos", "Apply response parse", 500, 900, 4),
            (r"getDYAddHeader", "DY extra headers", 250, 800, 3),
            (r"Content-CRC32", "Content-CRC32 sends", 700, 500, 4),
            (r"toQueryString", "toQueryString def", 150, 900, 4),
            (r"startPreUpload", "startPreUpload", 200, 1600, 2),
            (r"priorInfo|PriorInfo", "priorInfo domains", 400, 900, 4),
            (r"tosDomain", "tosDomain derivation", 400, 600, 4),
            (r"urlTemplate\(C,", "transfer URL build (oid source)", 500, 700, 3),
            (r'key:"initUploadID"', "initUploadID method", 200, 2400, 2),
            (r'key:"fileMerge"', "fileMerge method", 200, 2400, 2),
            (r"action=merge", "merge request", 700, 700, 3),
            (r"StoreID", "StoreID contexts", 300, 400, 4),
            (r"UploadHosts", "UploadHosts usage", 300, 800, 4),
            (r"this\.signature=", "signature assign", 400, 400, 3),
            (r'key:"commitUpload"', "commitUpload method", 200, 1600, 1),
            (r"tosDomain:", "tosDomain assign", 800, 800, 4),
            (r"initUploadID", "initUploadID all", 300, 1200, 4),
            (r"StoreUri", "StoreUri contexts", 200, 600, 5),
            (r"getInfoFromSelectRoute", "host object shape", 200, 1200, 2),
            (r"Object\.assign\(this\.currFileCtx", "ctx assign", 100, 1200, 3),
            (r"fileMerge", "fileMerge all", 300, 1200, 3),
            (r"phase=init", "initUpload full method", 400, 2600, 2),
            (r"phase=(finish|merge|complete)", "merge phase request", 600, 900, 3),
            (r'stage:"fileMerge"', "fileMerge stage ctx", 900, 1500, 3),
            (r"uploadmode", "uploadmode all", 300, 500, 5),
            (r"upload_id", "upload_id response parse", 300, 500, 4),
            (r"isVolcengine", "isVolcengine flag sites", 500, 500, 6),
            (r"serviceType", "service resolver", 200, 600, 4),
            (r"getFileSuffix", "getFileSuffix def", 200, 700, 3),
            (r"StoreKeys", "StoreKeys param", 400, 400, 3),
            (r"PluginResult|Results\[0\]", "commit result fields", 300, 700, 4),
        ]:
            lines.append(f"#### {label}")
            shown = 0
            for m in re.finditer(pat, text):
                seg = text[max(0, m.start() - before):m.start() + after].replace("\n", " ")
                lines.append(f"- ...{seg}...")
                shown += 1
                if shown >= maxhits:
                    break
            if shown == 0:
                lines.append("- (none)")
        lines.append("")

    # ---- Wrapper upload-auth token field names ----
    def ctx_section(title, sel, pats, cap=8):
        lines.append(title)
        lines.append("")
        picked = [(p, t) for p, t in files if sel(t)]
        if not picked:
            lines.append("- (no files)")
            lines.append("")
            return
        for path, text in picked[:cap]:
            lines.append(f"### `{short(path)}` ({len(text)} bytes) file={os.path.basename(path)}")
            for pat, label, before, after, maxhits in pats:
                lines.append(f"#### {label}")
                shown = 0
                for m in re.finditer(pat, text):
                    seg = text[max(0, m.start() - before):m.start() + after].replace("\n", " ")
                    lines.append(f"- ...{seg}...")
                    shown += 1
                    if shown >= maxhits:
                        break
                if shown == 0:
                    lines.append("- (none)")
            lines.append("")

    ctx_section("## Wrapper upload-auth token fields", lambda t: "refreshSTSToken" in t and "_refreshSTSToken" not in t and len(t) < 200000, [
        (r"access_key", "access_key fields", 250, 350, 4),
        (r"secret_access|secret_key", "secret fields", 250, 350, 4),
        (r"session_token|SessionToken", "token fields", 250, 350, 4),
        (r"current_time|CurrentTime", "current_time fields", 200, 300, 3),
        (r"upload_info|upload_host|service_id", "upload info fields", 250, 350, 4),
        (r"stsToken", "stsToken build", 300, 500, 4),
        (r"ResourcePrepareUpload", "prepare params", 700, 300, 3),
        (r"resolveImageStoreKey", "storeKey resolver", 400, 600, 3),
        (r"upload_path_prefix", "upload_path_prefix", 300, 400, 3),
        (r"addImageFile\(|addFile\(", "add file args", 200, 700, 3),
        (r"onComplete|uploadResult", "complete result use", 300, 700, 4),
    ])
    ctx_section("## Profile brief field reads", lambda t: "profile_brief" in t, [
        (r"avatar", "avatar reads", 200, 350, 6),
        (r"user_id_str", "user_id_str reads", 250, 300, 4),
        (r"tenant_info", "tenant_info reads", 200, 400, 3),
        (r"nick_name|nickname", "nickname reads", 200, 300, 3),
    ])

    ctx_section("## Sign URL consumers", lambda t: "main_url" in t or "GetFileURL" in t or "sign_url" in t, [
        (r"main_url", "main_url reads", 300, 400, 5),
        (r"file_urls", "file_urls reads", 300, 500, 5),
        (r"GetFileURL\(", "GetFileURL calls", 300, 500, 5),
        (r"sign_url", "sign_url usage", 300, 500, 4),
    ], cap=10)

    # ---- IM factory endpoints (url + cmd) ----
    lines.append("## IM factory endpoints (url -> cmd expr)")
    lines.append("")
    factory = Counter()
    for path, text in files:
        for url, cmd in re.findall(r'\{url:"([^"]+)",cmd:([\w$.]+)', text):
            factory[(url, cmd)] += 1
    for (url, cmd), c in sorted(factory.items()):
        lines.append(f"- `{url}` cmd={cmd} (x{c})")
    lines.append("")

    # ---- plain method endpoints ----
    lines.append("## Plain endpoints (url + method)")
    lines.append("")
    plain = Counter()
    for path, text in files:
        for url, meth in re.findall(r'\{url:"([^"]+)",method:"(\w+)"', text):
            plain[(url, meth)] += 1
    for (url, meth), c in sorted(plain.items()):
        lines.append(f"- `{meth} {url}` (x{c})")
    lines.append("")

    # ---- genBaseURL service methods ----
    lines.append("## Service methods (genBaseURL)")
    lines.append("")
    methods = {}
    for path, text in files:
        for name, url in re.findall(r'(\w+)\(e,t\)\{[^{}]{0,260}?genBaseURL\("([^"]+)"\)', text):
            methods.setdefault(url, set()).add(name)
        for name, url in re.findall(r'(\w+)\(e,t\)\{[^{}]{0,260}?genBaseURL\(' + r"'([^']+)'" + r"\)", text):
            methods.setdefault(url, set()).add(name)
    for url in sorted(methods):
        names = ", ".join(sorted(methods[url]))
        lines.append(f"- `{url}` <- {names}")
    lines.append("")

    # ---- literal endpoint sets ----
    lines.append("## Literal endpoints by prefix")
    lines.append("")
    for prefix in ["/alice/", "/im/", "/samantha/", "/chat/", "/passport/"]:
        cnt = Counter()
        for path, text in files:
            for m in re.findall(r'"(' + re.escape(prefix) + r'[a-z0-9_/]+)"', text):
                cnt[m] += 1
        lines.append(f"### {prefix} ({len(cnt)})")
        for url, c in sorted(cnt.items()):
            lines.append(f"- `{url}` (x{c})")
        lines.append("")

    # ---- keyword contexts ----
    lines.append("## Keyword contexts (first hits, truncated)")
    lines.append("")
    for label, pat in KEY_PATTERNS:
        lines.append(f"### {label}  `{pat}`")
        shown = 0
        for path, text in files:
            if shown >= 3:
                break
            for m in re.finditer(pat, text):
                seg = text[max(0, m.start() - 240):m.start() + 400].replace("\n", " ")
                lines.append(f"- `{short(path)}` :: ...{seg[:640]}...")
                shown += 1
                if shown >= 3:
                    break
        if shown == 0:
            lines.append("- (none)")
        lines.append("")

    with open(report_path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    print(f"wrote {report_path} ({len(lines)} lines, {len(files)} files)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
