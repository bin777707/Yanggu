#!/usr/bin/env python3
"""生成「13K 街机厅」的应用图标（全部图形由本脚本画出来，不依赖任何外部素材）。

输出：android/app/src/main/res/ 下的各密度 mipmap、圆形图标、自适应图标前景。
用法：python3 tools/make_icon.py
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")
SS = 4                      # 超采样倍数
BASE = 512                  # 设计尺寸
S = BASE * SS

MINT = (110, 231, 215)
MINT_D = (60, 190, 175)
AMBER = (255, 190, 110)
INK = (7, 13, 17)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def background():
    """深色玻璃底 + 左上薄荷光晕"""
    y = np.linspace(0, 1, S)[:, None]
    x = np.linspace(0, 1, S)[None, :]
    c1, c2, c3 = (18, 46, 54), (10, 23, 28), (4, 9, 12)
    t = np.clip(y * 1.15, 0, 1)
    img = np.zeros((S, S, 3), np.float32)
    for i in range(3):
        top = c1[i] + (c2[i] - c1[i]) * 0.55
        img[:, :, i] = np.where(t < 0.55,
                                c1[i] + (top - c1[i]) * (t / 0.55),
                                top + (c3[i] - top) * ((t - 0.55) / 0.45))
    # 对角柔光
    d = np.sqrt((x - 0.26) ** 2 + (y - 0.14) ** 2)
    glow = np.clip(1 - d / 0.78, 0, 1) ** 2.1
    for i in range(3):
        img[:, :, i] = img[:, :, i] + (MINT[i] - img[:, :, i]) * glow * 0.30
    # 右上一点点暖色，避免死板
    d2 = np.sqrt((x - 1.02) ** 2 + (y + 0.1) ** 2)
    g2 = np.clip(1 - d2 / 0.85, 0, 1) ** 2.4
    for i in range(3):
        img[:, :, i] = img[:, :, i] + (AMBER[i] - img[:, :, i]) * g2 * 0.10
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def sc(v):
    return v * SS


def vgrad(size, top, bottom):
    """竖直渐变图（配合蒙版使用）"""
    h = size[1]
    col = np.zeros((h, 3), np.float32)
    for i in range(3):
        col[:, i] = np.linspace(top[i], bottom[i], h)
    arr = np.repeat(col[:, None, :], size[0], axis=1)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def draw_content(img):
    """掌机造型：机身 + 屏幕里的 13K + 十字键与 AB 键（分层绘制）"""
    size = img.size

    # ── 机身 ──
    body_mask = Image.new("L", size, 0)
    ImageDraw.Draw(body_mask).rounded_rectangle([sc(112), sc(62), sc(400), sc(450)], radius=sc(50), fill=255)
    body = vgrad(size, (44, 104, 112), (13, 38, 45))
    img.paste(body, (0, 0), body_mask)

    # 机身描边 + 顶部高光
    edge = Image.new("RGBA", size, (0, 0, 0, 0))
    ed = ImageDraw.Draw(edge)
    ed.rounded_rectangle([sc(112), sc(62), sc(400), sc(450)], radius=sc(50), outline=(120, 240, 224, 120), width=sc(3))
    ed.rounded_rectangle([sc(124), sc(74), sc(388), sc(150)], radius=sc(40), fill=(255, 255, 255, 16))
    img.alpha_composite(edge)

    d = ImageDraw.Draw(img, "RGBA")

    # ── 屏幕 ──
    d.rounded_rectangle([sc(140), sc(92), sc(372), sc(258)], radius=sc(20), fill=(6, 16, 20, 255))
    d.rounded_rectangle([sc(140), sc(92), sc(372), sc(258)], radius=sc(20), outline=(110, 231, 215, 90), width=sc(2))
    # 屏幕里的 13K
    font = ImageFont.truetype(FONT, sc(92))
    t13, tk = "13", "K"
    b13 = d.textbbox((0, 0), t13, font=font)
    bk = d.textbbox((0, 0), tk, font=font)
    total = (b13[2] - b13[0]) + (bk[2] - bk[0]) + sc(3)
    left = (size[0] - total) // 2
    cy = sc(175)
    d.text((left, cy - (b13[3] + b13[1]) // 2), t13, font=font, fill=(238, 252, 251, 255))
    kx = left + (b13[2] - b13[0]) + sc(3)
    d.text((kx, cy - (bk[3] + bk[1]) // 2), tk, font=font, fill=MINT + (255,))

    # ── 十字键 ──
    cx, cyy, arm, thick = sc(196), sc(340), sc(34), sc(12)
    for r in ([cx - arm, cyy - thick, cx + arm, cyy + thick], [cx - thick, cyy - arm, cx + thick, cyy + arm]):
        d.rounded_rectangle(r, radius=sc(6), fill=(150, 245, 232, 255))

    # ── AB 键 ──
    for (bx, by, br, col) in [(sc(316), sc(322), sc(19), MINT), (sc(348), sc(368), sc(19), AMBER)]:
        d.ellipse([bx - br + sc(2), by - br + sc(3), bx + br + sc(2), by + br + sc(3)], fill=(0, 0, 0, 80))
        d.ellipse([bx - br, by - br, bx + br, by + br], fill=col + (255,))
        d.ellipse([bx - br * 0.55, by - br * 0.75, bx + br * 0.1, by - br * 0.05], fill=(255, 255, 255, 70))

    # ── 喇叭孔 ──
    for i in range(3):
        x = sc(160) + i * sc(16)
        d.ellipse([x, sc(414), x + sc(9), sc(423)], fill=(110, 231, 215, 70))
    return img


def build_master():
    img = background()
    img = draw_content(img)
    # 内描边
    d = ImageDraw.Draw(img, "RGBA")
    d.rounded_rectangle([sc(3), sc(3), sc(BASE - 3), sc(BASE - 3)], radius=sc(115),
                        outline=(110, 231, 215, 46), width=sc(2))
    # 边缘压暗，让图标更“立”
    shade = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    sd.rounded_rectangle([0, 0, S, S], radius=sc(118), outline=(0, 0, 0, 130), width=sc(9))
    shade = shade.filter(ImageFilter.GaussianBlur(sc(7)))
    img = Image.alpha_composite(img, shade)
    mask = rounded_mask(S, sc(118))
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def circle_variant(img):
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size - 1, size - 1], fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def save(img, path, size):
    img.resize((size, size), Image.LANCZOS).save(path, optimize=True)
    print("  ", os.path.relpath(path, ROOT), size)


def main():
    master_square = build_master()
    master_round = circle_variant(master_square)

    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for name, px in densities.items():
        folder = os.path.join(RES, "mipmap-" + name)
        os.makedirs(folder, exist_ok=True)
        save(master_square, os.path.join(folder, "ic_launcher.png"), px)
        save(master_round, os.path.join(folder, "ic_launcher_round.png"), px)

    # 自适应图标前景：108dp 画布，内容缩到 66% 安全区
    fg_densities = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
    inner = master_square.resize((int(S * 0.70), int(S * 0.70)), Image.LANCZOS)
    fg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    off = (S - inner.size[0]) // 2
    fg.paste(inner, (off, off), inner)
    for name, px in fg_densities.items():
        folder = os.path.join(RES, "mipmap-" + name)
        os.makedirs(folder, exist_ok=True)
        save(fg, os.path.join(folder, "ic_launcher_foreground.png"), px)

    anydpi = os.path.join(RES, "mipmap-anydpi-v26")
    os.makedirs(anydpi, exist_ok=True)
    xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_bg" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""
    for f in ("ic_launcher.xml", "ic_launcher_round.xml"):
        p = os.path.join(anydpi, f)
        open(p, "w", encoding="utf-8").write(xml)
        print("  ", os.path.relpath(p, ROOT))

    # 应用内 / 文档用的大图
    os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
    master_square.resize((512, 512), Image.LANCZOS).save(os.path.join(ROOT, "docs", "icon-512.png"))
    print("   docs/icon-512.png")


if __name__ == "__main__":
    main()
