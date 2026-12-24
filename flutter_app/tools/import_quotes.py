#!/usr/bin/env python3
"""从《心理健康主题经典语录_可追溯原文精选》生成 assets/quotes/quotes.json。

输入格式（UTF-8，可带 BOM）：每条为「NNNN. 原文 〔出处〕」；
第九节诗词条目为「NNNN. 原文——作者《篇名》 〔以下均为…〕」，出处取「——」之后。
只收录带编号的条目；遇到无法解析的编号行直接报错，避免静默丢条。

用法（在 flutter_app 目录执行）：
  python3 tools/import_quotes.py ../google_drive/心理健康主题经典语录_可追溯原文精选.txt
"""
import json
import os
import re
import sys

ENTRY = re.compile(r'^(\d{4})\. (.+?) 〔(.+?)〕$')
POEM_NOTE = '以下均为'


def parse(path):
    lines = open(path, encoding='utf-8-sig').read().splitlines()
    out, ids = [], []
    for no, line in enumerate(lines, 1):
        if not re.match(r'^\d{4}\.', line):
            continue
        m = ENTRY.match(line)
        if not m:
            raise SystemExit(f'第 {no} 行无法解析：{line[:60]}')
        num, text, bracket = m.group(1), m.group(2).strip(), m.group(3).strip()
        if bracket.startswith(POEM_NOTE):
            if '——' not in text:
                raise SystemExit(f'第 {no} 行诗词条目缺少「——」出处：{line[:60]}')
            text, source = [x.strip() for x in text.split('——', 1)]
            head = source.split('《', 1)[0].strip()
            author = head or '佚名'
        else:
            source = bracket
            head = bracket.split('《', 1)[0].strip()
            author = head or '庄周（传）'
        out.append({'text': text, 'author': author, 'source': source})
        ids.append(int(num))
    if len(set(ids)) != len(ids):
        raise SystemExit('编号重复')
    return out


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    quotes = parse(sys.argv[1])
    dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'quotes', 'quotes.json')
    with open(dest, 'w', encoding='utf-8') as f:
        json.dump(quotes, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(f'已写入 {len(quotes)} 条 -> {os.path.normpath(dest)}')


if __name__ == '__main__':
    main()
