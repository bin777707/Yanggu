import 'dart:convert';

import 'package:cryptography/cryptography.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../crypto.dart';
import '../insights.dart';
import '../models.dart';
import '../quotes.dart';
import '../store.dart';
import '../theme.dart';
import '../widgets.dart';
import 'capsule_editor.dart';
import 'mood.dart';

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
    final report = buildReport(data.diaries, RangeKind.month, now);
    final tip = report.advice.first;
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
                      ScriptText(greet, style: TextStyle(fontSize: 25, fontWeight: FontWeight.w800, color: pal.ink)),
                      const SizedBox(height: 6),
                      ScriptText('${now.year}年${now.month}月${now.day}日  ·  持续 $streak 天', style: TextStyle(fontSize: 14, color: pal.muted)),
                    ],
                  ),
                ),
                const DailyQuoteCard(),
                const SizedBox(height: 14),
                // 情绪温度计
                cardBox(
                  padding: const EdgeInsets.all(16),
                  onTap: () => _open(context, MoodPage(store: store, changed: changed)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          _iconBox(Icons.bar_chart_rounded, const Color(0xFFE5A07C)),
                          const SizedBox(width: 12),
                          ScriptText('情绪温度计', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: pal.ink)),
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
                      ScriptText(tip, style: TextStyle(fontSize: 13, color: pal.muted, height: 1.5)),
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
                              Row(children: [ScriptText('时光胶囊', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: pal.ink)), const Spacer(), Icon(Icons.chevron_right_rounded, size: 18, color: pal.muted)]),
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
                              Row(children: [ScriptText('心愿清单', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: pal.ink)), const Spacer(), Icon(Icons.chevron_right_rounded, size: 18, color: pal.muted)]),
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
                                  ScriptText('$pct%', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: pal.deep)),
                                ],
                              ),
                              const SizedBox(height: 14),
                              ScriptText('已完成 $doneSubs/$totalSubs', style: TextStyle(fontSize: 12.5, color: pal.muted)),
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
                          ScriptText('树洞小屋', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: pal.ink)),
                          const Spacer(),
                          Icon(Icons.chevron_right_rounded, color: pal.muted),
                        ],
                      ),
                      const SizedBox(height: 14),
                      if (data.leaves.isNotEmpty) ...[
                        ScriptText(data.leaves.first.title.isEmpty ? '（无标题）' : data.leaves.first.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: bodyStyle(size: 14.5)),
                        const SizedBox(height: 6),
                        ScriptText('${data.leaves.first.responses.length} 个回应', style: TextStyle(fontSize: 12.5, color: pal.muted)),
                      ] else
                        ScriptText('有些话，想悄悄放进树洞里…', style: TextStyle(fontSize: 13, color: pal.muted)),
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
        child: ScriptText(text, style: TextStyle(fontSize: 12, color: pal.ink)),
      );

  Widget _capRow(String label, int count) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(
          children: [
            Expanded(child: ScriptText(label, style: TextStyle(fontSize: 13.5, color: pal.ink))),
            softPill('$count', size: 12.5),
          ],
        ),
      );
}

/// 时光胶囊：封存文字与图片，到期后开启
class CapsulesPage extends StatefulWidget {
  const CapsulesPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<CapsulesPage> createState() => _CapsulesPageState();
}

class _CapsulesPageState extends State<CapsulesPage> {
  Future<void> _newCapsule() async {
    await Navigator.push(context, slideRoute(CapsuleEditorPage(store: widget.store, changed: widget.changed)));
    if (mounted) setState(() {});
  }

  Future<void> _delete(Capsule c) async {
    final ok = await confirmDialog(context, '删除胶囊', c.locked ? '这封胶囊还在封存中，删除后内容将永久消失。确定删除吗？' : '删除后无法恢复，确定吗？');
    if (!ok) return;
    widget.store.data.capsules.remove(c);
    widget.changed();
    if (mounted) setState(() {});
  }

  void _open(Capsule c) {
    if (c.locked) {
      toast(context, '胶囊封存中，${cnDate(c.unlockAt)} 才能开启');
      return;
    }
    if (!c.opened) {
      setState(() => c.opened = true);
      widget.changed();
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = widget.store.data.capsules;
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '时光胶囊', back: true, onBack: () => Navigator.pop(context), actions: [iconTap(Icons.add, _newCapsule)]),
            Expanded(
              child: list.isEmpty
                  ? emptyState('envelope', '还没有胶囊', '封存一句话或一张照片，等到约定的那天再打开', action: '封存一封', onAction: _newCapsule)
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                      children: [
                        for (final c in list) ...[_card(c), const SizedBox(height: 10)],
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _card(Capsule c) {
    final locked = c.locked;
    final showBody = !locked && c.opened;
    final hint = locked ? '封存中 · ${cnDate(c.unlockAt)} 开启' : (c.opened ? '已开启 · ${cnDate(c.unlockAt)}' : '可以开启了，点一下');
    return cardBox(
      onTap: () => _open(c),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(locked ? Icons.lock_outline : (c.opened ? Icons.mail_outline : Icons.drafts_outlined), color: pal.deep),
              const SizedBox(width: 10),
              Expanded(child: ScriptText(hint, style: TextStyle(fontSize: 13.5, color: pal.muted))),
              if (c.images.isNotEmpty) ScriptText('${c.images.length} 张照片', style: TextStyle(fontSize: 12, color: pal.muted)),
              const SizedBox(width: 4),
              iconTap(Icons.delete_outline_rounded, () => _delete(c), size: 20, color: pal.muted),
            ],
          ),
          if (showBody) ...[
            if (c.content.isNotEmpty) ...[
              const SizedBox(height: 12),
              ScriptText(c.content, style: bodyStyle(size: 15)),
            ],
            for (final img in c.images) ...[
              const SizedBox(height: 12),
              diaryImage(img, height: 200, radius: 14),
            ],
          ],
        ],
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
  Future<void> _deleteWish(Wish w) async {
    final ok = await confirmDialog(context, '删除心愿', '删除「${w.title}」及其全部事项？');
    if (!ok) return;
    widget.store.data.wishes.remove(w);
    widget.changed();
    if (mounted) setState(() {});
  }

  Future<void> _deleteItem(Wish w, WishItem s) async {
    final ok = await confirmDialog(context, '删除这一项', '确定删除「${s.text}」吗？');
    if (!ok) return;
    w.items.remove(s);
    widget.changed();
    if (mounted) setState(() {});
  }

  Future<void> _addWish() async {
    final c = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: ScriptText('新的心愿', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
        content: TextField(controller: c, decoration: const InputDecoration(hintText: '想做的一件小事')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: ScriptText('取消', style: TextStyle(color: pal.muted))),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: ScriptText('添加', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700))),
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
                                Row(
                                  children: [
                                    Expanded(child: ScriptText(w.title, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.ink))),
                                    iconTap(Icons.delete_outline_rounded, () => _deleteWish(w), size: 20, color: pal.muted),
                                  ],
                                ),
                                const SizedBox(height: 2),
                                Text('长按某一项可删除', style: TextStyle(fontSize: 11.5, color: pal.muted)),
                                const SizedBox(height: 6),
                                for (final s in w.items)
                                  GestureDetector(
                                    behavior: HitTestBehavior.opaque,
                                    onTap: () {
                                      setState(() => s.done = !s.done);
                                      widget.changed();
                                    },
                                    onLongPress: () => _deleteItem(w, s),
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(vertical: 7),
                                      child: Row(
                                        children: [
                                          Icon(s.done ? Icons.check_circle_rounded : Icons.radio_button_unchecked, size: 22, color: s.done ? pal.primary : pal.muted),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: ScriptText(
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

class _Draft {
  _Draft(this.title, this.body);
  final String title;
  final String body;
}

/// 树洞小屋：标题所有人可见；正文用树洞密码加密，解锁后才能查看或编辑。
/// 解锁密钥只保存在本页内存中，离开页面即锁定。
class TreeholePage extends StatefulWidget {
  const TreeholePage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<TreeholePage> createState() => _TreeholePageState();
}

class _TreeholePageState extends State<TreeholePage> {
  SecretKey? _key;
  bool _busy = false;

  Settings get _s => widget.store.data.settings;
  bool get _hasPassword => _s.treeholeVerifier.isNotEmpty;
  List<Leaf> get _leaves => widget.store.data.leaves;

  @override
  void dispose() {
    _key = null;
    super.dispose();
  }

  String _autoTitle(String text) {
    final t = text.trim().replaceAll('\n', ' ');
    return t.length > 12 ? '${t.substring(0, 12)}…' : t;
  }

  Future<T> _busyRun<T>(Future<T> Function() task) async {
    setState(() => _busy = true);
    try {
      return await task();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// 首次设置密码；把旧版明文树洞条目一并加密
  Future<void> _setup() async {
    final pw = await askPassword(context, '设置树洞密码', confirm: true, hint: '树洞的标题会直接显示，正文需要密码才能查看。密码无法找回，请牢记。');
    if (pw == null) return;
    await _busyRun(() async {
      final salt = randomBytes(16);
      final k = await deriveKey(pw, salt);
      _s.treeholeSalt = base64Encode(salt);
      _s.treeholeVerifier = await makeVerifier(k);
      for (final l in _leaves) {
        if (l.cipher.isEmpty && l.legacyText.isNotEmpty) {
          l.cipher = await encryptText(k, l.legacyText);
          if (l.title.isEmpty) l.title = _autoTitle(l.legacyText);
          l.legacyText = '';
        }
      }
      _key = k;
      widget.changed();
    });
  }

  /// 解锁：已解锁则直接通过
  Future<bool> _unlock() async {
    if (_key != null) return true;
    final pw = await askPassword(context, '输入树洞密码');
    if (pw == null) return false;
    final k = await _busyRun(() => deriveKey(pw, base64Decode(_s.treeholeSalt)));
    if (!await verifyKey(k, _s.treeholeVerifier)) {
      if (mounted) toast(context, '密码不正确');
      return false;
    }
    if (mounted) setState(() => _key = k);
    return true;
  }

  void _lock() {
    setState(() => _key = null);
    toast(context, '树洞已锁定');
  }

  Future<_Draft?> _editor({String title = '', String body = ''}) async {
    final t = TextEditingController(text: title);
    final b = TextEditingController(text: body);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: ScriptText('悄悄说给树洞听', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: t, maxLength: 30, decoration: const InputDecoration(hintText: '标题（不输入密码也能看到）')),
              TextField(controller: b, maxLines: 6, decoration: const InputDecoration(hintText: '正文（加密保存）')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: ScriptText('取消', style: TextStyle(color: pal.muted))),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: ScriptText('保存', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700))),
        ],
      ),
    );
    if (ok != true) return null;
    if (t.text.trim().isEmpty && b.text.trim().isEmpty) return null;
    final title2 = t.text.trim().isEmpty ? _autoTitle(b.text) : t.text.trim();
    return _Draft(title2, b.text.trim());
  }

  Future<void> _write({Leaf? edit}) async {
    if (!await _unlock()) return;
    final key = _key!;
    final oldBody = edit == null ? '' : (await decryptText(key, edit.cipher)) ?? '';
    final d = await _editor(title: edit?.title ?? '', body: oldBody);
    if (d == null || !mounted) return;
    final cipher = await _busyRun(() => encryptText(key, d.body));
    if (edit != null) {
      edit.title = d.title;
      edit.cipher = cipher;
    } else {
      final now = DateTime.now().millisecondsSinceEpoch;
      _leaves.insert(0, Leaf(id: now.toString(), createdAt: now, title: d.title, cipher: cipher));
    }
    widget.changed();
    setState(() {});
  }

  Future<void> _view(Leaf l) async {
    if (!await _unlock()) return;
    final body = await decryptText(_key!, l.cipher) ?? '（无法解密）';
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: pal.card,
        title: ScriptText(l.title.isEmpty ? '（无标题）' : l.title, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
        content: SingleChildScrollView(child: ScriptText(body, style: bodyStyle(size: 15.5))),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(ctx);
              _delete(l);
            },
            child: const ScriptText('删除', style: TextStyle(color: Color(0xFFE25454))),
          ),
          TextButton(
            onPressed: () {
              Navigator.pop(ctx);
              _write(edit: l);
            },
            child: ScriptText('编辑', style: TextStyle(color: pal.deep)),
          ),
          TextButton(onPressed: () => Navigator.pop(ctx), child: ScriptText('关闭', style: TextStyle(color: pal.muted))),
        ],
      ),
    );
  }

  Future<void> _delete(Leaf l) async {
    final ok = await confirmDialog(context, '删除这片叶子', '删除后无法恢复，确定吗？');
    if (!ok) return;
    _leaves.removeWhere((x) => x.id == l.id);
    widget.changed();
    setState(() {});
  }

  /// 更换密码：用旧密钥解出全部正文，再用新密码重新加密。任一条无法解密则取消，避免丢数据。
  Future<void> _changePassword() async {
    if (!await _unlock()) return;
    final pw = await askPassword(context, '设置新的树洞密码', confirm: true, hint: '所有树洞正文会用新密码重新加密。');
    if (pw == null) return;
    try {
      await _busyRun(() async {
        final oldKey = _key!;
        final texts = <String>[];
        for (final l in _leaves) {
          if (l.cipher.isEmpty) {
            texts.add('');
            continue;
          }
          final t = await decryptText(oldKey, l.cipher);
          if (t == null) throw StateError('undecryptable');
          texts.add(t);
        }
        final salt = randomBytes(16);
        final k = await deriveKey(pw, salt);
        for (var i = 0; i < _leaves.length; i++) {
          if (_leaves[i].cipher.isNotEmpty) _leaves[i].cipher = await encryptText(k, texts[i]);
        }
        _s.treeholeSalt = base64Encode(salt);
        _s.treeholeVerifier = await makeVerifier(k);
        _key = k;
        widget.changed();
      });
      if (mounted) toast(context, '已更换树洞密码');
    } catch (_) {
      if (mounted) toast(context, '有内容无法用当前密码解密，已取消更换');
    }
  }

  Widget _setupCard() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 12, 4, 24),
      child: cardBox(
        padding: const EdgeInsets.fromLTRB(20, 24, 20, 22),
        child: Column(
          children: [
            const Emo('evergreen-tree', size: 56),
            const SizedBox(height: 12),
            ScriptText('给树洞加一把锁', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: pal.deep)),
            const SizedBox(height: 10),
            ScriptText(
              '设置密码后，树洞里每片叶子的标题仍然可见，但正文会加密保存。'
              '只有输入密码，才能打开正文。\n\n密码无法找回，请务必牢记。',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13, color: pal.muted, height: 1.6),
            ),
            const SizedBox(height: 18),
            filledButton('设置树洞密码', _setup),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final unlocked = _key != null;
    final actions = <Widget>[];
    if (_hasPassword) {
      actions.add(iconTap(Icons.edit_outlined, () => _write()));
      actions.add(iconTap(unlocked ? Icons.lock_outline : Icons.lock_open_outlined, () {
        if (unlocked) {
          _lock();
        } else {
          _unlock();
        }
      }));
      if (unlocked) actions.add(iconTap(Icons.vpn_key_outlined, _changePassword));
    }

    Widget body;
    if (!_hasPassword) {
      body = ListView(padding: const EdgeInsets.fromLTRB(16, 0, 16, 24), children: [_setupCard()]);
    } else if (_leaves.isEmpty) {
      body = emptyState('evergreen-tree', '树洞还很安静', '写下一个标题，正文用密码守护', action: '写一片叶子', onAction: () => _write());
    } else {
      body = ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 12),
            child: ScriptText(
              unlocked ? '已解锁，点开叶子即可阅读正文。' : '标题公开可见；点开叶子需要输入树洞密码。',
              style: TextStyle(fontSize: 12.5, color: pal.muted, height: 1.5),
            ),
          ),
          for (final l in _leaves) ...[
            cardBox(
              onTap: () => _view(l),
              child: Row(
                children: [
                  Icon(unlocked ? Icons.lock_open_outlined : Icons.lock_outline, size: 20, color: pal.deep),
                  const SizedBox(width: 12),
                  Expanded(
                    child: ScriptText(
                      l.title.isEmpty ? '（无标题）' : l.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: pal.ink),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ScriptText(cnDate(dayKey(DateTime.fromMillisecondsSinceEpoch(l.createdAt))), style: TextStyle(fontSize: 12, color: pal.muted)),
                ],
              ),
            ),
            const SizedBox(height: 10),
          ],
        ],
      );
    }

    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(title: '树洞小屋', back: true, onBack: () => Navigator.pop(context), actions: actions),
            if (_busy) const LinearProgressIndicator(minHeight: 2),
            Expanded(child: body),
          ],
        ),
      ),
    );
  }
}

/// 每日一言：同一天固定一句；点按整张卡片复制，右侧可换一句
class DailyQuoteCard extends StatefulWidget {
  const DailyQuoteCard({super.key});

  @override
  State<DailyQuoteCard> createState() => _DailyQuoteCardState();
}

class _DailyQuoteCardState extends State<DailyQuoteCard> {
  Quote? _quote;

  @override
  void initState() {
    super.initState();
    _quote = quoteOfDay(DateTime.now());
  }

  void _shuffle() {
    setState(() => _quote = randomQuote(exclude: _quote));
  }

  void _copy() {
    final q = _quote;
    if (q == null) return;
    Clipboard.setData(ClipboardData(text: '${q.text} ——${q.author}'));
    toast(context, '已复制到剪贴板');
  }

  @override
  Widget build(BuildContext context) {
    final q = _quote;
    if (q == null) return const SizedBox.shrink();
    return cardBox(
      padding: const EdgeInsets.fromLTRB(16, 14, 8, 14),
      onTap: _copy,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(padding: const EdgeInsets.only(top: 2), child: Icon(Icons.format_quote_rounded, color: pal.primary, size: 22)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('每日一言 · 点按复制', style: TextStyle(fontSize: 11.5, color: pal.muted)),
                const SizedBox(height: 6),
                ScriptText(q.text, style: bodyStyle(size: 15, height: 1.6)),
                const SizedBox(height: 8),
                ScriptText('—— ${q.author}${q.source.isEmpty ? '' : ' · ${q.source}'}', style: TextStyle(fontSize: 12, color: pal.muted)),
              ],
            ),
          ),
          iconTap(Icons.refresh_rounded, _shuffle, size: 20, color: pal.muted),
        ],
      ),
    );
  }
}
