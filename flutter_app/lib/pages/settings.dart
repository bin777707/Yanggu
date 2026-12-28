import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../crypto.dart';
import '../reminder.dart';
import '../orientation.dart';
import '../window_keeper.dart';
import '../models.dart';
import '../store.dart';
import '../theme.dart';
import '../ui.dart';
import '../widgets.dart';

/// 设定：外观、字体（含导入）、数据备份与恢复、可选的 WebDAV 同步、关于
class SettingsPage extends StatefulWidget {
  const SettingsPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends State<SettingsPage> {
  late final TextEditingController url;
  late final TextEditingController user;
  late final TextEditingController pass;
  bool busy = false;
  double? _progress; // null 为不确定进度
  String _progressLabel = '';

  void _report(double? p, String label) {
    if (mounted) setState(() {
      _progress = p;
      _progressLabel = label;
    });
  }

  @override
  void initState() {
    super.initState();
    final s = widget.store.data.settings;
    url = TextEditingController(text: s.webdavUrl);
    user = TextEditingController(text: s.webdavUser);
    pass = TextEditingController(text: s.webdavPass);
  }

  @override
  void dispose() {
    url.dispose();
    user.dispose();
    pass.dispose();
    super.dispose();
  }

  String _stamp() {
    final d = DateTime.now();
    return '${d.year}${two(d.month)}${two(d.day)}-${two(d.hour)}${two(d.minute)}';
  }

  // ---------- 字体 ----------

  /// 支持一次导入多个字体；导入后中文槽位自动使用最后一个成功导入的字体
  Future<void> _importFont() async {
    final result = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['ttf', 'otf'], allowMultiple: true);
    final files = (result?.files ?? []).where((f) => f.path != null).toList();
    if (files.isEmpty) return;
    setState(() => busy = true);
    var ok = 0;
    String? lastId;
    try {
      for (final f in files) {
        try {
          final entry = await widget.store.importFont(f.path!, f.name);
          lastId = entry.id;
          ok++;
        } catch (_) {}
      }
      if (lastId != null) widget.store.data.settings.font = 'custom:$lastId';
      widget.changed();
      if (mounted) {
        toast(context, ok == files.length ? '已导入 $ok 个字体' : '已导入 $ok 个，${files.length - ok} 个无效（请选择 ttf/otf 文件）');
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _setFont(VoidCallback change) {
    change();
    widget.changed();
  }

  /// 图标设置变更：保存后由 changed() 同步到桌面图标（退出应用后切换）
  void _setIcon(VoidCallback change) {
    change();
    widget.changed();
  }

  /// 切换屏幕方向；电脑版同时切换到该方向上次的窗口大小
  void _setOrientation(String mode) {
    _setIcon(() => widget.store.data.settings.orientation = mode);
    final keeper = gWindowKeeper;
    if (keeper != null && mode != 'auto') keeper.switchTo(mode);
  }

  Future<void> _resetWindow() async {
    final keeper = gWindowKeeper;
    if (keeper == null) {
      toast(context, '当前无法调整窗口');
      return;
    }
    await keeper.resetToDefault();
    widget.changed();
    if (mounted) toast(context, '已复原默认比例');
  }

  Future<void> _removeFont(FontEntry f) async {
    final ok = await confirmDialog(context, '删除字体', '删除「${f.label}」？正在使用它的位置会恢复为默认字体。');
    if (!ok) return;
    await widget.store.removeFont(f.id);
    widget.changed();
  }

  Widget _fontSlot(String title, String hint, List<Widget> chips) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              ScriptText(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: pal.ink)),
              const SizedBox(width: 8),
              Expanded(child: Text(hint, style: TextStyle(fontSize: 11.5, color: pal.muted))),
            ],
          ),
          const SizedBox(height: 8),
          gridChips(chips, 3),
        ],
      );

  // ---------- 备份 ----------

  /// 统一执行：忙碌状态 + 错误提示（FormatException 直接显示其中文说明）
  Future<void> _run(Future<void> Function() task) async {
    if (busy) return;
    setState(() {
      busy = true;
      _progress = null;
      _progressLabel = '准备中…';
    });
    // 先让进度浮层画出来，再开始任何工作
    await Future<void>.delayed(const Duration(milliseconds: 30));
    try {
      await task();
    } catch (e) {
      if (mounted) toast(context, e is FormatException ? e.message : '操作失败：$e');
    } finally {
      if (mounted) setState(() {
        busy = false;
        _progress = null;
        _progressLabel = '';
      });
    }
  }

  /// 存储占用：查看各类占用，确认后整理（合并重复照片、删除无引用照片、清缓存）
  Future<void> _storage() async {
    final u = await widget.store.storageUsage();
    String mb(int b) => '${(b / 1048576).toStringAsFixed(1)} MB';
    if (!mounted) return;
    final ok = await confirmDialog(
      context,
      '存储占用',
      '照片 ${mb(u['media']!)}\n字体 ${mb(u['fonts']!)}\n数据文件 ${mb(u['data']!)}\n缓存 ${mb(u['temp']!)}\n\n确定后会压缩过大的照片、合并重复照片、删除没有被日记或胶囊引用的照片，并清空缓存。',
    );
    if (!ok) return;
    late int freed;
    await _run(() async {
      _report(null, '正在整理照片…');
      freed = await widget.store.cleanupStorage();
      if (mounted) toast(context, '已整理，释放 ${mb(freed)}');
    });
  }

  Future<void> _saveBytes(String fileName, List<String> exts, Uint8List bytes, String done) async {
    _report(1, '请选择保存位置');
    final path = await FilePicker.platform.saveFile(
      dialogTitle: '选择保存位置',
      fileName: fileName,
      type: FileType.custom,
      allowedExtensions: exts,
      bytes: bytes,
    );
    // 桌面端（Windows/macOS/Linux）saveFile 只返回路径，不写入 bytes，需要自行写文件；移动端已由插件写入
    final desktop = defaultTargetPlatform == TargetPlatform.windows ||
        defaultTargetPlatform == TargetPlatform.macOS ||
        defaultTargetPlatform == TargetPlatform.linux;
    if (path != null && desktop) {
      await File(path).writeAsBytes(bytes, flush: true);
    }
    await widget.store.purgeTemp();
    if (mounted) toast(context, path == null ? '已取消导出' : done);
  }

  /// 加密压缩包：照片与数据一起打包，整体加密
  Future<void> _exportZip() async {
    final pw = await askPassword(context, '设置备份密码', confirm: true, hint: '备份包含照片，将整体加密为一个压缩包。密码无法找回，请牢记。');
    if (pw == null) return;
    await _run(() async {
      final bytes = await widget.store.buildEncryptedZip(pw, onProgress: _report);
      await _saveBytes('shuyi-backup-${_stamp()}.syb', ['syb'], bytes, '已保存加密压缩包');
    });
  }

  /// 加密 JSON：内容不可直接阅读
  Future<void> _exportJsonEncrypted() async {
    final pw = await askPassword(context, '设置备份密码', confirm: true, hint: '导出的 JSON 会整体加密，无法直接阅读。密码无法找回，请牢记。');
    if (pw == null) return;
    await _run(() async {
      final bytes = await widget.store.buildJsonBytes(password: pw, onProgress: _report);
      await _saveBytes('shuyi-json-encrypted-${_stamp()}.syb', ['syb'], bytes, '已保存加密 JSON');
    });
  }

  /// 明文 JSON：仅在用户明确确认后导出
  Future<void> _exportJsonPlain() async {
    final ok = await confirmDialog(context, '导出明文 JSON', '明文文件任何人打开都能读到你的日记内容。确定导出吗？');
    if (!ok) return;
    await _run(() async {
      final bytes = await widget.store.buildJsonBytes(onProgress: _report);
      await _saveBytes('shuyi-backup-${_stamp()}.json', ['json'], bytes, '已保存明文 JSON');
    });
  }

  Future<void> _exportMarkdown() async {
    await _run(() async {
      final bytes = Uint8List.fromList(utf8.encode(widget.store.buildMarkdown()));
      await _saveBytes('shuyi-diary-${_stamp()}.md', ['md'], bytes, '已保存 Markdown');
    });
  }

  /// 导入：自动识别加密压缩包 / 加密 JSON / 明文 JSON
  Future<void> _importBackup() async {
    final result = await FilePicker.platform.pickFiles(type: FileType.any, withData: true);
    final file = result?.files.single;
    if (file == null) return;
    final bytes = file.bytes ?? (file.path != null ? await _readPath(file.path!) : null);
    if (bytes == null) {
      if (mounted) toast(context, '无法读取所选文件');
      return;
    }
    String? pw;
    if (isSealed(bytes)) {
      pw = await askPassword(context, '输入备份密码', hint: '这个备份已加密，请输入导出时设置的密码。');
      if (pw == null) return;
    }
    await _run(() async {
      final n = await widget.store.restorePackage(bytes, password: pw, onProgress: _report);
      widget.changed();
      if (mounted) toast(context, '已恢复备份，共 $n 篇日记');
    });
  }

  Future<Uint8List?> _readPath(String path) async {
    try {
      return await File(path).readAsBytes();
    } catch (_) {
      return null;
    }
  }

  // ---------- WebDAV（可选） ----------

  void _saveSync() {
    final s = widget.store.data.settings;
    s.webdavUrl = url.text.trim();
    s.webdavUser = user.text.trim();
    s.webdavPass = pass.text;
    widget.changed();
  }

  String get _fileUrl {
    final base = url.text.trim();
    return base.endsWith('/') ? '${base}shuyi-journal.syb' : '$base/shuyi-journal.syb';
  }

  Map<String, String> get _headers {
    final token = base64Encode(utf8.encode('${user.text.trim()}:${pass.text}'));
    return {'Authorization': 'Basic $token', 'Content-Type': 'application/octet-stream'};
  }

  /// 云端文件始终加密（与加密 JSON 同格式），服务商无法直接读取内容
  Future<void> _upload() async {
    if (url.text.trim().isEmpty) {
      toast(context, '请先填写 WebDAV 地址');
      return;
    }
    _saveSync();
    final pw = await askPassword(context, '设置云端备份密码', confirm: true, hint: '数据会加密后再上传，云端无法直接读取。密码无法找回，请牢记。');
    if (pw == null) return;
    await _run(() async {
      final body = await widget.store.buildJsonBytes(password: pw);
      final resp = await http.put(Uri.parse(_fileUrl), headers: _headers, body: body).timeout(const Duration(seconds: 60));
      if (!mounted) return;
      toast(context, resp.statusCode >= 200 && resp.statusCode < 300 ? '已加密备份到你的 WebDAV' : '上传失败：HTTP ${resp.statusCode}');
    });
  }

  Future<void> _download() async {
    if (url.text.trim().isEmpty) {
      toast(context, '请先填写 WebDAV 地址');
      return;
    }
    _saveSync();
    final pw = await askPassword(context, '输入云端备份密码', hint: '请输入上传时设置的密码。');
    if (pw == null) return;
    await _run(() async {
      final resp = await http.get(Uri.parse(_fileUrl), headers: _headers).timeout(const Duration(seconds: 60));
      if (!mounted) return;
      if (resp.statusCode == 404) {
        toast(context, '云端还没有备份');
      } else if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final n = await widget.store.restorePackage(resp.bodyBytes, password: pw, onProgress: _report);
        widget.changed();
        if (mounted) toast(context, '已合并云端数据（$n 篇日记）');
      } else {
        toast(context, '下载失败：HTTP ${resp.statusCode}');
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        _page(context),
        if (busy) _busyOverlay(),
      ],
    );
  }

  /// 忙碌时的全屏进度浮层：立即出现，阻止误操作；有进度时显示百分比
  Widget _busyOverlay() {
    final pct = _progress == null ? null : '${(_progress! * 100).clamp(0, 100).round()}%';
    return Positioned.fill(
      child: AbsorbPointer(
        child: Container(
          color: const Color(0x66000000),
          alignment: Alignment.center,
          child: Container(
            width: 290,
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 18),
            decoration: BoxDecoration(color: pal.card, borderRadius: BorderRadius.circular(16)),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(child: ScriptText(_progressLabel, style: TextStyle(fontSize: 13.5, color: pal.ink, height: 1.4))),
                    if (pct != null) Text(pct, style: TextStyle(fontSize: 12.5, color: pal.muted)),
                  ],
                ),
                const SizedBox(height: 12),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(value: _progress, minHeight: 6, color: pal.primary, backgroundColor: pal.soft),
                ),
                const SizedBox(height: 10),
                ScriptText('处理期间请勿关闭应用', style: TextStyle(fontSize: 11.5, color: pal.muted)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _page(BuildContext context) {
    final s = widget.store.data.settings;
    return Container(
      color: pal.bg,
      child: Column(
        children: [
          topBar(title: '设定'),
          Expanded(
            child: ListView(
              padding: barSpace(context),
              children: [
                _section('外观'),
                cardBox(
                  child: Column(
                    children: [
                      PaletteCollapsible(
                        selected: s.theme,
                        onPick: (p) {
                          s.theme = p.id;
                          widget.changed();
                        },
                      ),
                      const SizedBox(height: 4),
                      PressScale(
                        onTap: () => _setIcon(() => s.pureBlack = !s.pureBlack),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          child: Row(
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    ScriptText('纯黑模式', style: TextStyle(fontSize: 15, color: pal.ink)),
                                    const SizedBox(height: 2),
                                    ScriptText('深色配色的背景改为纯黑，适合 AMOLED 屏幕省电。与配色无关，可随时开关',
                                        style: TextStyle(fontSize: 12, color: pal.muted, height: 1.4)),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 12),
                              ShuyiSwitch(value: s.pureBlack, onChanged: (v) => _setIcon(() => s.pureBlack = v)),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 4),
                      _fontSlot('屏幕方向', '横屏、竖屏锁定；跟随则由设备传感器决定', [
                        choiceChip('跟随', s.orientation == 'auto', () => _setOrientation('auto')),
                        choiceChip('横屏', s.orientation == 'landscape', () => _setOrientation('landscape')),
                        choiceChip('竖屏', s.orientation == 'portrait', () => _setOrientation('portrait')),
                      ]),
                      const SizedBox(height: 12),
                      _fontSlot('横屏侧栏位置', '横屏时底栏竖排在左侧或右侧', [
                        choiceChip('左侧', !s.sideBarOnRight, () => _setIcon(() => s.sideBarOnRight = false)),
                        choiceChip('右侧', s.sideBarOnRight, () => _setIcon(() => s.sideBarOnRight = true)),
                      ]),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _section('应用图标'),
                cardBox(
                  child: Column(
                    children: [
                      _fontSlot('图标背景', '白、黑或跟随系统明暗', [
                        choiceChip('跟随系统', s.iconBackground == 'system', () => _setIcon(() => s.iconBackground = 'system')),
                        choiceChip('白色', s.iconBackground == 'white', () => _setIcon(() => s.iconBackground = 'white')),
                        choiceChip('黑色', s.iconBackground == 'black', () => _setIcon(() => s.iconBackground = 'black')),
                      ]),
                      const SizedBox(height: 12),
                      _row(
                        s.iconLocked ? '图标已锁定（点击解锁）' : '锁定图标',
                        s.iconLocked ? '图标保持当前样式，不随主题或系统变化' : '锁定后图标保持当前样式，不随主题或系统变化',
                        () => _setIcon(() => s.iconLocked = !s.iconLocked),
                      ),
                      ScriptText(
                        '新芽图标颜色跟随主题强调色。更改后，退出应用时生效，桌面刷新可能需要数秒。',
                        style: TextStyle(fontSize: 12, color: pal.muted, height: 1.4),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _section('字体'),
                cardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(color: pal.bg, borderRadius: BorderRadius.circular(14)),
                        child: ScriptText('提笔留念 2026，慢慢记下生活里的小温柔。', style: bodyStyle(size: 17, height: 1.6)),
                      ),
                      const SizedBox(height: 14),
                      _fontSlot('中文', '正文与标点', [
                        for (final f in fontOptions)
                          choiceChip(f[1], s.font == f[0], () => _setFont(() => s.font = f[0])),
                        for (final f in s.fonts)
                          choiceChip(f.label, s.font == 'custom:${f.id}', () => _setFont(() => s.font = 'custom:${f.id}'), iconData: Icons.font_download_outlined),
                      ]),
                      const SizedBox(height: 14),
                      _fontSlot('英文字母', '不设置则跟随中文', [
                        choiceChip('跟随中文', s.latinFont.isEmpty, () => _setFont(() => s.latinFont = '')),
                        for (final f in fontOptions.where((f) => f[0] != 'system'))
                          choiceChip(f[1], s.latinFont == f[0], () => _setFont(() => s.latinFont = f[0])),
                        for (final f in s.fonts)
                          choiceChip(f.label, s.latinFont == 'custom:${f.id}', () => _setFont(() => s.latinFont = 'custom:${f.id}')),
                      ]),
                      const SizedBox(height: 14),
                      _fontSlot('数字', '不设置则跟随英文', [
                        choiceChip('跟随英文', s.digitFont.isEmpty, () => _setFont(() => s.digitFont = '')),
                        for (final f in fontOptions.where((f) => f[0] != 'system'))
                          choiceChip(f[1], s.digitFont == f[0], () => _setFont(() => s.digitFont = f[0])),
                        for (final f in s.fonts)
                          choiceChip(f.label, s.digitFont == 'custom:${f.id}', () => _setFont(() => s.digitFont = 'custom:${f.id}')),
                      ]),
                      const SizedBox(height: 14),
                      PressScale(
                        onTap: () {
                          if (!busy) _importFont();
                        },
                        child: Container(
                          width: double.infinity,
                          alignment: Alignment.center,
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(14)),
                          child: Text('导入字体（可多选 ttf / otf）', maxLines: 1, softWrap: false, style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: pal.deep)),
                        ),
                      ),
                      if (s.fonts.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        for (final f in s.fonts)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 4),
                            child: Row(
                              children: [
                                Icon(Icons.text_fields_rounded, size: 18, color: pal.muted),
                                const SizedBox(width: 8),
                                Expanded(child: ScriptText(f.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, color: pal.ink))),
                                iconTap(Icons.delete_outline_rounded, () => _removeFont(f), size: 20, color: pal.muted),
                              ],
                            ),
                          ),
                      ],
                      const SizedBox(height: 8),
                      Text('可以为中文、英文字母、数字分别指定字体。导入的字体保存在本机，不随备份迁移。', style: TextStyle(fontSize: 12, color: pal.muted, height: 1.5)),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _section('提醒'),
                _reminderCard(s),
                const SizedBox(height: 14),
                _section('数据备份'),
                cardBox(
                  child: Column(
                    children: [
                      _row('存储占用', '查看照片、字体、数据与缓存各占多少，并可整理重复或无用的文件', busy ? null : _storage),
                      _row('加密压缩包（推荐）', '日记、胶囊、树洞、心愿与全部照片，整体加密为一个 .syb 文件', busy ? null : _exportZip),
                      _row('加密 JSON', '数据结构完整，但整体加密，无法直接阅读', busy ? null : _exportJsonEncrypted),
                      _row('明文 JSON', '不加密，任何人打开都能读到内容，请谨慎保存', busy ? null : _exportJsonPlain),
                      _row('导出为 Markdown', '按日期、月份分段排版的可读文本，不加密', busy ? null : _exportMarkdown),
                      _row('导入备份', '选择 .syb 或 .json 备份，加密的会先询问密码；与现有数据合并', busy ? null : _importBackup),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _section('云端同步（可选，WebDAV）'),
                cardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ScriptText('只会访问你自己填写的地址，上传前会加密；不填写则完全离线使用。', style: TextStyle(fontSize: 12.5, color: pal.muted, height: 1.5)),
                      const SizedBox(height: 10),
                      _field(url, 'WebDAV 地址（如 https://dav.example.com/shuyi/）'),
                      const SizedBox(height: 8),
                      _field(user, '用户名'),
                      const SizedBox(height: 8),
                      _field(pass, '密码', obscure: true),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(child: filledButton(busy ? '处理中…' : '上传备份', () {
                            if (!busy) _upload();
                          })),
                          const SizedBox(width: 10),
                          Expanded(child: filledButton('合并云端', () {
                            if (!busy) _download();
                          }, ghost: true)),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                if (WindowKeeper.supported) ...[
                  _section('窗口'),
                  cardBox(
                    child: _row('一键复原默认比例', '竖屏 9:16、横屏 16:9，并回到屏幕中央。手动调整后的大小与位置会自动记住', () => _resetWindow()),
                  ),
                  const SizedBox(height: 14),
                  _section('键盘与鼠标'),
                  cardBox(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        for (final line in const [
                          ['← →', '日历翻月；时光页切换时光足迹 / 日记卡片'],
                          ['鼠标侧键', '后退 / 前进，同 ← →'],
                          ['按住拖动', '列表与卡片可用鼠标拖动，左右滑动同触屏'],
                          ['Ctrl + 1 ~ 4', '切换四个标签'],
                          ['Ctrl + Tab', '下一个标签（加 Shift 为上一个）'],
                          ['Ctrl + N / F', '新建日记 / 搜索'],
                          ['Ctrl + ,', '打开设定'],
                          ['Esc', '返回上一页'],
                        ])
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                SizedBox(width: 130, child: ScriptText(line[0], style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: pal.ink))),
                                Expanded(child: ScriptText(line[1], style: TextStyle(fontSize: 13, color: pal.muted))),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                ],
                _section('关于'),
                cardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [const AppMark(size: 24), const SizedBox(width: 8), ScriptText('书忆', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: pal.ink))]),
                      const SizedBox(height: 4),
                      ScriptText('提笔留念', style: TextStyle(fontSize: 14, color: pal.muted)),
                      const SizedBox(height: 14),
                      for (final line in const [
                        ['日记', '时光足迹与日记卡片两种视图，日历按月浏览，支持全文搜索、照片、标签与收藏。'],
                        ['日记模板', '八款模板（今日三件小事、感恩记录、睡前复盘等），一键套用后随意修改。'],
                        ['情绪温度计', '按本周、本月、本年查看情绪分布与波动，给出温和建议，并可只看让你开心的事。'],
                        ['时光胶囊', '把文字与照片封存到约定的日子，到期后再打开。'],
                        ['心愿清单', '记下想做的小事，一项项完成。每天的一句话也在书包里等你。'],
                        ['树洞小屋', '标题可见，正文需要密码才能查看。'],
                        ['外观与字体', '多套配色；中文、英文、数字可分别选择字体。'],
                        ['备份', '加密压缩包、加密 JSON、Markdown 导出，可选 WebDAV 加密同步。'],
                      ])
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              SizedBox(width: 92, child: ScriptText(line[0], style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: pal.ink))),
                              Expanded(child: ScriptText(line[1], style: TextStyle(fontSize: 13, color: pal.muted, height: 1.5))),
                            ],
                          ),
                        ),
                      const SizedBox(height: 6),
                      ScriptText(
                        '隐私：所有数据只保存在这台设备的应用私有目录中。书忆没有账号、没有云端服务，也不做统计上报。WebDAV 同步是可选的，只访问你自己填写的地址。',
                        style: TextStyle(fontSize: 13, color: pal.ink, height: 1.6),
                      ),
                      const SizedBox(height: 8),
                      Text('版本 3.3.0 · 表情图标为 Microsoft Fluent Emoji（MIT）', style: TextStyle(fontSize: 12, color: pal.muted)),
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

  /// 写日记提醒：开关 + 时间
  Future<void> _reminderSet(bool on) async {
    final s = widget.store.data.settings;
    if (on && !(await DiaryReminder.requestPermission())) {
      if (mounted) await _tipDialog('没有通知权限，无法发出提醒。请在系统设置中允许书忆发送通知。');
      return;
    }
    s.diaryReminderOn = on;
    widget.changed();
    await DiaryReminder.apply(s);
  }

  Future<void> _reminderTime() async {
    final s = widget.store.data.settings;
    final p = DiaryReminder.parseHm(s.diaryReminderTime);
    final t = await showTimePicker(context: context, initialTime: TimeOfDay(hour: p.$1, minute: p.$2));
    if (t == null) return;
    s.diaryReminderTime = '${two(t.hour)}:${two(t.minute)}';
    widget.changed();
    if (s.diaryReminderOn) await DiaryReminder.apply(s);
  }

  Future<void> _tipDialog(String msg) => showDialog<void>(
        context: context,
        builder: (c) => AlertDialog(
          backgroundColor: pal.bg,
          content: ScriptText(msg, style: TextStyle(color: pal.ink, height: 1.5)),
          actions: [TextButton(onPressed: () => Navigator.pop(c), child: ScriptText('好', style: TextStyle(color: pal.primary)))],
        ),
      );

  Widget _reminderCard(Settings s) => cardBox(
        child: Column(
          children: [
            PressScale(
              onTap: () => _reminderSet(!s.diaryReminderOn),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 10),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          ScriptText('写日记提醒', style: TextStyle(fontSize: 15, color: pal.ink)),
                          const SizedBox(height: 2),
                          ScriptText(
                              Platform.isAndroid
                                  ? '到点发出通知。点开通知，回看上次这个时间前后写下的内容'
                                  : '到点时窗口会自动弹到前台并显示回顾。电脑版需要保持应用在运行',
                              style: TextStyle(fontSize: 12, color: pal.muted, height: 1.4)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 12),
                    ShuyiSwitch(value: s.diaryReminderOn, onChanged: (v) => _reminderSet(v)),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 4),
            _row('提醒时间', s.diaryReminderTime, _reminderTime),
          ],
        ),
      );

  Widget _section(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 4, 0, 8),
        child: ScriptText(t, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: pal.ink)),
      );

  Widget _row(String title, String sub, VoidCallback? onTap) => PressScale(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ScriptText(title, style: TextStyle(fontSize: 15, color: pal.ink)),
                    const SizedBox(height: 2),
                    ScriptText(sub, style: TextStyle(fontSize: 12, color: pal.muted, height: 1.4)),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, color: pal.muted),
            ],
          ),
        ),
      );

  Widget _field(TextEditingController c, String hint, {bool obscure = false}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 14),
        decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(13)),
        child: TextField(
          controller: c,
          obscureText: obscure,
          style: TextStyle(fontSize: 14, color: pal.ink),
          decoration: InputDecoration(border: InputBorder.none, hintText: hint, hintStyle: TextStyle(fontSize: 13, color: pal.muted)),
        ),
      );
}
