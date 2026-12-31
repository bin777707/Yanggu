import 'dart:convert';

import 'package:flutter/services.dart';

/// 每日一言：语录来自 assets/quotes/quotes.json，可按同样格式扩充
class Quote {
  const Quote({required this.text, required this.author, this.source = ''});

  final String text;
  final String author;
  final String source;

  factory Quote.fromJson(Map<String, dynamic> j) => Quote(
        text: '${j['text'] ?? ''}',
        author: '${j['author'] ?? ''}',
        source: '${j['source'] ?? ''}',
      );
}

List<Quote> quotes = const [];

Future<void> loadQuotes() async {
  try {
    final raw = await rootBundle.loadString('assets/quotes/quotes.json');
    final list = (jsonDecode(raw) as List).map((e) => Quote.fromJson(Map<String, dynamic>.from(e as Map))).where((q) => q.text.isNotEmpty).toList();
    if (list.isNotEmpty) quotes = list;
  } catch (_) {
    // 语录文件读取失败时保持空列表，界面会隐藏每日一言
  }
}

/// 同一天固定同一句；按日期序号取模轮换
Quote? quoteOfDay(DateTime day) {
  if (quotes.isEmpty) return null;
  final n = DateTime.utc(day.year, day.month, day.day).millisecondsSinceEpoch ~/ Duration.millisecondsPerDay;
  return quotes[n % quotes.length];
}

/// 换一句：在全部语录中随机取一句（不与 exclude 相同）
Quote? randomQuote({Quote? exclude}) {
  if (quotes.isEmpty) return null;
  final pool = quotes.where((q) => q != exclude).toList();
  final list = pool.isEmpty ? quotes : pool;
  return list[DateTime.now().microsecondsSinceEpoch % list.length];
}
