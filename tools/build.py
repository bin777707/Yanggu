#!/usr/bin/env python3
"""构建单文件离线 HTML 与源码/美术资源包，便于寄存到 Google Drive 日记/产物。"""
import base64
import html
import os
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src'
DIST = ROOT / 'dist'
VERSION = '2.1.0'
DIST.mkdir(exist_ok=True)


def mime(path: Path) -> str:
    return {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
            '.svg': 'image/svg+xml', '.css': 'text/css', '.js': 'text/javascript'}.get(path.suffix.lower(), 'application/octet-stream')


def data_uri(path: Path) -> str:
    return f'data:{mime(path)};base64,{base64.b64encode(path.read_bytes()).decode("ascii")}'


def build_single_html():
    page = (SRC / 'index.html').read_text(encoding='utf-8')
    # Inline CSS
    css = (SRC / 'css/app.css').read_text(encoding='utf-8')
    page = page.replace('<link rel="stylesheet" href="css/app.css" />', f'<style>\n{css}\n</style>')
    # Inline JS in script order
    scripts = re.findall(r'<script src="([^"]+)"></script>', page)
    blocks = []
    for s in scripts:
        code = (SRC / s).read_text(encoding='utf-8')
        blocks.append(f'<!-- {s} -->\n<script>\n{code}\n</script>')
    page = re.sub(r'<script src="[^"]+"></script>\s*', lambda m: blocks.pop(0) + '\n', page)
    # Embed local assets as data URIs so the single HTML works fully offline from file://
    for asset in sorted((SRC / 'assets').iterdir()):
        if asset.is_file():
            uri = data_uri(asset)
            page = page.replace(f'assets/{asset.name}', uri)
    # Manifest/service worker not applicable to a single file
    page = page.replace('<link rel="manifest" href="manifest.webmanifest" />', '')
    out = DIST / f'書憶-单文件版-v{VERSION}.html'
    out.write_text(page, encoding='utf-8')
    return out


def build_zip(name: str, files):
    out = DIST / name
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for src, arc in files:
            z.write(src, arc)
    return out


def main():
    single = build_single_html()
    print('single html:', single.name, f'{single.stat().st_size / 1024:.0f} KB')

    src_files = [(p, p.relative_to(ROOT).as_posix()) for p in sorted(SRC.rglob('*')) if p.is_file()]
    extra = [ROOT / 'README.md', ROOT / '.gitignore', ROOT / 'package.json',
             ROOT / '.github/workflows/build.yml', ROOT / 'tools/lan_sync.py',
             ROOT / 'docs/DESIGN_NOTES.md', ROOT / 'docs/REUSED_ORIGINAL_SPEC.md']
    extra = [(p, p.relative_to(ROOT).as_posix()) for p in extra if p.exists()]
    zip_src = build_zip(f'書憶-源码包-v{VERSION}.zip', src_files + extra + [(single, single.name)])
    print('source zip:', zip_src.name, f'{zip_src.stat().st_size / 1024:.0f} KB')

    art_files = [(p, 'assets/' + p.name) for p in sorted((SRC / 'assets').iterdir()) if p.is_file()]
    zip_art = build_zip(f'書憶-美术资源-v{VERSION}.zip', art_files)
    print('art zip:', zip_art.name, f'{zip_art.stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    main()
