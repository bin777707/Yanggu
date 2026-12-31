# -*- coding: utf-8 -*-
"""生成默认安装包图标（pre-8.0 设备及安装包文件使用的 PNG）：白底圆角方形 + 绿色新芽。
颜色与 launcher/android/res/drawable/ic_fg_shuyi_light.xml 一致（#7A9A72）。
用法：python3 tools/gen_app_icon.py （需要 Pillow，在 flutter_app 目录执行）"""
import math, os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
LAUNCHER = os.path.join(HERE, '..', 'launcher')
GREEN = (0x7A, 0x9A, 0x72, 255)
WHITE = (255, 255, 255, 255)
SS = 4  # 超采样倍数，缩小后抗锯齿

def bez(p0, p1, p2, p3, n=24):
    out = []
    for i in range(1, n + 1):
        t = i / n
        mt = 1 - t
        out.append((mt**3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t**3 * p3[0],
                    mt**3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t**3 * p3[1]))
    return out

def render(size):
    S = size * SS
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # 圆角方形底（约 22% 圆角，接近系统图标形状）
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=WHITE)
    k = S / 24 * 0.56  # 24 单位坐标 -> 像素，新芽占画面约一半
    ox, oy = S / 2 - 12 * k, S / 2 - 13 * k
    P = lambda x, y: (ox + x * k, oy + y * k)
    w = max(2, int(1.6 * k))
    # 茎与底部横线
    d.line([P(12, 21), P(12, 13)], fill=GREEN, width=w)
    d.line([P(8, 21), P(16, 21)], fill=GREEN, width=w)
    # 左叶：M12 13 C12 8.5 8.5 5 4 5 c0 4.5 3.5 8 8 8 Z
    leaf1 = [P(12, 13)] + bez(P(12, 13), P(12, 8.5), P(8.5, 5), P(4, 5)) + bez(P(4, 5), P(4, 9.5), P(7.5, 13), P(12, 13))
    # 右叶：M12 13 c0-4 3-7 8-7 0 4-3 7-8 7 Z
    leaf2 = [P(12, 13)] + bez(P(12, 13), P(12, 9), P(15, 6), P(20, 6)) + bez(P(20, 6), P(20, 10), P(17, 13), P(12, 13))
    d.polygon(leaf1, fill=GREEN)
    d.polygon(leaf2, fill=GREEN)
    return img.resize((size, size), Image.LANCZOS)

SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
for name, px in SIZES.items():
    folder = os.path.join(LAUNCHER, f'mipmap-{name}')
    os.makedirs(folder, exist_ok=True)
    render(px).save(os.path.join(folder, 'ic_launcher.png'))
render(512).save(os.path.join(LAUNCHER, 'preview-512.png'))
print('ok')
