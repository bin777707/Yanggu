import 'package:flutter/material.dart';

import '../models.dart';
import '../store.dart';
import '../theme.dart';
import '../widgets.dart';

/// 书包：情绪温度计、时光胶囊、心愿清单、树洞小屋
class BackpackPage extends StatelessWidget {
  const BackpackPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  void _open(BuildContext context, Widget page) {
    Navigator.push(context, slideRoute(page));
  }

  @override
  Widget build(BuildContext context) {
    final data = store.data;
    final now = DateTime.now();
    final monthKey = '${now.year}-${two(now.month)}';
    final month = data.diaries.where((d) => d.date.startsWith(monthKey)).toList();
    final monthChars = month.fold<int>(0, (s, d) => s + d.charCount);
    final allChars = data.diaries.fold<int>(0, (s, d) => s + d.charCount);
    final moodCount = <String, int>{};
    for (final d in month) {
      moodCount[d.mood] = (moodCount[d.mood] ?? 0) + 1;
    }
    var topMood = 'calm';
    var best = -1;
    moodCount.forEach((k, v) {
      if (v > best) {
        best = v;
        topMood = k;
      }
    });
    final tip = moodOf(topMood).tip;
    final streak = store.streakDays();
    final locked = data.capsules.where((c) => c.locked).length;
    final ready = data.capsules.where((c) => !c.locked && !c.opened).length;
    final opened = data.capsules.where((c) => !c.locked && c.opened).length;
    var totalSubs = 0;
    var doneSubs = 0;
    for (final w in data.wishes) {
      for (final s in w.items) {
        totalSubs++;
        if (s.done) doneSubs++;
      }
    }
    final pct = totalSubs == 0 ? 0 : doneSubs * 100 ~/ totalSubs;
    final h = now.hour;
    final greet = h < 6 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';

    return Container(
      color: pal.bg,
      child: Column(
        children: [
          topBar(title: '书包'),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 28),
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(4, 6, 4, 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(greet, style: TextStyle(fontSize: 25, fontWeight: FontWeight.w800, color: pal.ink)),
                      const SizedBox(height: 6),
                      Text('${now.year}年${now.month}月${now.day}日  ·  持续 $streak 天', style: TextStyle(fontSize: 14, color: pal.muted)),
                    ],
                  ),
                ),
                // 情绪温度计
                cardBox(
                  padding: const EdgeInsets.all(16),
                  onTap: () => _open(context, StatsPage(store: store)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          _iconBox(Icons.bar_chart_rounded, const Color(0xFFE5A07C)),
                          const SizedBox(width: 12),
                          Text('情绪温度计', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: pal.ink)),
                          const Spacer(),
                          Icon(Icons.chevron_right_rounded, color: pal.muted),
                        ],
                      ),
                      const SizedBox(height: 14),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _stat('本月 ${month.length} 篇'),
                          _stat('本月 $monthChars 字'),
                          _stat('共 ${data.diaries.length} 篇'),
                          _stat('共 $allChars 字'),
                          _stat('连写 $streak 天'),
                          _stat('高频：${moodOf(topMood).label}'),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Text(tip, style: TextStyle(fontSize: 13, color: pal.muted, height: 1.5)),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        child: cardBox(
                          padding: const EdgeInsets.fromLTRB(15, 16, 13, 16),
                          onTap: () => _open(context, CapsulesPage(store: store, changed: changed)),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(children: [Text('时光胶囊', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: pal.ink)), const Spacer(), Icon(Icons.chevron_right_rounded, size: 18, color: pal.muted)]),
                              const SizedBox(height: 12),
                              _capRow('封存中', locked),
                              _capRow('待开启', ready),
                              _capRow('已开启', opened),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: cardBox(
                          padding: const EdgeInsets.fromLTRB(15, 16, 13, 16),
                          onTap: () => _open(context, WishesPage(store: store, changed: changed)),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(children: [Text('心愿清单', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: pal.ink)), const Spacer(), Icon(Icons.chevron_right_rounded, size: 18, color: pal.muted)]),
                              const SizedBox(height: 22),
                              Row(
                                children: [
                                  Expanded(
                                    child: ClipRRect(
                                      borderRadius: BorderRadius.circular(999),
                                      child: LinearProgressIndicator(value: pct / 100, minHeight: 11, backgroundColor: pal.soft, color: pal.primary),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Text('$pct%', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: pal.deep)),
                                ],
                              ),
                              const SizedBox(height: 14),
                              Text('已完成 $doneSubs/$totalSubs', style: TextStyle(fontSize: 12.5, color: pal.muted)),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                // 树洞小屋
                cardBox(
                  padding: const EdgeInsets.all(16),
                  onTap: () => _open(context, TreeholePage(store: store, changed: changed)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          _iconBox(Icons.park_outlined, const Color(0xFF9BAEDB)),
                          const SizedBox(width: 12),
                          Text('树洞小屋', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: pal.ink)),
                          const Spacer(),
                          Icon(Icons.chevron_right_rounded, color: pal.muted),
                        ],
                      ),
                      const SizedBox(height: 14),
                      if (data.leaves.isNotEmpty) ...[
                        Text(data.leaves.first.text, maxLines: 2, overflow: TextOverflow.ellipsis, style: bodyStyle(size: 14.5)),
                        const SizedBox(height: 6),
                        Text('${data.leaves.first.responses.length} 个回应', style: TextStyle(fontSize: 12.5, color: pal.muted)),
                      ] else
                        Text('有些话，想悄悄放进树洞里…', style: TextStyle(fontSize: 13, color: pal.muted)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _iconBox(IconData icon, Color bg) => Container(
        width: 40,
        height: 40,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(14)),
        child: Icon(icon, color: Colors.white, size: 22),
      );

  Widget _stat(String text) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
        decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(11)),
        child: Text(text, style: TextStyle(fontSize: 12, color: pal.ink)),
      );

  Widget _capRow(String label, int count) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(
          children: [
            Expanded(child: Text(label, style: TextStyle(fontSize: 13.5, color: pal.ink))),
            softPill('$count', size: 12.5),
          ],
        ),
      );
}

/// 情绪分布（本月）
class StatsPage extends StatelessWidget {
  const StatsPage({super.key, required this.store});

  final Store store;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final monthKey = '${now.year}-${two(now.month)}';
    final month = store.data.diaries.where((d) => d.date.startsWith(monthKey)).toList();
    final total = month.isEmpty ? 1 : month.length;
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '情绪温度计', back: true, onBack: () => Navigator.pop(context)),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                children: [
                  cardBox(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('本月心情分布', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.ink)),
                        const SizedBox(height: 14),
                        for (final m in moods) ...[
                          Row(
                            children: [
                              SizedBox(width: 72, child: Row(children: [Emo(m.icon, size: 18), const SizedBox(width: 5), Expanded(child: Text(m.label, style: TextStyle(fontSize: 13, color: pal.ink)))])),
                              Expanded(
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(999),
                                  child: LinearProgressIndicator(
                                    value: month.where((d) => d.mood == m.id).length / total,
                                    minHeight: 12,
                                    backgroundColor: pal.soft,
                                    color: m.color,
                                  ),
                                ),
                              ),
                              SizedBox(width: 36, child: Text('${month.where((d) => d.mood == m.id).length}', textAlign: TextAlign.right, style: TextStyle(fontSize: 13, color: pal.muted))),
                            ],
                          ),
                          const SizedBox(height: 12),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 时光胶囊：写下寄语，到期后开启
class CapsulesPage extends StatefulWidget {
  const CapsulesPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<CapsulesPage> createState() => _CapsulesPageState();
}

class _CapsulesPageState extends State<CapsulesPage> {
  Future<void> _add() async {
    final content = TextEditingController();
    final unlock = TextEditingController(text: dayKey(DateTime.now().add(const Duration(days: 365))));
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: Text('封存一封胶囊', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: content, maxLines: 4, decoration: const InputDecoration(hintText: '写给未来的话')),
            TextField(controller: unlock, decoration: const InputDecoration(labelText: '开启日期 yyyy-MM-dd')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text('取消', style: TextStyle(color: pal.muted))),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text('封存', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700))),
        ],
      ),
    );
    if (ok != true || content.text.trim().isEmpty) return;
    try {
      parseDay(unlock.text.trim());
    } catch (_) {
      if (mounted) toast(context, '日期格式应为 yyyy-MM-dd');
      return;
    }
    widget.store.data.capsules.add(Capsule(
      id: DateTime.now().millisecondsSinceEpoch.toString(),
      content: content.text.trim(),
      createdAt: DateTime.now().millisecondsSinceEpoch,
      unlockAt: unlock.text.trim(),
    ));
    widget.changed();
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final list = widget.store.data.capsules;
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '时光胶囊', back: true, onBack: () => Navigator.pop(context), actions: [iconTap(Icons.add, _add)]),
            Expanded(
              child: list.isEmpty
                  ? emptyState('envelope', '还没有胶囊', '封存一句话，等到约定的那天再打开', action: '封存一封', onAction: _add)
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                      children: [
                        for (final c in list) ...[
                          cardBox(
                            onTap: () {
                              if (c.locked) {
                                toast(context, '胶囊封存中，${c.unlockAt} 才能开启');
                                return;
                              }
                              setState(() => c.opened = true);
                              widget.changed();
                            },
                            child: Row(
                              children: [
                                Icon(c.locked ? Icons.lock_outline : (c.opened ? Icons.mail_outline : Icons.mail_outline), color: pal.deep),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(c.locked ? '封存中 · ${c.unlockAt} 开启' : (c.opened ? c.content : '可以开启了，点一下'), maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14.5, color: pal.ink, height: 1.5)),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 心愿清单：勾选完成
class WishesPage extends StatefulWidget {
  const WishesPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<WishesPage> createState() => _WishesPageState();
}

class _WishesPageState extends State<WishesPage> {
  Future<void> _addWish() async {
    final c = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: Text('新的心愿', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
        content: TextField(controller: c, decoration: const InputDecoration(hintText: '想做的一件小事')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text('取消', style: TextStyle(color: pal.muted))),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text('添加', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700))),
        ],
      ),
    );
    if (ok != true || c.text.trim().isEmpty) return;
    widget.store.data.wishes.add(Wish(id: DateTime.now().millisecondsSinceEpoch.toString(), title: '心愿', items: [WishItem(text: c.text.trim())]));
    widget.changed();
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final wishes = widget.store.data.wishes;
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '心愿清单', back: true, onBack: () => Navigator.pop(context), actions: [iconTap(Icons.add, _addWish)]),
            Expanded(
              child: wishes.isEmpty
                  ? emptyState('star', '还没有心愿', '写下一件想做的小事', action: '添加心愿', onAction: _addWish)
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                      children: [
                        for (final w in wishes)
                          cardBox(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(w.title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.ink)),
                                const SizedBox(height: 8),
                                for (final s in w.items)
                                  GestureDetector(
                                    behavior: HitTestBehavior.opaque,
                                    onTap: () {
                                      setState(() => s.done = !s.done);
                                      widget.changed();
                                    },
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(vertical: 7),
                                      child: Row(
                                        children: [
                                          Icon(s.done ? Icons.check_circle_rounded : Icons.radio_button_unchecked, size: 22, color: s.done ? pal.primary : pal.muted),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: Text(
                                              s.text,
                                              style: TextStyle(fontSize: 14.5, color: s.done ? pal.muted : pal.ink, decoration: s.done ? TextDecoration.lineThrough : null),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 树洞小屋：把话悄悄放进洞里，偶尔有回应
class TreeholePage extends StatefulWidget {
  const TreeholePage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<TreeholePage> createState() => _TreeholePageState();
}

class _TreeholePageState extends State<TreeholePage> {
  Future<void> _write() async {
    final c = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: Text('悄悄说给树洞听', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
        content: TextField(controller: c, maxLines: 5, decoration: const InputDecoration(hintText: '这些话只留在这台手机里')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text('取消', style: TextStyle(color: pal.muted))),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text('放进洞里', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700))),
        ],
      ),
    );
    if (ok != true || c.text.trim().isEmpty) return;
    widget.store.data.leaves.insert(0, Leaf(id: DateTime.now().millisecondsSinceEpoch.toString(), text: c.text.trim(), createdAt: DateTime.now().millisecondsSinceEpoch));
    widget.changed();
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final leaves = widget.store.data.leaves;
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '树洞小屋', back: true, onBack: () => Navigator.pop(context), actions: [iconTap(Icons.edit_outlined, _write)]),
            Expanded(
              child: leaves.isEmpty
                  ? emptyState('evergreen-tree', '树洞还很安静', '有些话，想悄悄放进树洞里…', action: '写一片叶子', onAction: _write)
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                      children: [
                        for (final l in leaves) ...[
                          cardBox(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(l.text, style: bodyStyle(size: 15)),
                                const SizedBox(height: 8),
                                Text('${l.responses.length} 个回应', style: TextStyle(fontSize: 12.5, color: pal.muted)),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
