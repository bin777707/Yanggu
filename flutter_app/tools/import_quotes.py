#!/usr/bin/env python3
"""从《心理健康主题经典语录》文本生成 assets/quotes/quotes.json。

支持两种条目格式（UTF-8，可带 BOM）：
1. 单行：「NNNN. 原文 〔出处〕」（第九节诗词条目为「NNNN. 原文——作者《篇名》 〔以下均为…〕」，出处取「——」之后）；
2. 多行：「NNNN. 原文」，随后缩进的「出处：…」行给出出处；「原文摘句」「核对备注」等缩进行忽略。

只收录带编号的条目；遇到无法解析的编号行或缺少出处的条目直接报错，避免静默丢条或编造出处。
章节标题与分隔线不收录。

用法（在 flutter_app 目录执行）：
  python3 tools/import_quotes.py "../google_drive/心理健康主题经典语录_累计504条_世界原典版.txt"
"""
import json
import os
import re
import sys

ENTRY = re.compile(r'^(\d{4})\. (.+)$')
BRACKET = re.compile(r'^(.+?) 〔(.+?)〕$')
POEM_NOTE = '以下均为'
SECTION = re.compile(r'^[一二三四五六七八九十]+、')


def split_author(source):
    head = re.split(r'[《（(，,；;]', source, maxsplit=1)[0].strip()
    return head or '佚名'


def parse(path):
    lines = open(path, encoding='utf-8-sig').read().splitlines()
    entries = []  # dict: no, line, text, source
    cur = None
    for no, line in enumerate(lines, 1):
        if not line.strip() or line.startswith('==') or line.startswith('--') or SECTION.match(line):
            cur = None
            continue
        if re.match(r'^\d{4}\.', line):
            m = ENTRY.match(line)
            if not m:
                raise SystemExit(f'第 {no} 行无法解析：{line[:60]}')
            cur = {'no': int(m.group(1)), 'line': no, 'body': m.group(2).strip(), 'source': None}
            entries.append(cur)
            continue
        if cur is not None and line[:1] in (' ', '\t') and line.strip().startswith('出处：') and cur['source'] is None:
            cur['source'] = line.strip()[len('出处：'):].strip()
    out, ids = [], []
    for e in entries:
        body = e['body']
        b = BRACKET.match(body)
        if b:
            text, bracket = b.group(1).strip(), b.group(2).strip()
            if bracket.startswith(POEM_NOTE):
                if '——' not in text:
                    raise SystemExit(f'第 {e["line"]} 行诗词条目缺少「——」出处：{body[:60]}')
                text, source = [x.strip() for x in text.split('——', 1)]
                author = split_author(source)
            else:
                source = bracket
                author = split_author(source)
        else:
            if not e['source']:
                raise SystemExit(f'第 {e["line"]} 行条目缺少出处：{body[:60]}')
            text, source = body, e['source']
            author = split_author(source)
        out.append({'text': text, 'author': author, 'source': source})
        ids.append(e['no'])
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
