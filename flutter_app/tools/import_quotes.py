# -*- coding: utf-8 -*-
"""把 语录.txt（2000 条）转换为 assets/quotes/quotes.json。
用法：python3 tools/import_quotes.py <语录.txt 路径>
- 0001–0100：格式为 “原文”——作者，下一行“出处/说明”作为 source。
- 0101–2000：编辑转述，author 固定为“编辑转述”，source 为所属主题与参照人物（非人物原话）。"""
import json, os, re, sys

src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'quotes', 'quotes.json')
lines = [l.rstrip('\n') for l in open(src, encoding='utf-8')]

entries, theme, refs = [], '', ''
i = 0
while i < len(lines):
    l = lines[i].strip()
    m = re.match(r'^【主题：(.+)】$', l)
    if m:
        theme = m.group(1)
    elif l.startswith('思想参照：') and theme:
        refs = l.split('：', 1)[1]
    m = re.match(r'^(\d{4})\\?\.\s*(.*)$', l)
    if m:
        num, body = int(m.group(1)), m.group(2).strip()
        if num <= 100:
            mm = re.match(r'^[“"](.*)[”"]\s*——\s*(.+)$', body)
            if not mm:
                raise SystemExit(f'无法解析第 {num} 条: {body}')
            text, author = mm.group(1), mm.group(2).strip()
            nxt = lines[i + 1].strip() if i + 1 < len(lines) else ''
            source = nxt.split('：', 1)[1].strip() if nxt.startswith('出处/说明：') else ''
            entries.append({'text': text, 'author': author, 'source': source})
        else:
            entries.append({'text': body, 'author': '编辑转述',
                            'source': f'主题：{theme}｜参照：{refs}（非人物原话）'})
    i += 1

assert len(entries) == 2000, len(entries)
assert len({e['text'] for e in entries}) == 2000, 'duplicate text'
with open(out, 'w', encoding='utf-8') as f:
    json.dump(entries, f, ensure_ascii=False, indent=1)
print('written', len(entries), out)
