"""生成涟 Link 图标：纯色底 + 纯白链条。无渐变、无阴影。

- 链条形状来自 tools/glyph_mask.png（从之前通过的链条图标提取的灰度遮罩，保持原图形不变）
- 底色 = 调色板 primary（默认涟青 #0E9F9A），链条 = 白色
用法：python3 tools/make_icons.py   （需要 pillow）
输出：
  assets/icon/app_icon.png                    主图标 1024
  android/.../mipmap-*/ic_launcher*.png       8 个启动器配色 × 5 个密度
  launcher/windows/app_icon.ico               Windows 图标
"""
import os
import re
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
THEME = os.path.join(ROOT, 'lib/src/theme.dart')
MASK = os.path.join(os.path.dirname(__file__), 'glyph_mask.png')
VARIANTS = ['teal', 'autumn', 'sakura', 'matcha', 'morandi', 'ocean', 'graphite', 'midnight']
DENSITY = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
WHITE = (255, 255, 255)
GLYPH_SCALE = 0.60  # 链条最长边占画布比例


def read_primaries():
    src = open(THEME, encoding='utf8').read()
    out = {}
    for m in re.finditer(r"const AppPalette \w+ = AppPalette\((.*?)\);", src, re.S):
        body = m.group(1)
        pid = re.search(r"id: '(\w+)'", body).group(1)
        hexv = re.search(r"primary: Color\(0xFF(\w{6})\)", body).group(1)
        out[pid] = tuple(int(hexv[i:i + 2], 16) for i in (0, 2, 4))
    return out


def render(primary, size):
    mask = Image.open(MASK).convert('L')
    mask = mask.crop(mask.getbbox())
    scale = size * GLYPH_SCALE / max(mask.size)
    mask = mask.resize((round(mask.width * scale), round(mask.height * scale)), Image.LANCZOS)
    canvas = Image.new('RGB', (size, size), primary)
    solid = Image.new('RGB', mask.size, WHITE)
    canvas.paste(solid, ((size - mask.width) // 2, (size - mask.height) // 2), mask)
    return canvas


def main():
    prim = read_primaries()
    master = render(prim['teal'], 1024)
    os.makedirs(os.path.join(ROOT, 'assets/icon'), exist_ok=True)
    master.save(os.path.join(ROOT, 'assets/icon/app_icon.png'))
    master.save(os.path.join(ROOT, 'launcher/windows/app_icon.ico'),
                sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    res = os.path.join(ROOT, 'android/app/src/main/res')
    for vid in VARIANTS:
        big = render(prim[vid], 512)
        for dens, px in DENSITY.items():
            name = 'ic_launcher.png' if vid == 'teal' else f'ic_launcher_{vid}.png'
            folder = os.path.join(res, f'mipmap-{dens}')
            os.makedirs(folder, exist_ok=True)
            big.resize((px, px), Image.LANCZOS).save(os.path.join(folder, name))
    print('ok')


if __name__ == '__main__':
    main()
