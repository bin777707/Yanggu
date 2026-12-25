# -*- coding: utf-8 -*-
"""生成桌面图标资源（自适应图标，Android 8.0+）。
- 新芽为纯色矢量，颜色取主题强调色（亮色背景用 primary，暗色背景必要时提亮）；
- 背景为纯白（亮）或纯黑（暗）；
- 每个 配色 × 明暗 生成一套 mipmap-anydpi-v26/ic_<id>_<mode>.xml；
- variants.txt 列出全部变体，供 patch_launcher.py 生成 activity-alias。
用法：python3 tools/gen_launcher.py （在 flutter_app 目录执行）"""
import os, re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'launcher', 'android')
THEME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib', 'theme.dart')

src = open(THEME, encoding='utf-8').read()
palettes = []
for block in re.finditer(r'const Palette pal\w+ = Palette\((.*?)\);', src, re.S):
    body = block.group(1)
    pid = re.search(r"id:\s*'([a-z]+)'", body).group(1)
    prim = re.search(r'primary:\s*Color\(0xFF([0-9A-Fa-f]{6})\)', body).group(1)
    palettes.append((pid, prim.upper()))
assert len(palettes) == 12, palettes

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
        return mix(prim, 'FFFFFF', 0.45)  # 暗色背景上太暗的颜色提亮
    if mode == 'light' and lum(prim) > 0.75:
        return mix(prim, '000000', 0.3)   # 亮色背景上太浅的颜色加深
    return prim

# 新芽路径取自 src/js/icons.js 的 sprout（24 单位坐标），放大到 108dp 画布并居中于安全区
SPROUT = [
    ('M12 21v-8', False),
    ('M12 13C12 8.5 8.5 5 4 5c0 4.5 3.5 8 8 8Z', True),
    ('M12 13c0-4 3-7 8-7 0 4-3 7-8 7Z', True),
    ('M8 21h8', False),
]

def fg_xml(color):
    paths = []
    for d, filled in SPROUT:
        fill = f'\n        android:fillColor="#FF{color}"' if filled else ''
        paths.append(
            f'    <path{fill}\n        android:strokeColor="#FF{color}"\n        android:strokeWidth="2"\n'
            f'        android:strokeLineCap="round"\n        android:strokeLineJoin="round"\n'
            f'        android:pathData="{d}"/>')
    return ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    android:width="108dp"\n    android:height="108dp"\n'
            '    android:viewportWidth="108"\n    android:viewportHeight="108">\n'
            '  <group\n      android:scaleX="2.25"\n      android:scaleY="2.25"\n'
            '      android:translateX="27"\n      android:translateY="27">\n'
            + '\n'.join(paths) + '\n  </group>\n</vector>\n')

BG = {'light': 'FFFFFF', 'dark': '000000'}
variants = []
colors = ['<?xml version="1.0" encoding="utf-8"?>', '<resources>']
for mode, bg in BG.items():
    colors.append(f'    <color name="launcher_bg_{mode}">#FF{bg}</color>')
colors.append('    <color name="splash_bg">#FFFBF9F5</color>')
colors.append('    <color name="splash_bg_dark">#FF121A26</color>')
colors.append('</resources>')
open(os.path.join(ROOT, 'res', 'values', 'launcher_colors.xml'), 'w', encoding='utf-8').write('\n'.join(colors) + '\n')

for pid, prim in palettes:
    for mode in BG:
        vid = f'{pid}_{mode}'
        variants.append(vid)
        acc = accent(prim, mode)
        open(os.path.join(ROOT, 'res', 'drawable', f'ic_fg_{vid}.xml'), 'w', encoding='utf-8').write(fg_xml(acc))
        adaptive = ('<?xml version="1.0" encoding="utf-8"?>\n'
                    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                    f'    <background android:drawable="@color/launcher_bg_{mode}"/>\n'
                    f'    <foreground android:drawable="@drawable/ic_fg_{vid}"/>\n'
                    '</adaptive-icon>\n')
        open(os.path.join(ROOT, 'res', 'mipmap-anydpi-v26', f'ic_{vid}.xml'), 'w', encoding='utf-8').write(adaptive)

open(os.path.join(ROOT, 'variants.txt'), 'w', encoding='utf-8').write('\n'.join(variants) + '\n')
print('generated', len(variants), 'variants')
