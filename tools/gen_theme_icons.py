#!/usr/bin/env python3
"""Generates the per-theme launcher icon resources from the brand vector.

For every color theme with a fixed palette this writes:
  drawable/ic_launcher_fg_<theme>.xml        glyph only (adaptive foreground)
  mipmap-anydpi-v26/ic_launcher_<theme>.xml  adaptive icon (white bg + themed glyph)
  mipmap/ic_launcher_<theme>.xml             legacy full icon for API < 26

The glyph path is taken verbatim from ic_launcher_foreground_vector.xml so every
variant stays a true vector (no rasterisation, no aliasing). Colors reference the
existing @color/<theme>_primary resources, which already have day/night variants.

The stock black-on-white default icon lives in ic_launcher_foreground_vector.xml
(@color/launcher_foreground) and needs no generated copy.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "app/src/main/res/drawable/ic_launcher_foreground_vector.xml"

# ColorScheme enum name -> colors resource prefix (dynamic themes are omitted on
# purpose: they have no fixed palette to bake into an icon and fall back to stock).
THEMES = [
    "totoro", "miku", "asuka", "mion", "rikka",
    "sakura", "mamimi", "kanade", "itsuka",
]

ADAPTIVE = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
\t<background android:drawable="@color/launcher_background" />
\t<foreground android:drawable="@drawable/ic_launcher_fg_{t}" />
\t<monochrome android:drawable="@drawable/ic_launcher_monochrome_vector" />
</adaptive-icon>
"""

FG_VECTOR = """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
\tandroid:width="108dp" android:height="108dp"
\tandroid:viewportWidth="108" android:viewportHeight="108">
\t<!-- Glyph only: adaptive-icon background supplies the white plate. -->
\t<path
\t\tandroid:pathData="{path}"
\t\tandroid:fillColor="@color/{t}_primary"
\t\tandroid:fillType="evenOdd" />
</vector>
"""

LEGACY_VECTOR = """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
\tandroid:width="108dp" android:height="108dp"
\tandroid:viewportWidth="108" android:viewportHeight="108">
\t<!-- API < 26 fallback: full-bleed white plate with the themed glyph. -->
\t<path android:fillColor="@color/launcher_background" android:pathData="M0,0h108v108H0z" />
\t<path
\t\tandroid:pathData="{path}"
\t\tandroid:fillColor="@color/{t}_primary"
\t\tandroid:fillType="evenOdd" />
</vector>
"""


def main() -> int:
    xml = SRC.read_text(encoding="utf-8")
    match = re.search(r'android:pathData="([^"]+)"', xml)
    if not match:
        print("pathData not found in", SRC, file=sys.stderr)
        return 1
    path = match.group(1)

    res = ROOT / "app/src/main/res"
    for t in THEMES:
        (res / "drawable" / f"ic_launcher_fg_{t}.xml").write_text(
            FG_VECTOR.format(t=t, path=path), encoding="utf-8")
        adaptive_dir = res / "mipmap-anydpi-v26"
        adaptive_dir.mkdir(exist_ok=True)
        (adaptive_dir / f"ic_launcher_{t}.xml").write_text(
            ADAPTIVE.format(t=t), encoding="utf-8")
        (res / "mipmap" / f"ic_launcher_{t}.xml").write_text(
            LEGACY_VECTOR.format(t=t, path=path), encoding="utf-8")
        print("generated", t)
    return 0


if __name__ == "__main__":
    sys.exit(main())
