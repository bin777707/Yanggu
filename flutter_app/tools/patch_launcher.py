# -*- coding: utf-8 -*-
"""给 flutter create 生成的 AndroidManifest.xml 打补丁：
- 移除 MainActivity 上的 LAUNCHER 入口（MainActivity 保留，作为各变体 Activity 的父类）；
- 为每个变体声明一个非导出的 Launch_<变体> Activity：复制 MainActivity 的配置项，
  带 LaunchTheme_<变体>（启动页）与 NormalTheme_<变体>（启动后的普通界面底色）；
- 为每个变体添加 activity-alias（桌面入口），指向对应的 Launch_<变体>，默认只启用 shuyi_light。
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

# 变体 Activity 的模板：去掉入口与 MainActivity 自带的主题/普通主题元数据，再换成本变体的
template = re.sub(r'\s*<intent-filter>.*?</intent-filter>', '', new_block, flags=re.S)
template = re.sub(r'\s*android:theme="[^"]*"', '', template)
template = re.sub(r'\s*<meta-data\s[^>]*io\.flutter\.embedding\.android\.NormalTheme[^>]*/>', '', template)
template = re.sub(r'\s*android:exported="[^"]*"', '', template)
# 把 <activity ...> 开标签内的属性整理为：name / exported / theme，其余属性保留
head = re.match(r'<activity(\s[^>]*)>', template, re.S)
attrs = head.group(1)
rest_body = template[head.end():]
decls = []
aliases = []
for v in variants:
    attr_text = re.sub(r'android:name="[^"]*"', f'android:name=".Launch_{v}"', attrs, count=1)
    decl = (f'        <activity{attr_text}\n'
            f'            android:exported="false"\n'
            f'            android:theme="@style/LaunchTheme_{v}">\n'
            f'            <meta-data\n'
            f'                android:name="io.flutter.embedding.android.NormalTheme"\n'
            f'                android:resource="@style/NormalTheme_{v}" />'
            + rest_body)
    decls.append(decl)
    enabled = 'true' if v == 'shuyi_light' else 'false'
    aliases.append(
        f'        <activity-alias\n'
        f'            android:name=".Icon_{v}"\n'
        f'            android:targetActivity=".Launch_{v}"\n'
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
xml = xml.replace('</application>', ''.join(decls) + ''.join(aliases) + '    </application>')
open(manifest, 'w', encoding='utf-8').write(xml)
print('patched', len(variants), 'variants (activities + aliases)')
