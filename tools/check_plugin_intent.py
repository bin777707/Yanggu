#!/usr/bin/env python3
"""Report where the external-plugin discovery intent is declared/queried, and which actions are accepted.

Ensures the app queries every action it intends to support, so plugins written for either the
Aether or the legacy Kotatsu action can be discovered (see RENAME-NOTES-zh.md, section on plugins).
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ACTION_RE = re.compile(r'"(app\.(?:aether|kotatsu)\.parser\.PROVIDE_MANGA)"')

hits = {}
for p in ROOT.rglob("*.kt"):
    if "/build/" in str(p) or "parsers/" in str(p.relative_to(ROOT)):
        continue
    for m in ACTION_RE.finditer(p.read_text(encoding="utf-8", errors="replace")):
        hits.setdefault(m.group(1), []).append(str(p.relative_to(ROOT)))

for action, files in sorted(hits.items()):
    print(f"{action}: {', '.join(files)}")

queried = set(hits)
supports_legacy = "app.kotatsu.parser.PROVIDE_MANGA" in queried
print("\nLegacy Kotatsu action still queried:", "YES" if supports_legacy else "NO")
print("Aether action queried:", "YES" if "app.aether.parser.PROVIDE_MANGA" in queried else "NO")
sys.exit(0)
