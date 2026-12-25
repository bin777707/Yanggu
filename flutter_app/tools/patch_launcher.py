# -*- coding: utf-8 -*-
"""给 flutter create 生成的 AndroidManifest.xml 打补丁：
- 移除 MainActivity 上的 LAUNCHER 入口；
- 为每个变体添加 activity-alias（入口），默认只启用 shuyi_light。
用法：python3 tools/patch_launcher.py <AndroidManifest.xml> <variants.txt>"""
import re, sys

manifest, variants_file = sys.argv[1], sys.argv[2]
xml = open(manifest, encoding='utf-8').read()
variants = [v.strip() for v in open(variants_file, encoding='utf-8') if v.strip()]

m = re.search(r'<activity\s[^>]*android:name="\.MainActivity"[^>]*>.*?</activity>', xml, re.S)
if not m:
    raise SystemExit('找不到 .MainActivity，无法打补丁')
block = m.group(0)
new_block = re.sub(r'\s*<category android:name="android\.intent\.category\.LAUNCHER"\s*/>', '', block)
if new_block == block:
    raise SystemExit('MainActivity 中没有 LAUNCHER 入口')
xml = xml.replace(block, new_block)

aliases = []
for v in variants:
    enabled = 'true' if v == 'shuyi_light' else 'false'
    aliases.append(
        f'        <activity-alias\n'
        f'            android:name=".Icon_{v}"\n'
        f'            android:targetActivity=".MainActivity"\n'
        f'            android:enabled="{enabled}"\n'
        f'            android:exported="true"\n'
        f'            android:icon="@mipmap/ic_{v}"\n'
        f'            android:label="书忆">\n'
        f'            <intent-filter>\n'
        f'                <action android:name="android.intent.action.MAIN" />\n'
        f'                <category android:name="android.intent.category.LAUNCHER" />\n'
        f'            </intent-filter>\n'
        f'        </activity-alias>\n')
assert xml.count('</application>') == 1
xml = xml.replace('</application>', ''.join(aliases) + '    </application>')
open(manifest, 'w', encoding='utf-8').write(xml)
print('patched', len(variants), 'aliases')
