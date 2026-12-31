# -*- coding: utf-8 -*-
"""生成 Windows 图标与各主题图标包（ICO + PNG）。
- launcher/windows/app_icon.ico：默认图标（白底绿芽），构建时作为 exe 与窗口图标；
- 图标包：每个 配色 × 明暗 一套 ICO/PNG，输出到 OUT 目录（默认 ../dist/icon-packs，不进 Git）。
颜色规则与 gen_launcher.py 一致：亮色=白底，暗色=黑底；新芽取配色强调色。
用法：/path/to/python3 tools/gen_win_icons.py（需要 Pillow）"""
import os, re, sys, zipfile
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
THEME = os.path.join(ROOT, 'lib', 'theme.dart')
OUT = os.path.join(ROOT, '..', 'dist', 'icon-packs')
SS = 4
ICO_SIZES = [16, 32, 48, 64, 128, 256]

src = open(THEME, encoding='utf-8').read()
palettes = []
for block in re.finditer(r'const Palette pal\w+ = Palette\((.*?)\);', src, re.S):
    body = block.group(1)
    pid = re.search(r"id:\s*'([a-z]+)'", body).group(1)
    prim = re.search(r'primary:\s*Color\(0xFF([0-9A-Fa-f]{6})\)', body).group(1).upper()
    palettes.append((pid, prim))
assert len(palettes) == 19, palettes


def lum(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def mix(h, target, t):
    a = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    b = [int(target[i:i + 2], 16) for i in (0, 2, 4)]
    return ''.join(f'{round(x + (y - x) * t):02X}' for x, y in zip(a, b))


def accent(prim, mode):
    if mode == 'dark' and lum(prim) < 0.25:
        return mix(prim, 'FFFFFF', 0.45)
    if mode == 'light' and lum(prim) > 0.75:
        return mix(prim, '000000', 0.3)
    return prim


def bez(p0, p1, p2, p3, n=24):
    out = []
    for i in range(1, n + 1):
        t = i / n
        mt = 1 - t
        out.append((mt**3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t**3 * p3[0],
                    mt**3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t**3 * p3[1]))
    return out


def render(size, bg, green):
    S = size * SS
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=bg)
    k = S / 24 * 0.56
    ox, oy = S / 2 - 12 * k, S / 2 - 13 * k
    P = lambda x, y: (ox + x * k, oy + y * k)
    w = max(2, int(1.6 * k))
    d.line([P(12, 21), P(12, 13)], fill=green, width=w)
    d.line([P(8, 21), P(16, 21)], fill=green, width=w)
    leaf1 = [P(12, 13)] + bez(P(12, 13), P(12, 8.5), P(8.5, 5), P(4, 5)) + bez(P(4, 5), P(4, 9.5), P(7.5, 13), P(12, 13))
    leaf2 = [P(12, 13)] + bez(P(12, 13), P(12, 9), P(15, 6), P(20, 6)) + bez(P(20, 6), P(20, 10), P(17, 13), P(12, 13))
    d.polygon(leaf1, fill=green)
    d.polygon(leaf2, fill=green)
    return img.resize((size, size), Image.LANCZOS)


def rgba(h):
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def make_ico(path, bg, green):
    big = render(256, bg, green)
    big.save(path, format='ICO', sizes=[(s, s) for s in ICO_SIZES])


WHITE = (255, 255, 255, 255)
BLACK = (0, 0, 0, 255)
GREEN_DEFAULT = (0x7A, 0x9A, 0x72, 255)

# 1) 默认图标：白底绿芽（exe / 窗口图标）
os.makedirs(os.path.join(ROOT, 'launcher', 'windows'), exist_ok=True)
make_ico(os.path.join(ROOT, 'launcher', 'windows', 'app_icon.ico'), WHITE, GREEN_DEFAULT)

# 2) 各主题图标包（ICO + 512 PNG），打成一个 zip
os.makedirs(OUT, exist_ok=True)
zip_path = os.path.join(OUT, 'shuyi-icon-packs.zip')
count = 0
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
    for pid, prim in palettes:
        for mode in ('light', 'dark'):
            bg = WHITE if mode == 'light' else BLACK
            green = rgba(accent(prim, mode))
            name = f'shuyi-{pid}-{mode}'
            tmp = os.path.join(OUT, name + '.ico')
            make_ico(tmp, bg, green)
            png = os.path.join(OUT, name + '.png')
            render(512, bg, green).save(png)
            z.write(tmp, f'icon-packs/{name}.ico')
            z.write(png, f'icon-packs/{name}.png')
            os.remove(tmp)
            os.remove(png)
            count += 1
print('ok', count, 'variants ->', os.path.abspath(zip_path))
