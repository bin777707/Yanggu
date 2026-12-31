import 'package:flutter/material.dart';

import 'theme.dart';

/// 按字符类别分别套用字体的文本：中文用正文字体，英文字母、数字可各自关联字体。
/// 未设置英文/数字字体时，整段文字使用普通 Text 渲染。
class ScriptText extends StatelessWidget {
  const ScriptText(
    this.data, {
    super.key,
    this.style,
    this.maxLines,
    this.overflow,
    this.textAlign,
    this.softWrap,
  });

  final String data;
  final TextStyle? style;
  final int? maxLines;
  final TextOverflow? overflow;
  final TextAlign? textAlign;
  final bool? softWrap;

  @override
  Widget build(BuildContext context) {
    if (latinFamily == null && digitFamily == null) {
      return Text(data, style: style, maxLines: maxLines, overflow: overflow, textAlign: textAlign, softWrap: softWrap);
    }
    return Text.rich(
      TextSpan(children: _spans()),
      style: style,
      maxLines: maxLines,
      overflow: overflow,
      textAlign: textAlign,
      softWrap: softWrap,
    );
  }

  /// 0 其他（中文与符号）、1 英文字母、2 数字
  static int _kind(int c) {
    if (c >= 0x30 && c <= 0x39) return 2;
    if ((c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A)) return 1;
    return 0;
  }

  List<TextSpan> _spans() {
    final out = <TextSpan>[];
    final buf = StringBuffer();
    var kind = 0;

    void flush() {
      if (buf.isEmpty) return;
      final text = buf.toString();
      buf.clear();
      final fam = kind == 2 ? (digitFamily ?? latinFamily) : (kind == 1 ? latinFamily : null);
      out.add(fam == null ? TextSpan(text: text) : TextSpan(text: text, style: TextStyle(fontFamily: fam)));
    }

    for (final r in data.runes) {
      final k = _kind(r);
      if (k != kind) {
        flush();
        kind = k;
      }
      buf.writeCharCode(r);
    }
    flush();
    return out;
  }
}
