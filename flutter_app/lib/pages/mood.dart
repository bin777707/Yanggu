import 'package:flutter/material.dart';

import '../insights.dart';
import '../models.dart';
import '../store.dart';
import '../theme.dart';
import '../widgets.dart';
import 'editor.dart';

/// 情绪温度计：按本周 / 本月 / 本年查看情绪分布与波动，给出温和建议，并可只看让自己开心的事。
class MoodPage extends StatefulWidget {
  const MoodPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<MoodPage> createState() => _MoodPageState();
}

class _MoodPageState extends State<MoodPage> {
  int rangeIndex = 1; // 默认本月
  String filter = 'positive'; // positive / all / note（笔记）/ 具体情绪 id

  RangeKind get range => RangeKind.values[rangeIndex];

  List<Diary> _filtered(MoodReport report, List<Diary> all, DateTime now) {
    if (filter == 'note') {
      return all.where((d) => d.isNote && inRange(d, range, now)).toList().reversed.toList();
    }
    final list = report.entries.where((d) {
      if (filter == 'all') return true;
      if (filter == 'positive') return positiveMoods.contains(d.mood);
      return d.mood == filter;
    }).toList();
    return list.reversed.toList(); // 最近的在前
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final all = widget.store.data.diaries;
    final report = buildReport(all, range, now);
    final habits = buildHabits(all, range, now);
    final shown = _filtered(report, all, now);
    final curve = dailyCurve(all, now, 30);

    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '情绪温度计', back: true, onBack: () => Navigator.pop(context)),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
                children: [
                  segmented([for (final r in RangeKind.values) r.label], rangeIndex, (i) => setState(() => rangeIndex = i)),
                  const SizedBox(height: 14),
                  _summary(report),
                  const SizedBox(height: 14),
                  _adviceCard(report),
                  const SizedBox(height: 14),
                  _curveCard(curve),
                  const SizedBox(height: 14),
                  _distribution(report),
                  const SizedBox(height: 14),
                  _recharge(report, shown),
                  const SizedBox(height: 14),
                  _habitsCard(habits),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _card(String title, Widget child) => cardBox(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ScriptText(title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.ink)),
            const SizedBox(height: 12),
            child,
          ],
        ),
      );

  Widget _summary(MoodReport r) {
    final vol = r.volatility < 0.6 ? '平稳' : (r.volatility < 1.2 ? '适中' : '起伏较大');
    return cardBox(
      padding: const EdgeInsets.all(18),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(range.label, style: TextStyle(fontSize: 12.5, color: pal.muted)),
                const SizedBox(height: 4),
                ScriptText(r.levelLabel, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: pal.deep)),
                const SizedBox(height: 8),
                Text('${r.entries.length} 篇记录 · 情绪$vol', style: TextStyle(fontSize: 12.5, color: pal.muted)),
              ],
            ),
          ),
          _thermo(r),
        ],
      ),
    );
  }

  /// 简易温度计：高度随平均情绪变化
  Widget _thermo(MoodReport r) {
    final level = r.isEmpty ? 0.5 : ((r.average + 2) / 4).clamp(0.08, 1.0);
    final color = r.average >= 0.2 ? const Color(0xFFF1A80B) : (r.average >= -0.4 ? pal.primary : const Color(0xFF9C7BD0));
    return SizedBox(
      width: 42,
      height: 96,
      child: Stack(
        alignment: Alignment.bottomCenter,
        children: [
          Container(width: 22, decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(11))),
          AnimatedContainer(
            duration: kMid,
            curve: Curves.easeOutCubic,
            width: 22,
            height: 84 * level,
            decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(11)),
          ),
          Positioned(bottom: 0, child: Container(width: 34, height: 34, decoration: BoxDecoration(color: color, shape: BoxShape.circle))),
        ],
      ),
    );
  }

  Widget _adviceCard(MoodReport r) {
    return _card(
      '温和建议',
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final a in r.advice) ...[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(padding: const EdgeInsets.only(top: 2), child: Icon(Icons.favorite_border_rounded, size: 16, color: pal.deep)),
                const SizedBox(width: 8),
                Expanded(child: ScriptText(a, style: bodyStyle(size: 14, height: 1.6))),
              ],
            ),
            const SizedBox(height: 10),
          ],
          Text('以上建议仅基于你自己的记录，不构成医学诊断。', style: TextStyle(fontSize: 11.5, color: pal.muted)),
        ],
      ),
    );
  }

  Widget _curveCard(List<double?> values) {
    final hasAny = values.any((v) => v != null);
    return _card(
      '最近 30 天情绪波动',
      hasAny
          ? SizedBox(
              height: 120,
              width: double.infinity,
              child: CustomPaint(painter: _CurvePainter(values, pal.primary, pal.soft, pal.muted)),
            )
          : Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Text('最近 30 天还没有记录，写下一篇，曲线就会出现。', style: TextStyle(fontSize: 13, color: pal.muted)),
            ),
    );
  }

  Widget _distribution(MoodReport r) {
    final total = r.entries.isEmpty ? 1 : r.entries.length;
    return _card(
      '${range.label}心情分布',
      Column(
        children: [
          for (final m in moods) ...[
            Row(
              children: [
                SizedBox(
                  width: 74,
                  child: Row(children: [Emo(m.icon, size: 18), const SizedBox(width: 5), Expanded(child: ScriptText(m.label, style: TextStyle(fontSize: 13, color: pal.ink)))]),
                ),
                Expanded(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(999),
                    child: TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: (r.counts[m.id] ?? 0) / total),
                      duration: kMid,
                      curve: Curves.easeOutCubic,
                      builder: (_, v, __) => LinearProgressIndicator(value: v, minHeight: 11, backgroundColor: pal.soft, color: m.color),
                    ),
                  ),
                ),
                SizedBox(width: 36, child: Text('${r.counts[m.id] ?? 0}', textAlign: TextAlign.right, style: TextStyle(fontSize: 13, color: pal.muted))),
              ],
            ),
            const SizedBox(height: 9),
          ],
        ],
      ),
    );
  }

  Widget _recharge(MoodReport r, List<Diary> shown) {
    final chips = <Widget>[
      choiceChip('积极情绪', filter == 'positive', () => setState(() => filter = 'positive'), iconData: Icons.wb_sunny_outlined),
      choiceChip('全部', filter == 'all', () => setState(() => filter = 'all'), iconData: Icons.all_inclusive),
      choiceChip('笔记', filter == 'note', () => setState(() => filter = 'note'), iconData: Icons.edit_note_outlined),
      for (final m in moods)
        choiceChip(m.label, filter == m.id, () => setState(() => filter = m.id), icon: m.icon),
    ];
    final emptyText = filter == 'note'
        ? '${range.label}还没有笔记。'
        : filter == 'positive'
            ? '${range.label}还没有积极情绪的记录。从今天写下一件小确幸开始吧。'
            : '${range.label}这一类情绪还没有记录。';
    return _card(
      '回血小屋 · 只看${filter == 'positive' ? '积极情绪' : (filter == 'all' ? '全部' : (filter == 'note' ? '笔记' : moodOf(filter).label))}',
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          gridChips(chips, 3),
          const SizedBox(height: 14),
          if (shown.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text(emptyText, style: TextStyle(fontSize: 13, color: pal.muted, height: 1.5)),
            )
          else
            for (final d in shown.take(20)) ...[
              PressScale(
                onTap: () => openDetail(context, widget.store, widget.changed, d.id),
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: pal.bg, borderRadius: BorderRadius.circular(14)),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      moodBadge(d.isNote ? '' : d.mood),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(cnDate(d.date), style: TextStyle(fontSize: 12, color: pal.muted)),
                            const SizedBox(height: 3),
                            Preview(text: d.content.isEmpty ? '（没有正文）' : d.content, lines: 2, size: 14),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 8),
            ],
          if (shown.length > 20)
            Text('还有 ${shown.length - 20} 篇，可以到日记页搜索查看。', style: TextStyle(fontSize: 12, color: pal.muted)),
        ],
      ),
    );
  }

  Widget _habitsCard(Habits h) {
    final maxBucket = h.timeBuckets.values.fold<int>(1, (a, b) => b > a ? b : a);
    return _card(
      '写作规律',
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('什么时候写', style: TextStyle(fontSize: 13, color: pal.muted)),
          const SizedBox(height: 8),
          for (final e in h.timeBuckets.entries)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(
                children: [
                  SizedBox(width: 44, child: Text(e.key, style: TextStyle(fontSize: 12.5, color: pal.ink))),
                  Expanded(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(value: e.value / maxBucket, minHeight: 8, backgroundColor: pal.soft, color: pal.primary),
                    ),
                  ),
                  SizedBox(width: 30, child: Text('${e.value}', textAlign: TextAlign.right, style: TextStyle(fontSize: 12, color: pal.muted))),
                ],
              ),
            ),
          const SizedBox(height: 12),
          Text('星期与心情（越高越开心）', style: TextStyle(fontSize: 13, color: pal.muted)),
          const SizedBox(height: 8),
          SizedBox(
            height: 70,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                for (var i = 0; i < 7; i++)
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        Container(
                          height: h.weekdayAvg[i] == null ? 6 : 8 + ((h.weekdayAvg[i]! + 2) / 4 * 44),
                          margin: const EdgeInsets.symmetric(horizontal: 5),
                          decoration: BoxDecoration(
                            color: h.weekdayAvg[i] == null ? pal.soft : pal.primary,
                            borderRadius: BorderRadius.circular(6),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(weekNames[i].substring(1), style: TextStyle(fontSize: 11, color: pal.muted)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (h.weatherAvg.isNotEmpty) ...[
            Text('天气与心情', style: TextStyle(fontSize: 13, color: pal.muted)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final e in h.weatherAvg.entries)
                  softPill('${weatherOf(e.key).label} · ${e.value >= 0.2 ? '心情偏好' : (e.value >= -0.4 ? '平稳' : '偏低')}', size: 12),
              ],
            ),
            const SizedBox(height: 12),
          ],
          if (h.topCategories.isNotEmpty) ...[
            Text('常写的分类', style: TextStyle(fontSize: 13, color: pal.muted)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [for (final c in h.topCategories) softPill('${c.key} ${c.value}', size: 12)],
            ),
            const SizedBox(height: 12),
          ],
          Text('平均每篇约 ${h.avgChars} 字 · 最长连写 ${h.longestStreak} 天', style: TextStyle(fontSize: 13, color: pal.ink)),
        ],
      ),
    );
  }
}

/// 情绪波动折线：0 为中线，上方为开心，下方为低落
class _CurvePainter extends CustomPainter {
  _CurvePainter(this.values, this.line, this.grid, this.label);

  final List<double?> values;
  final Color line;
  final Color grid;
  final Color label;

  @override
  void paint(Canvas canvas, Size size) {
    final mid = size.height / 2;
    final gridPaint = Paint()
      ..color = grid
      ..strokeWidth = 1;
    canvas.drawLine(Offset(0, mid), Offset(size.width, mid), gridPaint);
    final step = values.length > 1 ? size.width / (values.length - 1) : 0.0;
    double yOf(double v) => mid - (v / 2) * (size.height / 2 - 8);

    final path = Path();
    var started = false;
    final pts = <Offset>[];
    for (var i = 0; i < values.length; i++) {
      final v = values[i];
      if (v == null) {
        started = false;
        continue;
      }
      final p = Offset(i * step, yOf(v));
      pts.add(p);
      if (!started) {
        path.moveTo(p.dx, p.dy);
        started = true;
      } else {
        path.lineTo(p.dx, p.dy);
      }
    }
    canvas.drawPath(
      path,
      Paint()
        ..color = line
        ..strokeWidth = 2.4
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
    for (final p in pts) {
      canvas.drawCircle(p, 3.6, Paint()..color = line);
    }
  }

  @override
  bool shouldRepaint(covariant _CurvePainter old) => old.values != values || old.line != line;
}
