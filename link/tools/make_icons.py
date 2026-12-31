"""生成涟 Link 图标：纯色底 + 单色链条（与书忆的图标做法一致，无渐变）。

颜色直接读取 lib/src/theme.dart 中的配色：底色 = bg，图形色 = primary。
用法：python3 tools/make_icons.py   （需要 pillow）
输出：
  assets/icon/app_icon.png           主图标（默认配色：涟青）
  android/.../mipmap-*/ic_launcher*.png  8 个启动器配色（与 MainActivity 的 ICON_VARIANTS 一致）
  launcher/windows/app_icon.ico      Windows 图标
"""
import os
import re
from PIL import Image, ImageChops, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
THEME = os.path.join(ROOT, 'lib/src/theme.dart')
VARIANTS = ['teal', 'autumn', 'sakura', 'matcha', 'morandi', 'ocean', 'graphite', 'midnight']
DENSITY = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
SS = 4096  # 超采样尺寸，最后缩小到目标尺寸，边缘更干净


def read_palettes():
    src = open(THEME, encoding='utf8').read()
    out = {}
    for m in re.finditer(r"const AppPalette \w+ = AppPalette\((.*?)\);", src, re.S):
        body = m.group(1)
        pid = re.search(r"id: '(\w+)'", body).group(1)
        def col(name):
            return tuple(int(x, 16) for x in [
                re.search(name + r": Color\(0xFF(\w{6})\)", body).group(1)[i:i + 2] for i in (0, 2, 4)])
        out[pid] = {'bg': col('bg'), 'primary': col('primary')}
    return out


def stadium_mask(cx, cy, w, h, inset=0):
    """圆角矩形（胶囊形）蒙版：w×h 为外轮廓，inset 为向内收缩量（负值为外扩）。"""
    m = Image.new('L', (SS, SS), 0)
    d = ImageDraw.Draw(m)
    x0, y0 = cx - w / 2 + inset, cy - h / 2 + inset
    x1, y1 = cx + w / 2 - inset, cy + h / 2 - inset
    d.rounded_rectangle([x0, y0, x1, y1], radius=(y1 - y0) / 2, fill=255)
    return m


def ring(cx, cy, w, h, t, grow=0):
    """胶囊环：外轮廓减去内轮廓。grow 为整体外扩（用于做缝隙）。"""
    outer = stadium_mask(cx, cy, w + 2 * grow, h + 2 * grow)
    inner = stadium_mask(cx, cy, w - 2 * t, h - 2 * t)
    return ImageChops.subtract(outer, inner)


def link_glyph():
    """两个相扣的胶囊环（水平放置）。左侧交叠处 B 压在 A 上，右侧交叠处 A 压在 B 上。"""
    W, H, T = 1560, 800, 215          # 单个链环的外宽、外高、线宽
    d = 300                           # 两环中心的水平距离
    gap = 62                          # 穿越处的缝隙宽度
    ax, bx = SS / 2 - d, SS / 2 + d
    cy = SS / 2
    A = ring(ax, cy, W, H, T)
    B = ring(bx, cy, W, H, T)
    A_gap = ring(ax, cy, W, H, T, grow=gap)
    B_gap = ring(bx, cy, W, H, T, grow=gap)
    mid = int(SS / 2)
    left = Image.new('L', (SS, SS), 0)
    left.paste(255, (0, 0, mid, SS))
    right = Image.new('L', (SS, SS), 0)
    right.paste(255, (mid, 0, SS, SS))
    # A 在左侧穿越处被 B 挡住；B 在右侧穿越处被 A 挡住
    a_visible = ImageChops.subtract(A, ImageChops.multiply(B_gap, left))
    b_visible = ImageChops.subtract(B, ImageChops.multiply(A_gap, right))
    return ImageChops.lighter(a_visible, b_visible)


def render(bg, fg, size):
    """在 size×size 的纯色底上绘制链条：整体旋转 -45°，占画布约 60%。"""
    glyph = link_glyph().rotate(-45, resample=Image.BICUBIC, expand=False)
    bbox = glyph.getbbox()
    glyph = glyph.crop(bbox)
    target = int(size * 0.60)
    scale = target / max(glyph.size)
    glyph = glyph.resize((max(1, int(glyph.width * scale)), max(1, int(glyph.height * scale))), Image.LANCZOS)
    canvas = Image.new('RGB', (size, size), bg)
    solid = Image.new('RGB', glyph.size, fg)
    canvas.paste(solid, ((size - glyph.width) // 2, (size - glyph.height) // 2), glyph)
    return canvas


def main():
    pal = read_palettes()
    # 主图标：涟青
    master = render(pal['teal']['bg'], pal['teal']['primary'], 1024)
    os.makedirs(os.path.join(ROOT, 'assets/icon'), exist_ok=True)
    master.save(os.path.join(ROOT, 'assets/icon/app_icon.png'))
    master.save(os.path.join(ROOT, 'launcher/windows/app_icon.ico'),
                sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    res = os.path.join(ROOT, 'android/app/src/main/res')
    for vid in VARIANTS:
        p = pal[vid]
        big = render(p['bg'], p['primary'], 512)
        for dens, px in DENSITY.items():
            name = 'ic_launcher.png' if vid == 'teal' else f'ic_launcher_{vid}.png'
            folder = os.path.join(res, f'mipmap-{dens}')
            os.makedirs(folder, exist_ok=True)
            big.resize((px, px), Image.LANCZOS).save(os.path.join(folder, name))
    print('ok')


if __name__ == '__main__':
    main()
