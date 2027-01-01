"""生成涟 Link 的桌面图标、启动页资源与清单中的图标别名（仿书忆的做法）。

规则（与书忆一致）：
- 图形：白色链条形状（tools/glyph_mask.png，来自已通过的版本）。
- 亮色图标：纯白底 + 配色主色链条；深色图标：纯黑底 + 配色主色链条。
  主色与底色对比度不足 3:1 时，自动把主色向黑/白方向调整到可见。
- 变体：19 个配色 × 亮暗 = 38 个，id 形如 teal_light / night_dark。
- 启动页：纯色底（亮：teal 配色的 bg；暗：黑）+ 居中链条（与图标同色规则）。
- 清单：在 AndroidManifest.xml 中用 ICON_ALIASES 标记之间写入 38 个 activity-alias，
  旧的 .IconTeal 保留为兼容入口（已安装用户升级后由 Dart 同步切换到 TealLight）。

用法：python3 tools/make_icons.py   （需要 pillow）
"""
import os
import re
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
THEME = os.path.join(ROOT, 'lib/src/theme.dart')
MASK = os.path.join(os.path.dirname(__file__), 'glyph_mask.png')
MANIFEST = os.path.join(ROOT, 'android/app/src/main/AndroidManifest.xml')
RES = os.path.join(ROOT, 'android/app/src/main/res')
DENSITY = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
GLYPH_SCALE = 0.60
BEGIN = '<!-- ICON_ALIASES_BEGIN（由 tools/make_icons.py 生成，勿手改） -->'
END = '<!-- ICON_ALIASES_END -->'


def read_palettes():
    src = open(THEME, encoding='utf8').read()
    out = {}
    for m in re.finditer(r"const AppPalette \w+ = AppPalette\((.*?)\);", src, re.S):
        body = m.group(1)
        pid = re.search(r"id: '(\w+)'", body).group(1)

        def hx(name):
            h = re.search(name + r": Color\(0xFF(\w{6})\)", body).group(1)
            return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

        out[pid] = {'primary': hx('primary'), 'bg': hx('bg')}
    assert len(out) == 19, f'expected 19 palettes, got {len(out)}'
    return out


def lum(c):
    def ch(v):
        v = v / 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(x) for x in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def ensure(fg, bg, min_ratio=3.0):
    """主色与底色对比度不足时，向对立方向（黑/白）调整主色。"""
    if contrast(fg, bg) >= min_ratio:
        return fg
    target = BLACK if lum(bg) > 0.5 else WHITE
    for i in range(1, 101):
        t = i / 100
        c = tuple(round(fg[k] + (target[k] - fg[k]) * t) for k in range(3))
        if contrast(c, bg) >= min_ratio:
            return c
    return target


def glyph_mask(size):
    mask = Image.open(MASK).convert('L')
    mask = mask.crop(mask.getbbox())
    scale = size * GLYPH_SCALE / max(mask.size)
    return mask.resize((round(mask.width * scale), round(mask.height * scale)), Image.LANCZOS)


def place(size, mask):
    x = (size - mask.width) // 2
    y = (size - mask.height) // 2
    return x, y


def render(bg, fg, size):
    mask = glyph_mask(size)
    canvas = Image.new('RGB', (size, size), bg)
    canvas.paste(Image.new('RGB', mask.size, fg), place(size, mask), mask)
    return canvas


# 圆角比例：接近系统图标的超椭圆外形（约 22%）。用于不做自适应裁切的图标（PNG 兜底、Windows ico），
# 使这些图标显示为圆角方形而不是生硬的方块。自适应图标（anydpi-v26）仍保持满版，由启动器裁切。
CORNER = 0.2237


def round_corners(img, frac=CORNER):
    """把图片裁成圆角方形（透明角），4 倍超采样以保证边缘平滑。"""
    size = img.size[0]
    k = 4
    m = Image.new('L', (size * k, size * k), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [0, 0, size * k - 1, size * k - 1], radius=int(size * k * frac), fill=255)
    m = m.resize((size, size), Image.LANCZOS)
    out = img.convert('RGBA')
    out.putalpha(m)
    return out


def render_transparent(fg, size):
    mask = glyph_mask(size)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.paste(Image.new('RGBA', mask.size, fg + (255,)), place(size, mask), mask)
    return canvas


def hex_argb(c):
    return '#FF%02X%02X%02X' % c


def camel(pid):
    return ''.join(p[:1].upper() + p[1:] for p in pid.split('_'))


def alias_xml(name, icon, enabled):
    dis = '' if enabled else '\n            android:enabled="false"'
    return (
        '        <activity-alias\n'
        f'            android:name="{name}"\n'
        '            android:targetActivity=".MainActivity"\n'
        '            android:label="涟 Link"\n'
        f'            android:icon="{icon}"{dis}\n'
        '            android:exported="true">\n'
        '            <intent-filter>\n'
        '                <action android:name="android.intent.action.MAIN" />\n'
        '                <category android:name="android.intent.category.LAUNCHER" />\n'
        '            </intent-filter>\n'
        '        </activity-alias>'
    )


def write_manifest(ids):
    parts = [BEGIN, alias_xml('.IconTeal', '@mipmap/ic_launcher', True)]
    for pid in ids:
        for mode in ('light', 'dark'):
            parts.append(alias_xml(f'.Icon{camel(pid)}{mode.capitalize()}',
                                   f'@mipmap/ic_launcher_{pid}_{mode}', False))
    parts.append(END)
    block = '\n'.join(parts)
    s = open(MANIFEST, encoding='utf8').read()
    if BEGIN in s:
        a = s.index(BEGIN)
        b = s.index(END) + len(END)
    else:
        a = s.index('        <!-- 桌面图标别名')
        b = s.rindex('</activity-alias>') + len('</activity-alias>')
    s = s[:a] + block + s[b:]
    open(MANIFEST, 'w', encoding='utf8').write(s)


# ---- 自适应图标（安卓 8.0+，mipmap-anydpi-v26）----
# 背景层：纯色（亮 #FFFFFF / 深 #000000）；前景层：链条，按 108dp 画布的 66dp 安全圆内缩放，
# 这样无论启动器裁成圆角方形、圆形还是其他形状，链条都不会被切掉。
FG_SIZE = 432                # 108dp × 4
SAFE_RADIUS = 0.29           # 安全圆半径占画布的比例（33dp / 108dp ≈ 0.306，留一点余量）


def glyph_fit(size, allowed_frac):
    """缩放链条，使其所有像素都位于半径 allowed_frac×size 的圆内（以画布中心计）。"""
    m = glyph_mask(size)
    x0, y0 = place(size, m)
    px = m.load()
    c = size / 2
    r = 0.0
    for y in range(m.height):
        for x in range(m.width):
            if px[x, y] > 64:
                dx = x0 + x + 0.5 - c
                dy = y0 + y + 0.5 - c
                d = (dx * dx + dy * dy) ** 0.5
                if d > r:
                    r = d
    allowed = allowed_frac * size
    if r > allowed:
        f = allowed / r
        m = m.resize((round(m.width * f), round(m.height * f)), Image.LANCZOS)
    return m


def render_fg(fg, size):
    m = glyph_fit(size, SAFE_RADIUS)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.paste(Image.new('RGBA', m.size, fg + (255,)), place(size, m), m)
    return canvas


def adaptive_xml(bg_name, fg_name):
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        f'    <background android:drawable="@color/{bg_name}" />\n'
        f'    <foreground android:drawable="@drawable/{fg_name}" />\n'
        f'    <monochrome android:drawable="@drawable/{fg_name}" />\n'
        '</adaptive-icon>\n'
    )


def write_adaptive(prim, ids, splash_light):
    os.makedirs(os.path.join(RES, 'mipmap-anydpi-v26'), exist_ok=True)
    os.makedirs(os.path.join(RES, 'drawable-nodpi'), exist_ok=True)
    for pid in ids:
        for mode in ('light', 'dark'):
            bg = WHITE if mode == 'light' else BLACK
            fg = ensure(prim[pid]['primary'], bg)
            fg_name = f'ic_fg_{pid}_{mode}'
            render_fg(fg, FG_SIZE).save(os.path.join(RES, 'drawable-nodpi', fg_name + '.png'))
            xml = adaptive_xml(f'icon_bg_{mode}', fg_name)
            open(os.path.join(RES, 'mipmap-anydpi-v26', f'ic_launcher_{pid}_{mode}.xml'), 'w', encoding='utf8').write(xml)
            if pid == 'teal' and mode == 'light':
                open(os.path.join(RES, 'mipmap-anydpi-v26', 'ic_launcher.xml'), 'w', encoding='utf8').write(xml)
    with open(os.path.join(RES, 'values/launcher_colors.xml'), 'w', encoding='utf8') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
                f'    <color name="splash_bg">{hex_argb(splash_light)}</color>\n'
                '    <color name="splash_bg_dark">#FF000000</color>\n'
                '    <color name="icon_bg_light">#FFFFFFFF</color>\n'
                '    <color name="icon_bg_dark">#FF000000</color>\n'
                '</resources>\n')


def main():
    prim = read_palettes()
    ids = list(prim.keys())
    teal = prim['teal']

    # 主图标（亮色，白底 + 涟青链条）
    master_fg = ensure(teal['primary'], WHITE)
    master = render(WHITE, master_fg, 1024)
    os.makedirs(os.path.join(ROOT, 'assets/icon'), exist_ok=True)
    master.save(os.path.join(ROOT, 'assets/icon/app_icon.png'))
    round_corners(master).save(os.path.join(ROOT, 'launcher/windows/app_icon.ico'),
                sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

    # 清理旧的无后缀变体 mipmap
    for dens in DENSITY:
        folder = os.path.join(RES, f'mipmap-{dens}')
        os.makedirs(folder, exist_ok=True)
        for f in os.listdir(folder):
            if f.startswith('ic_launcher') and f.endswith('.png') and not f.endswith(('_light.png', '_dark.png')) and f != 'ic_launcher.png':
                os.remove(os.path.join(folder, f))

    # 图标变体：每个配色 × 亮暗
    for pid in ids:
        for mode in ('light', 'dark'):
            bg = WHITE if mode == 'light' else BLACK
            fg = ensure(prim[pid]['primary'], bg)
            big = render(bg, fg, 512)
            names = [f'ic_launcher_{pid}_{mode}.png']
            if pid == 'teal' and mode == 'light':
                names.append('ic_launcher.png')
            for dens, px in DENSITY.items():
                for name in names:
                    round_corners(big.resize((px, px), Image.LANCZOS)).save(os.path.join(RES, f'mipmap-{dens}', name))

    # 启动页：底色 + 居中链条（亮：teal 配色 bg；暗：黑）
    splash_light = teal['bg']
    os.makedirs(os.path.join(RES, 'drawable-nodpi'), exist_ok=True)
    os.makedirs(os.path.join(RES, 'drawable-night-nodpi'), exist_ok=True)
    os.makedirs(os.path.join(RES, 'values'), exist_ok=True)
    render_transparent(ensure(teal['primary'], splash_light), 480).save(
        os.path.join(RES, 'drawable-nodpi/ic_splash_glyph.png'))
    render_transparent(ensure(teal['primary'], BLACK), 480).save(
        os.path.join(RES, 'drawable-night-nodpi/ic_splash_glyph.png'))
    with open(os.path.join(RES, 'values/launcher_colors.xml'), 'w', encoding='utf8') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
                f'    <color name="splash_bg">{hex_argb(splash_light)}</color>\n'
                '    <color name="splash_bg_dark">#FF000000</color>\n'
                '</resources>\n')

    write_adaptive(prim, ids, splash_light)
    write_manifest(ids)
    print('ok', len(ids), 'palettes ×2 modes')


if __name__ == '__main__':
    main()
