import 'dart:convert';
import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

class SlideItem {
  String id;
  String title;
  String body;
  String notes;
  int accentHex;

  SlideItem({
    required this.id,
    required this.title,
    this.body = '',
    this.notes = '',
    this.accentHex = 0xFFE34C3E,
  });

  Color get accentColor => Color(accentHex);

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'body': body,
        'notes': notes,
        'accentHex': accentHex,
      };

  factory SlideItem.fromJson(Map<String, dynamic> json) => SlideItem(
        id: json['id'] as String? ?? UniqueKey().toString(),
        title: json['title'] as String? ?? '无标题幻灯片',
        body: json['body'] as String? ?? '',
        notes: json['notes'] as String? ?? '',
        accentHex: (json['accentHex'] as num?)?.toInt() ?? AppColors.brandPrimary.value,
      );
}

class SlideDeck {
  List<SlideItem> slides;

  SlideDeck(this.slides);

  static const List<int> palette = [
    0xFFE34C3E, // 10.3.3 Brand Vermilion
    0xFF4285F4, // Writer Blue
    0xFF0F9D58, // Sheet Green
    0xFFF47B20, // Slides Orange
    0xFF0097A7, // Scan Teal
    0xFF37474F, // Slate Dark
  ];

  factory SlideDeck.fromRaw(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) {
      return SlideDeck([
        SlideItem(
          id: 's1',
          title: '演示文稿标题',
          body: '• 要点一\n• 要点二\n• 要点三',
        ),
      ]);
    }
    try {
      final decoded = jsonDecode(trimmed);
      if (decoded is Map && decoded['slides'] is List) {
        final list = (decoded['slides'] as List)
            .whereType<Map>()
            .map((m) => SlideItem.fromJson(Map<String, dynamic>.from(m)))
            .toList();
        if (list.isNotEmpty) return SlideDeck(list);
      }
    } catch (_) {
      // Fallback: treat plain text separated by --- as slides
      final blocks = trimmed.split(RegExp(r'\n---+\n'));
      return SlideDeck(
        blocks.asMap().entries.map((e) {
          final lines = e.value.trim().split('\n');
          return SlideItem(
            id: 's${e.key + 1}',
            title: lines.isNotEmpty ? lines.first : '幻灯片 ${e.key + 1}',
            body: lines.length > 1 ? lines.sublist(1).join('\n') : '',
            accentHex: palette[e.key % palette.length],
          );
        }).toList(),
      );
    }
    return SlideDeck([SlideItem(id: 's1', title: '无标题演示文稿', body: trimmed)]);
  }

  String toJsonString() => const JsonEncoder.withIndent('  ').convert({
        'slides': slides.map((s) => s.toJson()).toList(),
      });
}
