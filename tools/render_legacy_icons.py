"""Render crisp legacy (API < 26) launcher bitmaps from the vectorized glyph.

The adaptive icon (API 26+) uses drawable/ic_launcher_foreground_vector.xml directly, so
it is always sharp. API 23-25 still uses mipmap-*dpi/ic_launcher.webp; those were scaled
from a low-res bitmap and look jagged. This script rasterizes the same vector path at 4x
supersampling and writes the legacy bitmaps so every density stays crisp.

Run from anywhere:
    python tools/render_legacy_icons.py
"""
from __future__ import annotations

import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / "app" / "src" / "main" / "res"
VECTOR = RES / "drawable" / "ic_launcher_foreground_vector.xml"

# Light-theme primary used for the launcher glyph (matches @color/launcher_foreground).
GLYPH_COLOR = (0, 89, 200, 255)  # #0059C8
BACKGROUND = (255, 255, 255, 255)

DENSITIES = {
    "mdpi": 1.0,
    "hdpi": 1.5,
    "xhdpi": 2.0,
    "xxhdpi": 3.0,
    "xxxhdpi": 4.0,
}


def load_loops() -> list[list[tuple[float, float]]]:
    xml = VECTOR.read_text(encoding="utf-8")
    d = re.search(r'android:pathData="([^"]+)"', xml).group(1)
    loops: list[list[tuple[float, float]]] = []
    pts: list[tuple[float, float]] = []
    for cmd, x, y in re.findall(r"([ML])([-\d.]+),([-\d.]+)", d):
        if cmd == "M":
            if len(pts) > 2:
                loops.append(pts)
            pts = []
        pts.append((float(x), float(y)))
    if len(pts) > 2:
        loops.append(pts)
    return loops


def render(size: int, loops: list[list[tuple[float, float]]]) -> Image.Image:
    """Render the evenOdd glyph onto a white square of `size` px (4x supersampled)."""
    ss = 4
    big = size * ss
    scale = big / 108.0
    # even-odd accumulation: XOR every loop's filled polygon
    mask = Image.new("L", (big, big), 0)
    for loop in loops:
        layer = Image.new("L", (big, big), 0)
        ImageDraw.Draw(layer).polygon([(x * scale, y * scale) for x, y in loop], fill=255)
        mask = ImageChops.difference(mask, layer)
    mask = mask.resize((size, size), Image.LANCZOS)

    img = Image.new("RGBA", (size, size), BACKGROUND)
    glyph = Image.new("RGBA", (size, size), GLYPH_COLOR)
    img.paste(glyph, (0, 0), mask)
    return img


def main() -> None:
    loops = load_loops()
    for density, factor in DENSITIES.items():
        size = int(round(48 * factor))  # launcher icon base is 48dp
        img = render(size, loops)
        folder = RES / f"mipmap-{density}"
        for name in ("ic_launcher.webp", "ic_launcher_round.webp"):
            out = folder / name
            img.save(out, format="WEBP", lossless=True)
            print(f"wrote {out} ({size}x{size})")


if __name__ == "__main__":
    main()
