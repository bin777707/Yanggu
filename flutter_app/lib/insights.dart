import 'dart:math' as math;

import 'models.dart';
import 'theme.dart';

/// 情绪分析（纯计算，不联网、不上传）。建议语气温和，不做医学诊断。

enum RangeKind { week, month, year, all }

extension RangeKindX on RangeKind {
  String get label => switch (this) {
        RangeKind.week => '本周',
        RangeKind.month => '本月',
        RangeKind.year => '本年',
        RangeKind.all => '全部',
      };
}

/// 正向情绪：用于「只看让我开心的事」
const Set<String> positiveMoods = {'ecstasy', 'excited', 'happy', 'grateful', 'hopeful', 'motivated'};

DateTime _dayOnly(DateTime d) => DateTime(d.year, d.month, d.day);

/// 判断日记是否落在所选范围内（周一为一周的开始）
bool inRange(Diary d, RangeKind range, DateTime now) {
  if (range == RangeKind.all) return true;
  final day = parseDay(d.date);
  final today = _dayOnly(now);
  switch (range) {
    case RangeKind.week:
      final monday = today.subtract(Duration(days: today.weekday - 1));
      return !day.isBefore(monday) && !day.isAfter(today);
    case RangeKind.month:
      return day.year == now.year && day.month == now.month;
    case RangeKind.year:
      return day.year == now.year;
    case RangeKind.all:
      return true;
  }
}

double scoreOf(String mood) => moodOf(mood).score;

class MoodReport {
  MoodReport({
    required this.entries,
    required this.average,
    required this.volatility,
    required this.trend,
    required this.advice,
    required this.counts,
  });

  final List<Diary> entries;
  final double average; // 平均情绪值，约在 -2 到 2 之间
  final double volatility; // 按天平均值的标准差，越大越起伏
  final double trend; // 后半段均值减前半段均值，正数为回升
  final List<String> advice;
  final Map<String, int> counts;

  bool get isEmpty => entries.isEmpty;

  String get levelLabel {
    if (entries.isEmpty) return '暂无记录';
    if (average >= 0.8) return '温暖明亮';
    if (average >= 0.2) return '平稳舒适';
    if (average >= -0.4) return '有些起伏';
    return '需要照顾';
  }
}

MoodReport buildReport(List<Diary> all, RangeKind range, DateTime now) {
  final entries = all.where((d) => d.countsForMood && inRange(d, range, now)).toList()
    ..sort((a, b) {
      final c = a.date.compareTo(b.date);
      return c != 0 ? c : a.time.compareTo(b.time);
    });
  final counts = <String, int>{};
  for (final d in entries) {
    counts[d.mood] = (counts[d.mood] ?? 0) + 1;
  }
  if (entries.isEmpty) {
    return MoodReport(
      entries: entries,
      average: 0,
      volatility: 0,
      trend: 0,
      counts: counts,
      advice: ['这段时间还没有记录。写下一句话，就是对自己的一次照顾。'],
    );
  }

  final avg = entries.fold<double>(0, (s, d) => s + scoreOf(d.mood)) / entries.length;

  // 按天求平均，计算波动
  final byDay = <String, List<double>>{};
  for (final d in entries) {
    byDay.putIfAbsent(d.date, () => []).add(scoreOf(d.mood));
  }
  final dayAvgs = byDay.values.map((v) => v.reduce((a, b) => a + b) / v.length).toList();
  final mean = dayAvgs.reduce((a, b) => a + b) / dayAvgs.length;
  final variance = dayAvgs.fold<double>(0, (s, x) => s + (x - mean) * (x - mean)) / dayAvgs.length;
  final volatility = math.sqrt(variance);

  // 前后两半的对比
  var trend = 0.0;
  if (entries.length >= 4) {
    final half = entries.length ~/ 2;
    double mean2(List<Diary> l) => l.fold<double>(0, (s, d) => s + scoreOf(d.mood)) / l.length;
    trend = mean2(entries.sublist(half)) - mean2(entries.sublist(0, half));
  }

  final negative = entries.where((d) => scoreOf(d.mood) <= -1).length;
  final negShare = negative / entries.length;

  final advice = <String>[];
  if (avg >= 0.8) {
    advice.add('整体状态很好。把让你开心的事记下来，它们会成为低落时的回血包。');
  } else if (avg >= -0.4) {
    advice.add('整体平稳。留意一下哪些小事带来了开心，下次多安排一件。');
  } else {
    advice.add('这段时间偏低落，这很正常。可以先从一件小事开始：散步十分钟、喝杯热饮，或和一个信任的人聊聊。');
  }
  if (entries.length >= 3 && volatility > 1.2) {
    advice.add('情绪起伏比较明显。试着固定作息，睡前用三行写下今天的复盘，波动会慢慢变平。');
  }
  if (entries.length >= 4 && trend < -0.6) {
    advice.add('和前一阶段相比，最近情绪有下滑的迹象。不必急着解决，先允许自己慢一点。');
  } else if (entries.length >= 4 && trend > 0.6) {
    advice.add('最近状态在回升，给这段变好的自己一点肯定。');
  }
  final rainy = entries.where((d) => d.weather == 'rainy').toList();
  if (rainy.length >= 3) {
    final rainyAvg = rainy.fold<double>(0, (s, d) => s + scoreOf(d.mood)) / rainy.length;
    if (rainyAvg < avg - 0.5) {
      advice.add('雨天的日子情绪普遍低一些。可以给阴雨天准备一件暖心的小事，比如一杯热茶或一部喜欢的电影。');
    }
  }
  if (entries.length >= 5 && negShare >= 0.6) {
    advice.add('负面情绪占比较高。如果这种状态持续两周以上，建议联系身边信任的人，或咨询专业的心理咨询师。这不是诊断，只是一份关心。');
  }

  return MoodReport(
    entries: entries,
    average: avg,
    volatility: volatility,
    trend: trend,
    advice: advice,
    counts: counts,
  );
}

/// 规律统计：写作时段、星期与情绪、天气与情绪、常用分类、平均字数、最长连写
class Habits {
  Habits({
    required this.timeBuckets,
    required this.weekdayAvg,
    required this.weatherAvg,
    required this.topCategories,
    required this.avgChars,
    required this.longestStreak,
  });

  final Map<String, int> timeBuckets; // 早晨 / 中午 / 下午 / 傍晚 / 深夜
  final List<double?> weekdayAvg; // 周一到周日，无数据为 null
  final Map<String, double> weatherAvg; // 天气 id -> 平均情绪
  final List<MapEntry<String, int>> topCategories;
  final int avgChars;
  final int longestStreak;
}

String timeBucketOf(String time) {
  final h = int.tryParse(time.split(':').first) ?? 12;
  if (h >= 5 && h < 10) return '早晨';
  if (h >= 10 && h < 14) return '中午';
  if (h >= 14 && h < 18) return '下午';
  if (h >= 18 && h < 23) return '傍晚';
  return '深夜';
}

Habits buildHabits(List<Diary> all, RangeKind range, DateTime now) {
  final list = all.where((d) => d.countsForMood && inRange(d, range, now)).toList();
  final buckets = <String, int>{'早晨': 0, '中午': 0, '下午': 0, '傍晚': 0, '深夜': 0};
  final wkSum = List<double>.filled(7, 0);
  final wkN = List<int>.filled(7, 0);
  final wxSum = <String, double>{};
  final wxN = <String, int>{};
  final cats = <String, int>{};
  var chars = 0;
  for (final d in list) {
    if (d.time.isNotEmpty) buckets[timeBucketOf(d.time)] = buckets[timeBucketOf(d.time)]! + 1;
    final wd = parseDay(d.date).weekday - 1;
    wkSum[wd] += scoreOf(d.mood);
    wkN[wd]++;
    if (d.weather.isNotEmpty) {
      wxSum[d.weather] = (wxSum[d.weather] ?? 0) + scoreOf(d.mood);
      wxN[d.weather] = (wxN[d.weather] ?? 0) + 1;
    }
    if (d.category.isNotEmpty) cats[d.category] = (cats[d.category] ?? 0) + 1;
    chars += d.charCount;
  }
  final weekday = [for (var i = 0; i < 7; i++) wkN[i] == 0 ? null : wkSum[i] / wkN[i]];
  final weather = {for (final k in wxN.keys) k: wxSum[k]! / wxN[k]!};
  final top = cats.entries.toList()..sort((a, b) => b.value.compareTo(a.value));

  // 最长连写（按整个数据集计算，与范围无关）
  final days = all.map((d) => d.date).toSet().map(parseDay).toList()..sort();
  var longest = 0;
  var run = 0;
  DateTime? prev;
  for (final d in days) {
    run = (prev != null && d.difference(prev).inDays == 1) ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }

  return Habits(
    timeBuckets: buckets,
    weekdayAvg: weekday,
    weatherAvg: weather,
    topCategories: top.take(3).toList(),
    avgChars: list.isEmpty ? 0 : chars ~/ list.length,
    longestStreak: longest,
  );
}

/// 最近 days 天每天的平均情绪（没有记录的天为 null），用于折线图
List<double?> dailyCurve(List<Diary> all, DateTime now, int days) {
  final byDay = <String, List<double>>{};
  for (final d in all.where((d) => d.countsForMood)) {
    byDay.putIfAbsent(d.date, () => []).add(scoreOf(d.mood));
  }
  final today = _dayOnly(now);
  return [
    for (var i = days - 1; i >= 0; i--)
      () {
        final key = dayKey(today.subtract(Duration(days: i)));
        final v = byDay[key];
        return v == null ? null : v.reduce((a, b) => a + b) / v.length;
      }(),
  ];
}
