import 'package:flutter/material.dart';

import '../models.dart';
import '../store.dart';
import '../theme.dart';
import '../widgets.dart';
import 'editor.dart';

class TimelinePage extends StatefulWidget {
  const TimelinePage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<TimelinePage> createState() => _TimelinePageState();
}

class _TimelinePageState extends State<TimelinePage> {
  int mode = 0; // 0 时光足迹（时间线）  1 日记卡片（两列）
  int _dir = 1; // 翻页方向，与日历一致
  String? moodFilter;

  List<Diary> _sorted() {
    final list = widget.store.data.diaries.where((d) => moodFilter == null || d.mood == moodFilter).toList();
    list.sort((a, b) {
      final byDate = b.date.compareTo(a.date);
      return byDate != 0 ? byDate : b.time.compareTo(a.time);
    });
    return list;
  }

  void _palette() {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: pal.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ScriptText('选择配色', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: pal.ink)),
              const SizedBox(height: 12),
              for (final p in palettes.values)
                PressScale(
                  onTap: () {
                    widget.store.data.settings.theme = p.id;
                    Navigator.pop(ctx);
                    widget.changed();
                  },
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Row(
                      children: [
                        Container(width: 22, height: 22, decoration: BoxDecoration(color: p.primary, shape: BoxShape.circle)),
                        const SizedBox(width: 8),
                        Container(width: 22, height: 22, decoration: BoxDecoration(color: p.bg, shape: BoxShape.circle, border: Border.all(color: p.soft))),
                        const SizedBox(width: 12),
                        Expanded(child: ScriptText(p.name, style: TextStyle(fontSize: 15, color: pal.ink))),
                        if (widget.store.data.settings.theme == p.id) Icon(Icons.check_rounded, color: pal.deep),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  List<Widget> _content(List<Diary> list) {
    final out = <Widget>[];
    if (moodFilter != null) {
      final m = moodOf(moodFilter!);
      out.add(Row(
        children: [
          PressScale(
            onTap: () => setState(() => moodFilter = null),
            child: softPill('${m.label}  ×', bg: m.color.withOpacity(0.15), fg: m.color, size: 12.5),
          ),
        ],
      ));
      out.add(const SizedBox(height: 12));
    }
    if (list.isEmpty) {
      out.add(emptyState('seedling', '还没有日记', '写下第一篇，慢慢收藏生活里的小温柔', action: '开始记录', onAction: () => openEditor(context, widget.store, widget.changed)));
    } else if (mode == 0) {
      final groups = <String, List<Diary>>{};
      for (final d in list) {
        groups.putIfAbsent(d.date, () => []).add(d);
      }
      for (final e in groups.entries) {
        out.add(_timelineGroup(e.key, e.value));
        out.add(const SizedBox(height: 14));
      }
    } else {
      final left = <Widget>[];
      final right = <Widget>[];
      for (var i = 0; i < list.length; i++) {
        (i.isEven ? left : right).add(_cardTile(list[i]));
        (i.isEven ? left : right).add(const SizedBox(height: 12));
      }
      out.add(Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(child: Column(children: left)),
          const SizedBox(width: 12),
          Expanded(child: Column(children: right)),
        ],
      ));
    }
    return out;
  }

  @override
  Widget build(BuildContext context) {
    final list = _sorted();
    return Container(
      color: pal.bg,
      child: Column(
        children: [
          topBar(
            title: '书忆',
            brand: true,
            actions: [
              iconTap(Icons.search, () => Navigator.push(context, slideRoute(SearchPage(store: widget.store, changed: widget.changed)))),
              iconTap(Icons.palette_outlined, _palette),
            ],
          ),
          Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.translucent,
              // 左右滑动切换：左滑进入日记卡片，右滑回到时光足迹（与日历翻页方向一致）
              onHorizontalDragEnd: (d) {
                final v = d.primaryVelocity ?? 0;
                if (v.abs() < 300) return;
                final next = v < 0 ? 1 : 0;
                if (next == mode) return;
                setState(() {
                  _dir = next > mode ? 1 : -1;
                  mode = next;
                });
              },
              child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 28),
              children: [
                const SizedBox(height: 4),
                segmented(const ['时光足迹', '日记卡片'], mode, (i) => setState(() {
                      _dir = i >= mode ? 1 : -1;
                      mode = i;
                    })),
                const SizedBox(height: 14),
                slideSwitcher(
                  key: '$mode-${moodFilter ?? ''}-${list.length}',
                  dir: _dir,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: _content(list),
                  ),
                ),
              ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _timelineGroup(String day, List<Diary> items) {
    final d = parseDay(day);
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 60,
            child: Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ScriptText('${d.day}', style: TextStyle(fontSize: 30, fontWeight: FontWeight.w800, color: pal.deep, height: 1.1)),
                  ScriptText('${d.month}月', style: TextStyle(fontSize: 12.5, color: pal.deep)),
                  if (items.isNotEmpty && items.first.time.isNotEmpty)
                    ScriptText(items.first.time, style: TextStyle(fontSize: 10.5, color: pal.muted)),
                ],
              ),
            ),
          ),
          SizedBox(width: 24, child: CustomPaint(painter: _RailPainter(pal.soft, pal.primary))),
          Expanded(
            child: Column(
              children: [
                for (final x in items) ...[_diaryCard(x), const SizedBox(height: 10)],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _diaryCard(Diary d) {
    return cardBox(
      onTap: () => openDetail(context, widget.store, widget.changed, d.id),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              moodBadge(d.mood),
              const SizedBox(width: 8),
              weatherTag(d.weather),
              const Spacer(),
              if (d.favorite) const Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.star_rounded, size: 18, color: Color(0xFFF1A80B))),
              if (d.category != '日常') softPill(d.category, size: 11),
            ],
          ),
          const SizedBox(height: 10),
          Preview(text: d.content, lines: 3),
          if (d.images.isNotEmpty) ...[
            const SizedBox(height: 10),
            diaryImage(d.images.first, height: 120, radius: 14),
          ],
          if (d.tags.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(spacing: 6, runSpacing: 6, children: [for (final t in d.tags.take(4)) softPill('#$t')]),
          ],
          Row(
            children: [
              const Spacer(),
              iconTap(Icons.more_horiz, () => _menu(d), color: pal.muted, size: 22),
            ],
          ),
        ],
      ),
    );
  }

  Widget _cardTile(Diary d) {
    return cardBox(
      onTap: () => openDetail(context, widget.store, widget.changed, d.id),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: ScriptText('${parseDay(d.date).month}月${parseDay(d.date).day}日', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: pal.deep))),
              moodBadge(d.mood),
            ],
          ),
          const SizedBox(height: 10),
          Preview(text: d.content, lines: 4),
          if (d.images.isNotEmpty) ...[
            const SizedBox(height: 10),
            diaryImage(d.images.first, height: 110, radius: 14),
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              weatherTag(d.weather),
              const Spacer(),
              if (d.favorite) const Icon(Icons.star_rounded, size: 16, color: Color(0xFFF1A80B)),
            ],
          ),
        ],
      ),
    );
  }

  void _menu(Diary d) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: pal.card,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _sheetItem(Icons.edit_outlined, '编辑日记', () {
              Navigator.pop(ctx);
              openEditor(context, widget.store, widget.changed, diary: d);
            }),
            _sheetItem(d.favorite ? Icons.star_rounded : Icons.star_outline_rounded, d.favorite ? '取消收藏' : '收藏日记', () {
              Navigator.pop(ctx);
              d.favorite = !d.favorite;
              d.updatedAt = DateTime.now().millisecondsSinceEpoch;
              widget.changed();
            }),
            _sheetItem(Icons.delete_outline, '删除日记', () async {
              Navigator.pop(ctx);
              final ok = await confirmDialog(context, '删除日记', '删除后无法恢复，确定吗？');
              if (!ok) return;
              widget.store.data.diaries.removeWhere((x) => x.id == d.id);
              widget.changed();
            }),
          ],
        ),
      ),
    );
  }

  Widget _sheetItem(IconData icon, String label, VoidCallback onTap) {
    return ListTile(
      leading: Icon(icon, color: pal.deep),
      title: ScriptText(label, style: TextStyle(color: pal.ink, fontSize: 15)),
      onTap: onTap,
    );
  }
}

class _RailPainter extends CustomPainter {
  _RailPainter(this.line, this.dot);
  final Color line;
  final Color dot;

  @override
  void paint(Canvas canvas, Size size) {
    final x = size.width / 2;
    final linePaint = Paint()
      ..color = line
      ..strokeWidth = 1.5;
    canvas.drawLine(Offset(x, 22), Offset(x, size.height), linePaint);
    canvas.drawCircle(Offset(x, 14), 6, Paint()..color = dot);
  }

  @override
  bool shouldRepaint(covariant _RailPainter old) => old.line != line || old.dot != dot;
}

/// 搜索：按正文、标签、分类过滤
class SearchPage extends StatefulWidget {
  const SearchPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  String q = '';

  @override
  Widget build(BuildContext context) {
    final results = q.trim().isEmpty
        ? <Diary>[]
        : widget.store.data.diaries.where((d) => d.content.contains(q) || d.tags.any((t) => t.contains(q)) || d.category.contains(q)).toList();
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '搜索', back: true, onBack: () => Navigator.pop(context)),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: TextField(
                autofocus: true,
                onChanged: (v) => setState(() => q = v),
                style: TextStyle(color: pal.ink, fontSize: 15),
                decoration: InputDecoration(
                  hintText: '搜索正文、标签或分类',
                  hintStyle: TextStyle(color: pal.muted),
                  filled: true,
                  fillColor: pal.soft,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                children: [
                  for (final d in results) ...[
                    cardBox(
                      onTap: () => openDetail(context, widget.store, widget.changed, d.id),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          ScriptText(cnDate(d.date), style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: pal.deep)),
                          const SizedBox(height: 8),
                          Preview(text: d.content, lines: 2),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                  if (q.trim().isNotEmpty && results.isEmpty)
                    Padding(padding: const EdgeInsets.only(top: 40), child: Center(child: ScriptText('没有找到相关日记', style: TextStyle(color: pal.muted)))),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
