#!/usr/bin/env python3
"""Upload build artifacts directly to Google Drive folder (e.g. Office/产物).

Supports two authentication modes via environment variables:
  1. OAuth2 Refresh Token (recommended for personal My Drive):
       GDRIVE_CLIENT_ID
       GDRIVE_CLIENT_SECRET
       GDRIVE_REFRESH_TOKEN
  2. Service Account JSON (for Google Workspace Shared Drives):
       GDRIVE_SERVICE_ACCOUNT_JSON  (raw JSON string)

Target folder ID:
  GDRIVE_FOLDER_ID  (defaults to Office/产物: 1f6YnLHPYkWo1AceHM1C6eccqP4a7f8lg)

Usage:
  python3 scripts/upload_to_gdrive.py dist/*.apk dist/*-source.zip dist/SHA256SUMS.txt
  python3 scripts/upload_to_gdrive.py --check   # verify syntax/env without uploading
"""

from __future__ import annotations

import json
import mimetypes
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_FOLDER_ID = "1f6YnLHPYkWo1AceHM1C6eccqP4a7f8lg"  # Office/产物
CHUNK_SIZE = 8 * 1024 * 1024  # 8 MiB (multiple of 256 KiB required by Drive API)

EXTRA_MIME = {
    ".apk": "application/vnd.android.package-archive",
    ".zip": "application/zip",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".png": "image/png",
}


def guess_mime(path: Path) -> str:
    return EXTRA_MIME.get(path.suffix.lower()) or mimetypes.guess_type(str(path))[0] or "application/octet-stream"


def _post_form(url: str, data: dict[str, str]) -> dict:
    body = urllib.parse.urlencode(data).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_access_token() -> tuple[str, str] | tuple[None, str]:
    client_id = os.environ.get("GDRIVE_CLIENT_ID", "").strip()
    client_secret = os.environ.get("GDRIVE_CLIENT_SECRET", "").strip()
    refresh_token = os.environ.get("GDRIVE_REFRESH_TOKEN", "").strip()
    sa_json = os.environ.get("GDRIVE_SERVICE_ACCOUNT_JSON", "").strip()

    if client_id and client_secret and refresh_token:
        tok = _post_form(
            "https://oauth2.googleapis.com/token",
            {
                "client_id": client_id,
                "client_secret": client_secret,
                "refresh_token": refresh_token,
                "grant_type": "refresh_token",
            },
        )
        return tok["access_token"], "oauth2_refresh_token"

    if sa_json:
        try:
            from google.oauth2 import service_account  # type: ignore
            from google.auth.transport.requests import Request  # type: ignore
        except ImportError as exc:
            raise RuntimeError(
                "GDRIVE_SERVICE_ACCOUNT_JSON is set, but google-auth is not installed. "
                "Install it with: pip install google-auth"
            ) from exc
        info = json.loads(sa_json)
        creds = service_account.Credentials.from_service_account_info(
            info,
            scopes=["https://www.googleapis.com/auth/drive.file", "https://www.googleapis.com/auth/drive"],
        )
        creds.refresh(Request())
        return creds.token, "service_account"

    return None, "unconfigured"


def upload_resumable(access_token: str, folder_id: str, file_path: Path) -> dict:
    size = file_path.stat().st_size
    mime = guess_mime(file_path)
    meta = json.dumps({"name": file_path.name, "parents": [folder_id]}).encode("utf-8")

    init_url = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,size,webViewLink"
    init_req = urllib.request.Request(
        init_url,
        data=meta,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Type": mime,
            "X-Upload-Content-Length": str(size),
        },
        method="POST",
    )
    with urllib.request.urlopen(init_req, timeout=60) as resp:
        upload_url = resp.headers.get("Location")
    if not upload_url:
        raise RuntimeError(f"Drive did not return resumable upload Location for {file_path.name}")

    offset = 0
    with file_path.open("rb") as fh:
        while offset < size or size == 0:
            chunk = fh.read(CHUNK_SIZE)
            end = offset + len(chunk) - 1
            headers = {
                "Content-Length": str(len(chunk)),
                "Content-Type": mime,
                "Content-Range": f"bytes {offset}-{end}/{size}" if size > 0 else "bytes */0",
            }
            put_req = urllib.request.Request(upload_url, data=chunk, headers=headers, method="PUT")
            try:
                with urllib.request.urlopen(put_req, timeout=180) as resp:
                    if resp.status in (200, 201):
                        return json.loads(resp.read().decode("utf-8"))
                    raise RuntimeError(f"Unexpected status {resp.status} uploading {file_path.name}")
            except urllib.error.HTTPError as err:
                if err.code == 308:
                    range_hdr = err.headers.get("Range", "")
                    if range_hdr.startswith("bytes=0-"):
                        offset = int(range_hdr.split("-")[1]) + 1
                        fh.seek(offset)
                    else:
                        offset += len(chunk)
                    continue
                detail = err.read().decode("utf-8", "replace")[:500]
                raise RuntimeError(f"Drive upload failed ({err.code}) for {file_path.name}: {detail}") from err

    raise RuntimeError(f"Upload loop exited without completion for {file_path.name}")


def main(argv: list[str]) -> int:
    if len(argv) < 2 or argv[1] in ("-h", "--help"):
        print(__doc__ or "")
        return 0

    folder_id = os.environ.get("GDRIVE_FOLDER_ID", "").strip() or DEFAULT_FOLDER_ID
    token, mode = get_access_token()

    if argv[1] == "--check":
        print(f"auth_mode={mode} folder_id={folder_id}")
        return 0

    if not token:
        print(
            "::notice title=Google Drive upload skipped::"
            "No GDRIVE_CLIENT_ID/GDRIVE_CLIENT_SECRET/GDRIVE_REFRESH_TOKEN or "
            "GDRIVE_SERVICE_ACCOUNT_JSON secret configured. See docs/GDRIVE_AUTO_UPLOAD.md."
        )
        return 0

    paths = [Path(a) for a in argv[1:]]
    missing = [str(p) for p in paths if not p.is_file()]
    if missing:
        print(f"::error title=Missing artifact files::{', '.join(missing)}", file=sys.stderr)
        return 1

    print(f"Uploading {len(paths)} file(s) to Google Drive folder {folder_id} via {mode}...")
    results = []
    for p in paths:
        res = upload_resumable(token, folder_id, p)
        print(f"  OK: {res.get('name')} ({res.get('size')} B) -> {res.get('webViewLink')}")
        results.append(res)

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as sf:
            sf.write("\n### Google Drive (`Office/产物`) Uploaded Files\n")
            for r in results:
                link = r.get("webViewLink", "")
                sf.write(f"- [{r.get('name')}]({link}) (`{r.get('size')} B`)\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
