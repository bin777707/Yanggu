"""Vectorize the black launcher icon into an Android vector drawable.

Reads assets/brand/aether-icon-source.png (high-res black-on-white logo), extracts the
black silhouette contours INCLUDING inner holes, simplifies them (Ramer-Douglas-Peucker)
and emits a <vector> drawable with fillType="evenOdd" so holes are preserved. fillColor is
left as a plain color that can be tinted via android:tint / theme at runtime.

Run from anywhere:
    python tools/vectorize_launcher.py
"""
from __future__ import annotations

from pathlib import Path
import math

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "brand" / "aether-icon-source.png"
RES = ROOT / "app" / "src" / "main" / "res" / "drawable"
OUTPUT = RES / "ic_launcher_foreground_vector.xml"
MONOCHROME_OUTPUT = RES / "ic_launcher_monochrome_vector.xml"
SPLASH_OUTPUT = RES / "splash_logo_vector.xml"

VIEWPORT = 108.0   # adaptive-icon foreground viewport (108dp x 108dp)
THRESHOLD = 128    # darker than this = ink
EPSILON = 1.2      # simplification tolerance in working pixels
WORK_SIZE = 1080   # downscale working resolution

# 8 neighbors clockwise starting from East
NEIGHBORS = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]


def load_mask() -> tuple[list[list[int]], int]:
    img = Image.open(SOURCE).convert("L")
    img = img.resize((WORK_SIZE, WORK_SIZE), Image.LANCZOS)
    px = img.load()
    mask = [[1 if px[x, y] < THRESHOLD else 0 for x in range(WORK_SIZE)] for y in range(WORK_SIZE)]
    return mask, WORK_SIZE


def trace_ring(boundary: set[tuple[int, int]]) -> list[tuple[int, int]]:
    """Order a set of boundary pixels into a closed loop via Moore tracing."""
    if not boundary:
        return []
    start = min(boundary, key=lambda p: (p[1], p[0]))
    loop: list[tuple[int, int]] = []
    cur = start
    prev_dir = 6  # arrived from West
    for _ in range(len(boundary) * 4 + 8):
        loop.append(cur)
        found = False
        for k in range(1, 9):
            d = (prev_dir + k) % 8
            dx, dy = NEIGHBORS[d]
            nxt = (cur[0] + dx, cur[1] + dy)
            if nxt in boundary:
                cur = nxt
                prev_dir = (d + 4) % 8
                found = True
                break
        if not found or cur == start:
            break
    return loop


def find_contours(mask: list[list[int]], n: int) -> list[list[tuple[float, float]]]:
    """Extract every ink component's outer boundary and inner holes.

    We walk the pixels just OUTSIDE each region (a 1px ring) so outer and inner
    boundaries are both closed loops and never share pixels. Combined with
    fillType=evenOdd this preserves the hollow centers of the stars.
    """
    def in_bounds(x: int, y: int) -> bool:
        return 0 <= x < n and 0 <= y < n

    contours: list[list[tuple[float, float]]] = []
    # visited marks ink pixels already assigned to a component
    ink_visited = [[False] * n for _ in range(n)]
    for sy in range(n):
        for sx in range(n):
            if mask[sy][sx] == 0 or ink_visited[sy][sx]:
                continue
            # Flood fill ink component
            stack = [(sx, sy)]
            ink_visited[sy][sx] = True
            component: set[tuple[int, int]] = set()
            while stack:
                x, y = stack.pop()
                component.add((x, y))
                for dx, dy in NEIGHBORS:
                    nx, ny = x + dx, y + dy
                    if in_bounds(nx, ny) and not ink_visited[ny][nx] and mask[ny][nx] == 1:
                        ink_visited[ny][nx] = True
                        stack.append((nx, ny))

            # Ring of non-ink pixels 8-adjacent to this component (bounded by image).
            ring: set[tuple[int, int]] = set()
            for x, y in component:
                for dx, dy in NEIGHBORS:
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < n and 0 <= ny < n and (nx, ny) not in component:
                        ring.add((nx, ny))

            # Split ring into connected loops (4-connectivity to avoid diagonal merge).
            ring_visited: set[tuple[int, int]] = set()
            for rstart in ring:
                if rstart in ring_visited:
                    continue
                rstack = [rstart]
                ring_visited.add(rstart)
                cluster: set[tuple[int, int]] = set()
                while rstack:
                    x, y = rstack.pop()
                    cluster.add((x, y))
                    for dx, dy in [(1, 0), (0, 1), (-1, 0), (0, -1)]:
                        nb = (x + dx, y + dy)
                        if nb in ring and nb not in ring_visited:
                            ring_visited.add(nb)
                            rstack.append(nb)
                loop = trace_ring(cluster)
                if len(loop) >= 4:
                    contours.append([(float(x), float(y)) for x, y in loop])
    return contours


def rdp(points: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(points) < 3:
        return points
    x1, y1 = points[0]
    x2, y2 = points[-1]
    dx, dy = x2 - x1, y2 - y1
    denom = math.hypot(dx, dy)
    max_dist, index = -1.0, 0
    for i, (px, py) in enumerate(points[1:-1], start=1):
        if denom == 0:
            dist = math.hypot(px - x1, py - y1)
        else:
            dist = abs(dy * px - dx * py + x2 * y1 - y2 * x1) / denom
        if dist > max_dist:
            max_dist, index = dist, i
    if max_dist > eps:
        return rdp(points[: index + 1], eps)[:-1] + rdp(points[index:], eps)
    return [points[0], points[-1]]


def to_path(loop: list[tuple[float, float]], scale: float) -> str:
    parts = []
    for i, (x, y) in enumerate(loop):
        parts.append(f"{'M' if i == 0 else 'L'}{x * scale:.2f},{y * scale:.2f}")
    parts.append("Z")
    return " ".join(parts)


def main() -> None:
    mask, n = load_mask()
    contours = find_contours(mask, n)
    scale = VIEWPORT / n
    simplified_loops: list[list[tuple[float, float]]] = []
    for loop in contours:
        simplified = rdp(loop, EPSILON)
        if len(simplified) >= 3:
            simplified_loops.append([(x * scale, y * scale) for x, y in simplified])

    # Normalize: center the glyph and fit it into the adaptive-icon safe zone. The safe
    # zone is a 66dp circle inside the 108dp viewport; the brand mark is wider than tall,
    # so fit its width to ~63 units (matching the original hand-tuned foreground, which
    # occupied x 22..85) and centre it at (54, 54). Without this the star tips sit on the
    # mask edge and can be clipped by round/rounded-square launcher masks.
    xs = [x for loop in simplified_loops for x, _ in loop]
    ys = [y for loop in simplified_loops for _, y in loop]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    content_w = max_x - min_x
    content_h = max_y - min_y
    target_w = 58.0
    fit = min(target_w / content_w, target_w / content_h)
    cx = (min_x + max_x) / 2.0
    cy = (min_y + max_y) / 2.0
    offset_x = VIEWPORT / 2.0 - cx * fit
    offset_y = VIEWPORT / 2.0 - cy * fit
    normalized = [
        [(x * fit + offset_x, y * fit + offset_y) for x, y in loop]
        for loop in simplified_loops
    ]

    paths: list[str] = []
    for loop in normalized:
        paths.append(to_path(loop, 1.0))
    path_data = " ".join(paths)

    def vector(width: str, height: str, comment: str, fill: str) -> str:
        return f'''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="{width}" android:height="{height}"
    android:viewportWidth="108" android:viewportHeight="108">
    <!-- {comment} -->
    <path
        android:pathData="{path_data}"
        android:fillColor="{fill}"
        android:fillType="evenOdd" />
</vector>
'''

    RES.mkdir(parents=True, exist_ok=True)
    # Colored foreground: tinted with the themeable launcher color, so the icon can be
    # shown in the light/accent color at startup instead of baked-in black.
    OUTPUT.write_text(
        vector(
            "108dp", "108dp",
            "Vectorized from assets/brand/aether-icon-source.png by tools/vectorize_launcher.py. "
            "evenOdd keeps the hollow star centres. fillColor is a themeable color so the "
            "icon is drawn in the launcher/accent light color, not baked-in black.",
            "@color/launcher_foreground",
        ),
        encoding="utf-8",
    )
    # Monochrome layer for Android 13+ themed icons must be a single opaque color; the
    # system re-tints it, so use black as the canonical silhouette.
    MONOCHROME_OUTPUT.write_text(
        vector(
            "108dp", "108dp",
            "Monochrome silhouette for Android 13+ themed app icons. The system tints this.",
            "#FF000000",
        ),
        encoding="utf-8",
    )
    # Splash logo: same clean vector, wrapped in a named group so avd_splash can animate
    # it, and colored with the theme's primary (light) color for the startup screen.
    splash_xml = f'''<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="320dp" android:height="320dp"
    android:viewportWidth="108" android:viewportHeight="108">
    <!-- Splash-screen logo vectorized from the brand icon. fillColor follows the theme
         primary so the startup graphic appears in the theme light color. -->
    <group android:name="logo" android:pivotX="54" android:pivotY="54">
        <path
            android:pathData="{path_data}"
            android:fillColor="@color/splash_logo"
            android:fillType="evenOdd" />
    </group>
</vector>
'''
    SPLASH_OUTPUT.write_text(splash_xml, encoding="utf-8")
    print(
        f"wrote {OUTPUT}, {MONOCHROME_OUTPUT}, {SPLASH_OUTPUT} "
        f"with {len(paths)} contours, {len(path_data)} chars of pathData"
    )


if __name__ == "__main__":
    main()
