#!/usr/bin/env python3
"""构建独立单文件教师端：排布大师-教师端.html

把 teacher/template.html 的三个占位符替换为：
  /*__TEACHER_CSS__*/  <- teacher/teacher.css
  /*__DATA_JS__*/      <- assets/data.js（元素数据与排布计算，与学生页同源）
  /*__TEACHER_JS__*/   <- teacher/teacher.js
产物写到 dist/排布大师-教师端.html（dist/ 已被 gitignore）。
"""
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
tpl = (root / 'teacher' / 'template.html').read_text(encoding='utf-8')
css = (root / 'teacher' / 'teacher.css').read_text(encoding='utf-8')
data_js = (root / 'assets' / 'data.js').read_text(encoding='utf-8')
teacher_js = (root / 'teacher' / 'teacher.js').read_text(encoding='utf-8')

out = tpl
for marker, content in [('/*__TEACHER_CSS__*/', css),
                        ('/*__DATA_JS__*/', data_js),
                        ('/*__TEACHER_JS__*/', teacher_js)]:
    assert marker in out, '模板缺少占位符: ' + marker
    assert '</script' not in content.lower() or marker == '/*__DATA_JS__*/'
    out = out.replace(marker, content, 1)

assert '__TEACHER_CSS__' not in out and '__DATA_JS__' not in out and '__TEACHER_JS__' not in out
assert 'src="assets/' not in out and 'href="assets/' not in out, '仍有外部引用!'

dist = root / 'dist'
dist.mkdir(exist_ok=True)
target = dist / '排布大师-教师端.html'
target.write_text(out, encoding='utf-8')
print('teacher single HTML:', target, target.stat().st_size, 'bytes')
