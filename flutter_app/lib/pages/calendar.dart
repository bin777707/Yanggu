import 'package:flutter/material.dart';

import '../models.dart';
import '../store.dart';
import '../theme.dart';
import '../widgets.dart';
import 'editor.dart';

/// 日历：月视图（心情圆点 + 选中日环形高亮）+ 当天日记列表
class CalendarPage extends StatefulWidget {
  const CalendarPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<CalendarPage> createState() => _CalendarPageState();
}

class _CalendarPageState extends State<CalendarPage> {
  late int year;
  late int month;
  late String selected;
  int _dir = 0; // 翻页方向：1 向后（下个月），-1 向前

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    year = now.year;
    month = now.month;
    selected = dayKey(now);
  }

  void _shift(int delta) {
    setState(() {
      _dir = delta;
      month += delta;
      if (month < 1) {
        month = 12;
        year--;
      } else if (month > 12) {
        month = 1;
        year++;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final byDay = <String, List<Diary>>{};
    for (final d in widget.store.data.diaries) {
      byDay.putIfAbsent(d.date, () => []).add(d);
    }
    final first = DateTime(year, month, 1);
    final offset = first.weekday % 7; // 周日为第一列
    final daysInMonth = DateTime(year, month + 1, 0).day;
    final cells = <Widget>[];
    for (var i = 0; i < offset; i++) {
      cells.add(const SizedBox());
    }
    for (var day = 1; day <= daysInMonth; day++) {
      final key = '$year-${two(month)}-${two(day)}';
      cells.add(_dayCell(day, key, byDay[key] ?? const []));
    }
    while (cells.length % 7 != 0) {
      cells.add(const SizedBox());
    }
    final rows = <Widget>[];
    for (var i = 0; i < cells.length; i += 7) {
      rows.add(Row(children: [for (var j = 0; j < 7; j++) Expanded(child: SizedBox(height: 58, child: cells[i + j]))]));
    }

    final dayList = byDay[selected] ?? const <Diary>[];
    return Container(
      color: pal.bg,
      child: Column(
        children: [
          topBar(title: '日历'),
          Expanded(
            child: ListView(
              padding: barSpace(context),
              children: [
                GestureDetector(
                  behavior: HitTestBehavior.translucent,
                  onHorizontalDragEnd: (d) {
                    final v = d.primaryVelocity ?? 0;
                    if (v < -250) _shift(1);
                    if (v > 250) _shift(-1);
                  },
                  child: cardBox(
                  child: Column(
                    children: [
                      Row(
                        children: [
                          iconTap(Icons.chevron_left_rounded, () => _shift(-1), size: 26),
                          Expanded(child: Center(child: _monthTitle())),
                          iconTap(Icons.chevron_right_rounded, () => _shift(1), size: 26),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          for (final w in ['日', '一', '二', '三', '四', '五', '六'])
                            Expanded(child: Center(child: ScriptText(w, style: TextStyle(fontSize: 12, color: pal.muted)))),
                        ],
                      ),
                      const SizedBox(height: 4),
                      _slideSwitch(Column(children: rows), '$year-$month'),
                    ],
                  ),
                  ),
                ),
                const SizedBox(height: 14),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Row(
                    children: [
                      Expanded(child: ScriptText(cnDate(selected), style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.ink))),
                      filledButton('写这一天', () => openEditor(context, widget.store, widget.changed)),
                    ],
                  ),
                ),
                const SizedBox(height: 10),
                fadeSlideSwitcher(key: selected, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                if (dayList.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 24),
                    child: Center(child: ScriptText('这一天还没有日记', style: TextStyle(color: pal.muted))),
                  )
                else
                  for (final d in dayList) ...[
                    cardBox(
                      onTap: () => openDetail(context, widget.store, widget.changed, d.id),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          moodBadge(d.mood),
                          const SizedBox(width: 12),
                          Expanded(child: Preview(text: d.content, lines: 2, size: 14)),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                ])),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _monthTitle() => _slideSwitch(
        ScriptText('$year年$month月', key: ValueKey('t-$year-$month'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: pal.ink)),
        '$year-$month',
      );

  /// 方向感知的滑动切换：翻到下个月时新内容从右侧进入，翻到上个月时从左侧进入
  Widget _slideSwitch(Widget child, String key) => AnimatedSwitcher(
        duration: kMid,
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeInCubic,
        layoutBuilder: (current, previous) => Stack(
          alignment: Alignment.topCenter,
          children: [...previous, if (current != null) current],
        ),
        transitionBuilder: (c, a) {
          final incoming = c.key == ValueKey(key);
          final from = (incoming ? _dir : -_dir) * 0.14;
          return FadeTransition(
            opacity: a,
            child: SlideTransition(position: Tween<Offset>(begin: Offset(from, 0), end: Offset.zero).animate(a), child: c),
          );
        },
        child: KeyedSubtree(key: ValueKey(key), child: child),
      );

  Widget _dayCell(int day, String key, List<Diary> entries) {
    final isSelected = key == selected;
    final today = key == dayKey(DateTime.now());
    Color? dot;
    if (entries.isNotEmpty) dot = moodOf(entries.first.mood).color;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => setState(() => selected = key),
      child: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            // 选中时圆圈弹出（缩放 + 颜色过渡），取消选中时平滑收回
            AnimatedScale(
              scale: isSelected ? 1 : 0.94,
              duration: kMid,
              curve: Curves.easeOutBack,
              child: AnimatedContainer(
                duration: kMid,
                curve: Curves.easeOutCubic,
                width: 32,
                height: 32,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: isSelected ? pal.primary : Colors.transparent,
                  border: today && !isSelected ? Border.all(color: pal.primary, width: 1.2) : null,
                ),
                child: AnimatedDefaultTextStyle(
                  duration: kMid,
                  style: TextStyle(fontSize: 14, fontWeight: isSelected || today ? FontWeight.w800 : FontWeight.w400, color: isSelected ? Colors.white : pal.ink),
                  child: ScriptText('$day'),
                ),
              ),
            ),
            const SizedBox(height: 3),
            SizedBox(
              height: 6,
              child: AnimatedSwitcher(
                duration: kFast,
                transitionBuilder: (c, a) => ScaleTransition(scale: a, child: FadeTransition(opacity: a, child: c)),
                child: dot != null
                    ? Container(key: const ValueKey('dot'), width: 6, height: 6, decoration: BoxDecoration(color: dot, shape: BoxShape.circle))
                    : const SizedBox(key: ValueKey('none'), width: 6, height: 6),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
