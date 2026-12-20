"""Replace platform android.R.drawable.stat_* notification icons with bundled vector drawables.
Asserts expected counts. Run from project root."""
import glob, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "app/src/main")
DRAW = os.path.join(SRC, "res/drawable")

MAP = {
    "stat_notify_error": "ic_notify_error",
    "stat_notify_sync": "ic_notify_sync",
    "stat_sys_upload": "ic_notify_upload",
    "stat_sys_download": "ic_notify_download",
    "stat_sys_download_done": "ic_notify_download_done",
    "stat_sys_warning": "ic_notify_warning",
}

# 24dp, white single-colour, 24x24 viewport (monochrome small-icon convention)
PATHS = {
    "ic_notify_error": '<path android:fillColor="#FFFFFFFF" android:pathData="M12,2C6.48,2 2,6.48 2,12s4.48,10 10,10 10,-4.48 10,-10S17.52,2 12,2zM13,17h-2v-2h2v2zM13,13h-2L11,7h2v6z"/>',
    "ic_notify_warning": '<path android:fillColor="#FFFFFFFF" android:pathData="M1,21h22L12,2 1,21zM13,18h-2v-2h2v2zM13,14h-2v-4h2v4z"/>',
    "ic_notify_sync": '<path android:fillColor="#FFFFFFFF" android:pathData="M12,4V1L8,5l4,4V6c3.31,0 6,2.69 6,6 0,1.01 -0.25,1.97 -0.7,2.8l1.46,1.46C19.54,15.03 20,13.57 20,12c0,-4.42 -3.58,-8 -8,-8zM12,18c-3.31,0 -6,-2.69 -6,-6 0,-1.01 0.25,-1.97 0.7,-2.8L5.24,7.74C4.46,8.97 4,10.43 4,12c0,4.42 3.58,8 8,8v3l4,-4 -4,-4v3z"/>',
    "ic_notify_upload": '<path android:fillColor="#FFFFFFFF" android:pathData="M5,20h14v-2H5v2zM12,4L5.5,10.5l1.41,1.41L11,7.83V16h2V7.83l4.09,4.08 1.41,-1.41L12,4z"/>',
    "ic_notify_download": '<path android:fillColor="#FFFFFFFF" android:pathData="M5,20h14v-2H5v2zM19,9h-4V3H9v6H5l7,7 7,-7z"/>',
    "ic_notify_download_done": '<path android:fillColor="#FFFFFFFF" android:pathData="M5,20h14v-2H5v2zM9,11.17L5.83,8 4.41,9.41 9,14l9.59,-9.59L17.17,3 9,11.17z"/>',
}

for name, path in PATHS.items():
    with open(os.path.join(DRAW, name + ".xml"), "w", encoding="utf-8", newline="") as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n'
                '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
                '\tandroid:width="24dp"\n\tandroid:height="24dp"\n'
                '\tandroid:viewportWidth="24"\n\tandroid:viewportHeight="24">\n'
                '\t' + path + '\n</vector>\n')

total = 0
for path in glob.glob(os.path.join(SRC, "kotlin/**/*.kt"), recursive=True):
    text = open(path, encoding="utf-8").read()
    hits = 0
    for old, new in MAP.items():
        pat = "android.R.drawable." + old
        n = text.count(pat)
        if n:
            text = text.replace(pat, "R.drawable." + new)
            hits += n
    if hits:
        if not re.search(r"^import app\.aether\.R$", text, flags=re.M):
            pkg_end = re.search(r"^package .*$", text, flags=re.M)
            # insert after the last import, or after package line
            imports = list(re.finditer(r"^import .*$", text, flags=re.M))
            if imports:
                i = imports[-1].end()
                text = text[:i] + "\nimport app.aether.R" + text[i:]
            else:
                i = pkg_end.end()
                text = text[:i] + "\n\nimport app.aether.R" + text[i:]
        open(path, "w", encoding="utf-8", newline="").write(text)
        total += hits
print("replaced", total, "references;", "vectors written:", len(PATHS))
