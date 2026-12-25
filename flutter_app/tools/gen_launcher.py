# -*- coding: utf-8 -*-
"""生成桌面图标与启动页资源。
- 新芽为纯色矢量，颜色取主题强调色（亮色背景用 primary，暗色背景必要时提亮）；
- 图标背景为纯白（亮）或纯黑（暗）；
- 每个 配色 × 明暗 生成：
  · mipmap-anydpi-v26/ic_<id>.xml（自适应图标）与 drawable/ic_fg_<id>.xml（新芽）；
  · drawable/launch_<id>.xml（启动页图层：应用底色 + 新芽）；
  · values/launcher_themes.xml 中的 LaunchTheme_<id>（启动主题）与 NormalTheme_<id>（启动后的普通界面底色）；
  · LaunchVariants.kt 中的 Launch_<id> Activity（activity-alias 无法单独设置主题，因此每个变体需要一个真正的 Activity）；
- variants.txt 列出全部变体，供 patch_launcher.py 生成 activity-alias 与 Activity 声明。
用法：python3 tools/gen_launcher.py （在 flutter_app 目录执行）"""
import os, re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', 'launcher', 'android')
THEME = os.path.join(HERE, '..', 'lib', 'theme.dart')

src = open(THEME, encoding='utf-8').read()
palettes = []  # (id, primary, bg)
for block in re.finditer(r'const Palette pal\w+ = Palette\((.*?)\);', src, re.S):
    body = block.group(1)
    pid = re.search(r"id:\s*'([a-z]+)'", body).group(1)
    prim = re.search(r'primary:\s*Color\(0xFF([0-9A-Fa-f]{6})\)', body).group(1).upper()
    bg = re.search(r'bg:\s*Color\(0xFF([0-9A-Fa-f]{6})\)', body).group(1).upper()
    palettes.append((pid, prim, bg))
assert len(palettes) == 19, palettes  # 与 theme.dart 中 palettes 一致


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

# 颜色：每个配色的底色（与应用 bg 一致，Flutter 首帧同色）
colors = ['<?xml version="1.0" encoding="utf-8"?>', '<resources>']
for mode, bg in BG.items():
    colors.append(f'    <color name="launcher_bg_{mode}">#FF{bg}</color>')
for pid, prim, bg in palettes:
    colors.append(f'    <color name="splash_{pid}">#FF{bg}</color>')
colors.append('    <color name="splash_bg">#FFFBF9F5</color>')
colors.append('    <color name="splash_bg_dark">#FF121A26</color>')
colors.append('</resources>')
open(os.path.join(ROOT, 'res', 'values', 'launcher_colors.xml'), 'w', encoding='utf-8').write('\n'.join(colors) + '\n')

themes = ['<?xml version="1.0" encoding="utf-8"?>',
          '<!-- 由 tools/gen_launcher.py 生成：每个桌面图标变体一套启动主题 -->', '<resources>']
kt = ['// 由 tools/gen_launcher.py 生成：每个桌面图标变体对应一个 Activity，各自带启动主题',
      '// （activity-alias 不能单独设置 android:theme，所以每个变体需要自己的 Activity）',
      'package app.shuyi.journal', '']

for pid, prim, bg in palettes:
    for mode in BG:
        vid = f'{pid}_{mode}'
        variants.append(vid)
        # 父主题按配色底色明暗选择（决定状态栏图标颜色），与图标明暗无关
        parent = 'Theme.Black.NoTitleBar' if lum(bg) < 0.25 else 'Theme.Light.NoTitleBar'
        acc = accent(prim, mode)
        adaptive = ('<?xml version="1.0" encoding="utf-8"?>\n'
                    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
                    f'    <background android:drawable="@color/launcher_bg_{mode}"/>\n'
                    f'    <foreground android:drawable="@drawable/ic_fg_{vid}"/>\n'
                    '</adaptive-icon>\n')
        open(os.path.join(ROOT, 'res', 'mipmap-anydpi-v26', f'ic_{vid}.xml'), 'w', encoding='utf-8').write(adaptive)
        open(os.path.join(ROOT, 'res', 'drawable', f'ic_fg_{vid}.xml'), 'w', encoding='utf-8').write(fg_xml(acc))
        # 启动页图层（Android 11 及以下的窗口背景）
        open(os.path.join(ROOT, 'res', 'drawable', f'launch_{vid}.xml'), 'w', encoding='utf-8').write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            '<layer-list xmlns:android="http://schemas.android.com/apk/res/android">\n'
            f'    <item android:drawable="@color/splash_{pid}" />\n'
            '    <item android:width="96dp" android:height="96dp" android:gravity="center"\n'
            f'        android:drawable="@drawable/ic_fg_{vid}" />\n'
            '</layer-list>\n')
        themes += [
            f'    <style name="LaunchTheme_{vid}" parent="@android:style/{parent}">',
            f'        <item name="android:windowBackground">@drawable/launch_{vid}</item>',
            f'        <item name="android:windowSplashScreenBackground">@color/splash_{pid}</item>',
            f'        <item name="android:windowSplashScreenAnimatedIcon">@drawable/ic_fg_{vid}</item>',
            '    </style>',
            f'    <style name="NormalTheme_{vid}" parent="@android:style/{parent}">',
            f'        <item name="android:windowBackground">@color/splash_{pid}</item>',
            '    </style>',
        ]
        kt.append(f'class Launch_{vid} : MainActivity()')

themes.append('</resources>')
open(os.path.join(ROOT, 'res', 'values', 'launcher_themes.xml'), 'w', encoding='utf-8').write('\n'.join(themes) + '\n')
open(os.path.join(ROOT, 'LaunchVariants.kt'), 'w', encoding='utf-8').write('\n'.join(kt) + '\n')
open(os.path.join(ROOT, 'variants.txt'), 'w', encoding='utf-8').write('\n'.join(variants) + '\n')
print('generated', len(variants), 'variants')
