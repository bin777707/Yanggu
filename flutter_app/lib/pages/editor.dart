import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../models.dart';
import '../store.dart';
import '../templates.dart';
import '../theme.dart';
import '../ui.dart';
import '../widgets.dart';

void openEditor(BuildContext context, Store store, VoidCallback changed, {Diary? diary}) {
  Navigator.push(context, slideRoute(EditorPage(store: store, changed: changed, diary: diary)));
}

void openDetail(BuildContext context, Store store, VoidCallback changed, String id) {
  Navigator.push(context, slideRoute(DetailPage(store: store, changed: changed, id: id)));
}

/// 文字段开头的零宽哨兵：光标在段首按退格时，哨兵被删，据此与上一段合并（手机软键盘也能检测到）
const String kSentinel = '\u200B';

/// 笔记中的一个段落：文字段，或引用 images 中的某一张照片（按索引）
class _NoteBlock {
  _NoteBlock.text(String text)
      : imageIndex = null,
        ctrl = null,
        focus = FocusNode(),
        last = '' {
    final v = '$kSentinel${text.replaceAll(kSentinel, '')}';
    ctrl = TextEditingController(text: v);
    last = v;
  }

  _NoteBlock.image(int index)
      : ctrl = null,
        imageIndex = index,
        focus = FocusNode(),
        last = '';

  TextEditingController? ctrl;
  int? imageIndex;
  final FocusNode focus;
  String last; // 上一次的文字（用于判断哨兵是否被删）

  bool get isImage => imageIndex != null;

  /// 文字段的真实内容（不含哨兵）
  String get plain => ctrl == null ? '' : ctrl!.text.replaceAll(kSentinel, '');

  void dispose() {
    ctrl?.dispose();
    focus.dispose();
  }
}

/// 记录：写日记 / 写笔记（同一页内切换）；编辑已有记录时类型不可更改
class EditorPage extends StatefulWidget {
  const EditorPage({super.key, required this.store, required this.changed, this.diary});

  final Store store;
  final VoidCallback changed;
  final Diary? diary;

  @override
  State<EditorPage> createState() => _EditorPageState();
}

class _EditorPageState extends State<EditorPage> {
  late final TextEditingController content;
  late final TextEditingController tags;
  late String mood;
  late String weather;
  late String category;
  late bool favorite;
  late List<String> images;
  late String date;
  late String time;
  late String kind; // 'diary' 或 'note'
  late List<_NoteBlock> blocks;
  _NoteBlock? _focusedBlock; // 最近一次获得光标的文字段：照片插入到这里
  GlobalKey<AnimatedListState> _listKey = GlobalKey<AnimatedListState>(); // 段落列表：增删都走动画
  int _kindDir = 1; // 类型切换方向：+1 日记→笔记（从右进），-1 反之
  bool _enterPending = false; // 切到写笔记后，段落逐个展开进入

  bool get isNew => widget.diary == null;
  bool get isNote => kind == 'note';

  BoxDecoration get _boxDeco => BoxDecoration(
        color: pal.primary.withOpacity(0.07),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: pal.primary.withOpacity(0.35), width: 1),
      );

  @override
  void initState() {
    super.initState();
    final d = widget.diary;
    content = TextEditingController(text: d?.content ?? '');
    tags = TextEditingController(text: d == null ? '' : d.tags.join(' '));
    mood = d?.mood ?? 'happy';
    weather = d?.weather ?? 'sunny';
    category = d?.category ?? widget.store.data.settings.lastCategory;
    favorite = d?.favorite ?? false;
    images = List<String>.from(d?.images ?? <String>[]);
    date = d?.date ?? dayKey(DateTime.now());
    time = d?.time ?? nowTime();
    kind = d?.kind ?? 'diary';
    blocks = <_NoteBlock>[];
    if (d != null && d.blocks.isNotEmpty) {
      for (final b in d.blocks) {
        if (b['t'] == 'i') {
          blocks.add(_NoteBlock.image((b['i'] as num).toInt()));
        } else {
          blocks.add(_NoteBlock.text('${b['v'] ?? ''}'));
        }
      }
    }
    if (blocks.isEmpty) blocks.add(_NoteBlock.text(''));
  }

  @override
  void dispose() {
    content.dispose();
    tags.dispose();
    for (final b in blocks) {
      b.dispose();
    }
    super.dispose();
  }

  /// 笔记的纯文字（用于列表预览与搜索）
  String _noteText() => blocks
      .where((b) => !b.isImage)
      .map((b) => b.plain.trim())
      .where((s) => s.isNotEmpty)
      .join('\n');

  /// 笔记的段落数据：文字段保留内容，照片段只保存索引
  List<Map<String, dynamic>> _noteBlocksJson() {
    final out = <Map<String, dynamic>>[];
    for (final b in blocks) {
      if (b.isImage) {
        if (b.imageIndex! < images.length) out.add({'t': 'i', 'i': b.imageIndex});
      } else {
        final v = b.plain;
        if (v.trim().isNotEmpty) out.add({'t': 'x', 'v': v});
      }
    }
    return out;
  }

  /// 切换写日记 / 写笔记：正文与照片会带过去
  void _switchKind(String k) {
    if (k == kind) return;
    setState(() {
      _kindDir = k == 'note' ? 1 : -1;
      if (k == 'note') {
        _listKey = GlobalKey<AnimatedListState>();
        blocks = [_NoteBlock.text(content.text)];
        for (var i = 0; i < images.length; i++) {
          blocks.add(_NoteBlock.image(i));
        }
        blocks.add(_NoteBlock.text(''));
        _enterPending = true;
      } else {
        content.text = _noteText();
        for (final b in blocks) {
          b.dispose();
        }
        blocks = [_NoteBlock.text('')];
      }
      kind = k;
    });
  }

  /// 切到写笔记：段落从上到下逐个展开进入（而不是整块硬切出现）
  void _playNoteEnter() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final st = _listKey.currentState;
      if (st == null || !mounted) return;
      for (var i = 0; i < blocks.length; i++) {
        st.insertItem(i, duration: Duration(milliseconds: kMid.inMilliseconds + i * 40));
      }
    });
  }

  /// 段落插入（带动画）：必须与 blocks 同步修改
  void _insertBlocks(int at, List<_NoteBlock> items) {
    for (var i = 0; i < items.length; i++) {
      blocks.insert(at + i, items[i]);
      _listKey.currentState?.insertItem(at + i, duration: kMid);
    }
  }

  /// 段落删除（带动画）：删除的段落以收缩淡出的方式离开，下面的内容随之上移。
  /// 退出动画只用文字与图片路径的快照，不再引用可能已释放的控制器。
  void _removeBlockAt(int at, {String? exitPath}) {
    final b = blocks.removeAt(at);
    final text = b.plain;
    _listKey.currentState?.removeItem(
      at,
      (ctx, anim) => _sizeFade(anim, _exitView(text, exitPath)),
      duration: kMid,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) => b.dispose());
  }

  /// 进入与退出的统一动效：高度展开或收缩，同时淡入淡出（下面的内容随之上移或下移）
  Widget _sizeFade(Animation<double> anim, Widget child) {
    final c = CurvedAnimation(parent: anim, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
    return SizeTransition(
      sizeFactor: c,
      axisAlignment: -1,
      child: FadeTransition(opacity: c, child: child),
    );
  }

  /// 退出中的段落：静态显示，不带输入框
  Widget _exitView(String text, String? path) {
    if (path != null) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: diaryImage(path, height: 200, radius: 14),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: ScriptText(text, style: bodyStyle(size: 16.5)),
    );
  }

  /// 光标所在段落进入可见区域（平滑滚动），键盘弹出时光标不被遮住
  void _revealCaret(_NoteBlock b) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final c = b.focus.context;
      if (c != null && c.mounted) {
        Scrollable.ensureVisible(c, duration: kMid, curve: Curves.easeOutCubic, alignment: 0.6);
      }
    });
  }

  /// 照片插入到光标所在的位置：光标在段中间时，该段拆成前后两段，照片位于中间
  void _placeImageInNote(int k) {
    var idx = _focusedBlock == null ? -1 : blocks.indexOf(_focusedBlock!);
    if (idx < 0) idx = blocks.length - 1;
    final b = blocks[idx];
    final img = _NoteBlock.image(k);
    if (b.isImage) {
      _insertBlocks(idx + 1, [img, _NoteBlock.text('')]);
    } else {
      final t = b.ctrl!.text;
      var pos = b.ctrl!.selection.baseOffset;
      if (pos < 1 || pos > t.length) pos = t.length;
      final before = t.substring(0, pos);
      final after = t.substring(pos);
      b.ctrl!.value = TextEditingValue(text: before, selection: TextSelection.collapsed(offset: before.length));
      b.last = before;
      _insertBlocks(idx + 1, [img, _NoteBlock.text(after)]);
    }
    _focusedBlock = blocks[blocks.indexOf(img) + 1];
  }

  /// 文字段内容变化：回车拆段；段首退格与上一段合并（上一段是照片则删除照片）
  void _onNoteTextChanged(_NoteBlock b, String v) {
    final idx = blocks.indexOf(b);
    if (idx < 0) return;
    _focusedBlock = b;
    _revealCaret(b);
    if (v.contains('\n')) {
      final parts = v.split('\n');
      final head = '$kSentinel${parts.first.replaceAll(kSentinel, '')}';
      b.ctrl!.value = TextEditingValue(text: head, selection: TextSelection.collapsed(offset: head.length));
      b.last = head;
      final fresh = [for (final s in parts.skip(1)) _NoteBlock.text(s)];
      setState(() => _insertBlocks(idx + 1, fresh));
      if (fresh.isNotEmpty) {
        _focusedBlock = fresh.last;
        fresh.last.focus.requestFocus();
      }
      return;
    }
    if (!v.startsWith(kSentinel)) {
      // 哨兵被删：只有“恰好删掉开头哨兵”才算段首退格，否则（如选中后输入）补回哨兵
      if (b.last.startsWith(kSentinel) && v == b.last.substring(1) && idx > 0) {
        _mergeBackward(b, v);
        return;
      }
      final fixed = '$kSentinel${v.replaceAll(kSentinel, '')}';
      b.ctrl!.value = TextEditingValue(text: fixed, selection: TextSelection.collapsed(offset: fixed.length));
      b.last = fixed;
      setState(() {});
      return;
    }
    b.last = v;
    setState(() {});
  }

  /// 段首退格：上一段是照片则删除该照片；上一段是文字则两段合并，光标停在合并处
  void _mergeBackward(_NoteBlock b, String content) {
    final idx = blocks.indexOf(b);
    final prev = blocks[idx - 1];
    if (prev.isImage) {
      _removeImage(prev.imageIndex!);
      final fixed = '$kSentinel$content';
      b.ctrl!.value = TextEditingValue(text: fixed, selection: const TextSelection.collapsed(offset: 1));
      b.last = fixed;
      setState(() {});
      return;
    }
    final joinAt = prev.ctrl!.text.length;
    final joined = prev.ctrl!.text + content;
    prev.ctrl!.value = TextEditingValue(text: joined, selection: TextSelection.collapsed(offset: joinAt));
    prev.last = joined;
    setState(() => _removeBlockAt(blocks.indexOf(b)));
    _focusedBlock = prev;
    prev.focus.requestFocus();
  }

  /// 删除一张照片：同时移除引用它的段落，并修正其余段落的索引
  void _removeImage(int k) {
    setState(() {
      final path = images[k];
      images.removeAt(k);
      for (var i = blocks.length - 1; i >= 0; i--) {
        if (blocks[i].imageIndex == k) _removeBlockAt(i, exitPath: path);
      }
      for (final b in blocks) {
        final i = b.imageIndex;
        if (i != null && i > k) b.imageIndex = i - 1;
      }
      if (blocks.isEmpty) _insertBlocks(0, [_NoteBlock.text('')]);
    });
  }

  /// 选择模板：插入到正文末尾（正文为空则直接替换），之后可自由修改
  Future<void> _pickTemplate() async {
    final t = await showShuyiSheet<DiaryTemplate>(context, (ctx) => SafeArea(
        top: false,
        // 固定高度的面板：标题在上方不动，只有模板列表在面板内滚动
        child: SizedBox(
          height: MediaQuery.sizeOf(ctx).height * 0.62,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ScriptText('选择模板', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: pal.ink)),
                const SizedBox(height: 4),
                Text('套用后可以随意修改', style: TextStyle(fontSize: 12.5, color: pal.muted)),
                const SizedBox(height: 8),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.only(bottom: 8),
                    children: [
                      for (final tp in diaryTemplates)
                        PressScale(
                          onTap: () => Navigator.pop(ctx, tp),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 10),
                            child: Row(
                              children: [
                                Emo(tp.icon, size: 26),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      ScriptText(tp.name, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: pal.ink)),
                                      const SizedBox(height: 2),
                                      ScriptText(tp.hint, style: TextStyle(fontSize: 12, color: pal.muted)),
                                    ],
                                  ),
                                ),
                                Icon(Icons.chevron_right_rounded, color: pal.muted),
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
        ),
      ),
    );
    if (t == null || !mounted) return;
    final current = content.text.trimRight();
    final next = current.isEmpty ? t.body : '$current\n\n${t.body}';
    setState(() {
      content.text = next;
      content.selection = TextSelection.collapsed(offset: next.length);
    });
  }

  Future<void> _pickPhotos() async {
    final picked = await ImagePicker().pickMultiImage(imageQuality: 80, maxWidth: 1280, maxHeight: 1280);
    if (picked.isEmpty) return;
    if (picked.length > 1 && mounted) toast(context, '正在处理 ${picked.length} 张照片…');
    for (final x in picked) {
      images.add(await widget.store.importImage(x.path));
      if (isNote && mounted) setState(() => _placeImageInNote(images.length - 1));
    }
    await widget.store.purgeTemp();
    if (mounted) setState(() {});
  }

  void _save() {
    final text = isNote ? _noteText() : content.text.trim();
    if (text.isEmpty && images.isEmpty) {
      toast(context, '先写一点什么吧');
      return;
    }
    final tagList = tags.text.split(RegExp(r'\s+')).map((t) => t.replaceFirst('#', '').trim()).where((t) => t.isNotEmpty).toList();
    final now = DateTime.now().millisecondsSinceEpoch;
    final store = widget.store;
    final blockData = isNote ? _noteBlocksJson() : <Map<String, dynamic>>[];
    if (isNew) {
      store.data.diaries.insert(
        0,
        Diary(
          id: now.toString(),
          date: date,
          time: time,
          content: text,
          mood: mood,
          weather: weather,
          category: category,
          tags: tagList,
          images: images,
          favorite: favorite,
          updatedAt: now,
          kind: kind,
          blocks: blockData,
        ),
      );
    } else {
      final d = widget.diary!;
      d
        ..content = text
        ..mood = mood
        ..weather = weather
        ..category = category
        ..tags = tagList
        ..images = images
        ..favorite = favorite
        ..blocks = blockData
        ..updatedAt = now;
    }
    store.data.settings.lastCategory = category;
    widget.changed();
    Navigator.pop(context);
  }

  Widget _choices(List<Widget> chips, int cols) => gridChips(chips, cols);

  Widget _title(String s) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: ScriptText(s, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: pal.ink)),
      );

  Widget _dateRow() => Row(
        children: [
          Icon(Icons.event_outlined, size: 16, color: pal.muted),
          const SizedBox(width: 6),
          ScriptText(cnDate(date), style: TextStyle(fontSize: 13.5, color: pal.ink)),
          const Spacer(),
          ScriptText(time, style: TextStyle(fontSize: 12.5, color: pal.muted)),
        ],
      );

  Widget _removeBadge(VoidCallback onTap, {double right = 2, double top = 2}) => Positioned(
        right: right,
        top: top,
        child: GestureDetector(
          onTap: onTap,
          child: Container(
            width: 22,
            height: 22,
            decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle),
            child: const Icon(Icons.close, size: 14, color: Colors.white),
          ),
        ),
      );

  /// 类型切换：新内容从切换方向滑入并淡入，旧内容同时快速淡出，中间没有空白
  Widget _kindSwitcher(Widget child) {
    return AnimatedSwitcher(
      duration: kMid,
      layoutBuilder: (current, previous) => Stack(
        alignment: Alignment.topCenter,
        children: [...previous, if (current != null) current],
      ),
      transitionBuilder: (c, a) {
        final incoming = (c.key as ValueKey?)?.value == kind;
        if (incoming) {
          final t = Interval(0.35, 1.0, curve: Curves.easeOutCubic).transform(a.value);
          return Opacity(
            opacity: t,
            child: Transform.translate(offset: Offset(_kindDir * 28.0 * (1 - t), 0), child: c),
          );
        }
        final o = Interval(0.5, 1.0).transform(a.value);
        return Opacity(
          opacity: o,
          child: Transform.translate(offset: Offset(-_kindDir * 20.0 * (1 - o), 0), child: c),
        );
      },
      child: KeyedSubtree(key: ValueKey(kind), child: child),
    );
  }

  /// 写日记：正文 + 照片缩略图
  Widget _diaryCard() {
    final wordCount = content.text.replaceAll(RegExp(r'\s'), '').runes.length;
    return cardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _dateRow(),
          const SizedBox(height: 12),
          Container(
            decoration: _boxDeco,
            padding: const EdgeInsets.all(12),
            child: TextField(
              controller: content,
              minLines: 7,
              maxLines: null,
              onChanged: (_) => setState(() {}),
              style: bodyStyle(size: 16.5),
              decoration: InputDecoration(
                isCollapsed: true,
                border: InputBorder.none,
                hintText: '今天有什么想记下来的？\n一句心情、一段散步、一点温柔…',
                hintStyle: TextStyle(color: pal.muted, fontSize: 15, height: 1.6),
              ),
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              ScriptText('$wordCount 字', style: TextStyle(fontSize: 12.5, color: pal.muted)),
              const Spacer(),
              filledButton('模板', _pickTemplate, ghost: true),
              const SizedBox(width: 8),
              filledButton('＋ 添加图片', _pickPhotos, ghost: true),
            ],
          ),
          AnimatedSize(
            duration: kMid,
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: images.isEmpty
                ? const SizedBox(width: double.infinity)
                : Padding(
                    padding: const EdgeInsets.only(top: 12),
                    child: Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (var i = 0; i < images.length; i++)
                          // 每张照片以路径为 key：新增的照片从小到大缩放淡入，其余照片平滑让位
                          TweenAnimationBuilder<double>(
                            key: ValueKey(images[i]),
                            tween: Tween(begin: 0.0, end: 1.0),
                            duration: kMid,
                            curve: Curves.easeOutBack,
                            builder: (ctx, t, child) => Opacity(
                              opacity: t.clamp(0.0, 1.0),
                              child: Transform.scale(scale: 0.6 + 0.4 * t, child: child),
                            ),
                            child: Stack(
                              children: [
                                SizedBox(width: 96, height: 96, child: diaryImage(images[i], height: 96, radius: 12)),
                                _removeBadge(() => _removeImage(i)),
                              ],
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

  /// 写笔记单个段落：文字框，或一张可删除的照片
  Widget _noteBlockView(int idx) {
    final b = blocks[idx];
    if (b.isImage) {
      final k = b.imageIndex!;
      if (k >= images.length) return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Stack(
          children: [
            diaryImage(images[k], height: 200, radius: 14),
            _removeBadge(() => _removeImage(k), right: 6, top: 6),
          ],
        ),
      );
    }
    return TextField(
      controller: b.ctrl,
      focusNode: b.focus,
      minLines: 1,
      maxLines: null,
      onChanged: (v) => _onNoteTextChanged(b, v),
      onTap: () {
        _focusedBlock = b;
        _revealCaret(b);
      },
      style: bodyStyle(size: 16.5),
      decoration: InputDecoration(
        isCollapsed: true,
        border: InputBorder.none,
        hintText: idx == 0 && b.plain.isEmpty ? '写点什么…文字和图片可以交替穿插' : null,
        hintStyle: TextStyle(color: pal.muted, fontSize: 15, height: 1.6),
        contentPadding: const EdgeInsets.symmetric(vertical: 6),
      ),
    );
  }

  /// 写笔记：文字段与照片段按顺序排列，可以图文交错
  Widget _noteCard() {
    final wordCount = _noteText().replaceAll(RegExp(r'\s'), '').runes.length;
    final enter = _enterPending;
    if (enter) {
      _enterPending = false;
      _playNoteEnter();
    }
    return cardBox(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _dateRow(),
          const SizedBox(height: 12),
          AnimatedList(
            key: _listKey,
            initialItemCount: enter ? 0 : blocks.length,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemBuilder: (ctx, i, anim) => _sizeFade(anim, _noteBlockView(i)),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              ScriptText('$wordCount 字', style: TextStyle(fontSize: 12.5, color: pal.muted)),
              const Spacer(),
              filledButton('＋ 图片', _pickPhotos, ghost: true),
            ],
          ),
        ],
      ),
    );
  }

  /// 心情、天气（仅日记）、分类、标签、收藏
  Widget _metaCard() => cardBox(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!isNote) ...[
              _title('此刻心情'),
              _choices([for (final m in moods) choiceChip(m.label, mood == m.id, () => setState(() => mood = m.id), icon: m.icon)], 3),
              const SizedBox(height: 18),
              _title('今日天气'),
              _choices([for (final w in weathers) choiceChip(w.label, weather == w.id, () => setState(() => weather = w.id), icon: w.icon)], 3),
              const SizedBox(height: 18),
            ],
            _title('分类与标签'),
            _choices([for (final c in widget.store.data.categories) choiceChip(c, category == c, () => setState(() => category = c))], 4),
            const SizedBox(height: 12),
            Container(
              decoration: _boxDeco,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
              child: TextField(
                controller: tags,
                style: TextStyle(fontSize: 14, color: pal.ink),
                decoration: InputDecoration(
                  border: InputBorder.none,
                  hintText: '标签，用空格分开（如：散步 晚风）',
                  hintStyle: TextStyle(fontSize: 14, color: pal.muted),
                  contentPadding: const EdgeInsets.symmetric(vertical: 12),
                ),
              ),
            ),
            const SizedBox(height: 14),
            GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => setState(() => favorite = !favorite),
              child: Row(
                children: [
                  Icon(favorite ? Icons.star_rounded : Icons.star_outline_rounded, color: const Color(0xFFF1A80B), size: 22),
                  const SizedBox(width: 8),
                  Expanded(child: ScriptText(isNote ? '收藏这篇笔记' : '收藏这篇日记', style: TextStyle(fontSize: 14.5, color: pal.ink))),
                  ShuyiSwitch(value: favorite, onChanged: (v) => setState(() => favorite = v)),
                ],
              ),
            ),
          ],
        ),
      );

  @override
  Widget build(BuildContext context) {
    // Scaffold 提供 Material 祖先（去掉文字下划线警告）并处理顶部安全区
    // 电脑版快捷键：Ctrl+S 保存（文本框获得焦点时也生效）
    return CallbackShortcuts(
      bindings: <ShortcutActivator, VoidCallback>{
        const SingleActivator(LogicalKeyboardKey.keyS, control: true): _save,
      },
      child: Scaffold(
        backgroundColor: pal.bg,
        body: SafeArea(
          bottom: false,
          child: Column(
            children: [
              topBar(
                title: isNew ? '记录' : (isNote ? '编辑笔记' : '编辑日记'),
                back: true,
                onBack: () => Navigator.maybePop(context),
                actions: [
                  GestureDetector(
                    onTap: _save,
                    behavior: HitTestBehavior.opaque,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      child: Row(children: [
                        Icon(Icons.check_rounded, color: pal.deep, size: 20),
                        const SizedBox(width: 4),
                        ScriptText('保存', style: TextStyle(color: pal.deep, fontSize: 15, fontWeight: FontWeight.w700)),
                      ]),
                    ),
                  ),
                ],
              ),
              // 新建时可在"写日记 / 写笔记"之间切换；编辑已有记录时类型固定
              if (isNew)
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                  child: segmented(const ['写日记', '写笔记'], isNote ? 1 : 0, (i) => _switchKind(i == 1 ? 'note' : 'diary')),
                ),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 40),
                  children: [
                    AnimatedSize(
                      duration: kMid,
                      curve: Curves.easeOutCubic,
                      alignment: Alignment.topCenter,
                      child: _kindSwitcher(isNote ? _noteCard() : _diaryCard()),
                    ),
                    const SizedBox(height: 14),
                    _metaCard(),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 日记详情：完整正文、配图、信息底栏
class DetailPage extends StatefulWidget {
  const DetailPage({super.key, required this.store, required this.changed, required this.id});

  final Store store;
  final VoidCallback changed;
  final String id;

  @override
  State<DetailPage> createState() => _DetailPageState();
}

class _DetailPageState extends State<DetailPage> {
  Diary? get _d {
    for (final d in widget.store.data.diaries) {
      if (d.id == widget.id) return d;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    if (d == null) {
      return Scaffold(backgroundColor: pal.bg, body: SafeArea(child: Column(children: [topBar(title: '日记', back: true, onBack: () => Navigator.pop(context)), Expanded(child: emptyState('fallen-leaf', '这篇日记已不在了', '也许它已经被删除'))])));
    }
    final m = moodOf(d.mood);
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(
              title: d.kind == 'note' ? '笔记详情' : '日记详情',
              back: true,
              onBack: () => Navigator.pop(context),
              actions: [
                iconTap(d.favorite ? Icons.star_rounded : Icons.star_outline_rounded, () {
                  d.favorite = !d.favorite;
                  d.updatedAt = DateTime.now().millisecondsSinceEpoch;
                  widget.changed();
                  setState(() {});
                }, color: const Color(0xFFF1A80B)),
                iconTap(Icons.edit_outlined, () async {
                  await Navigator.push(context, slideRoute(EditorPage(store: widget.store, changed: widget.changed, diary: d)));
                  if (mounted) setState(() {});
                }),
                iconTap(Icons.delete_outline, () async {
                  final ok = await confirmDialog(context, '撕下这页？', '删除后往日的回忆将彻底消散，确定吗？');
                  if (!ok) return;
                  widget.store.data.diaries.removeWhere((x) => x.id == d.id);
                  widget.changed();
                  if (mounted) Navigator.pop(context);
                }),
              ],
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
                children: [
                  cardBox(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        ScriptText(cnDate(d.date), style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: pal.ink)),
                        const SizedBox(height: 10),
                        Row(children: [moodBadge(d.mood), const SizedBox(width: 8), weatherTag(d.weather), const SizedBox(width: 8), softPill(d.category), const SizedBox(width: 8), ScriptText(m.label, style: TextStyle(fontSize: 12, color: pal.muted))]),
                        const SizedBox(height: 16),
                        if (d.kind == 'note' && d.blocks.isNotEmpty) ...[
                          // 笔记：按段落顺序显示，文字与照片交错
                          for (final b in d.blocks)
                            if (b['t'] == 'i') ...[
                              if ((b['i'] as num).toInt() < d.images.length) ...[
                                const SizedBox(height: 14),
                                diaryImage(d.images[(b['i'] as num).toInt()], height: 240, radius: 16),
                              ],
                            ] else ...[
                              const SizedBox(height: 10),
                              ScriptText('${b['v'] ?? ''}', style: bodyStyle(size: 16, height: 1.75)),
                            ],
                        ] else ...[
                          ScriptText(d.content, style: bodyStyle(size: 16, height: 1.75)),
                          for (final img in d.images) ...[
                            const SizedBox(height: 14),
                            diaryImage(img, height: 240, radius: 16),
                          ],
                        ],
                        if (d.tags.isNotEmpty) ...[
                          const SizedBox(height: 14),
                          Wrap(spacing: 6, runSpacing: 6, children: [for (final t in d.tags) softPill('#$t')]),
                        ],
                        const SizedBox(height: 16),
                        Container(height: 1, color: pal.soft),
                        const SizedBox(height: 10),
                        ScriptText('记于 ${d.time.isEmpty ? '' : d.time} · 约 ${d.charCount} 字', style: TextStyle(fontSize: 12.5, color: pal.muted)),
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
