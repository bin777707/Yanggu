import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../crypto.dart';
import '../models.dart';
import '../store.dart';
import '../theme.dart';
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

  Future<void> _importFont() async {
    final result = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['ttf', 'otf']);
    final path = result?.files.single.path;
    if (path == null) return;
    final name = result!.files.single.name;
    setState(() => busy = true);
    try {
      await widget.store.importFont(path, name);
      widget.store.data.settings.font = 'custom';
      widget.changed();
      if (mounted) toast(context, '已导入字体：$name');
    } catch (e) {
      if (mounted) toast(context, '字体导入失败，请选择有效的 ttf/otf 文件');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  // ---------- 备份 ----------

  /// 统一执行：忙碌状态 + 错误提示（FormatException 直接显示其中文说明）
  Future<void> _run(Future<void> Function() task) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await task();
    } catch (e) {
      if (mounted) toast(context, e is FormatException ? e.message : '操作失败：$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _saveBytes(String fileName, List<String> exts, Uint8List bytes, String done) async {
    final path = await FilePicker.platform.saveFile(
      dialogTitle: '选择保存位置',
      fileName: fileName,
      type: FileType.custom,
      allowedExtensions: exts,
      bytes: bytes,
    );
    if (mounted) toast(context, path == null ? '已取消导出' : done);
  }

  /// 加密压缩包：照片与数据一起打包，整体加密
  Future<void> _exportZip() async {
    final pw = await askPassword(context, '设置备份密码', confirm: true, hint: '备份包含照片，将整体加密为一个压缩包。密码无法找回，请牢记。');
    if (pw == null) return;
    await _run(() async {
      final bytes = await widget.store.buildEncryptedZip(pw);
      await _saveBytes('shuyi-backup-${_stamp()}.syb', ['syb'], bytes, '已保存加密压缩包');
    });
  }

  /// 加密 JSON：内容不可直接阅读
  Future<void> _exportJsonEncrypted() async {
    final pw = await askPassword(context, '设置备份密码', confirm: true, hint: '导出的 JSON 会整体加密，无法直接阅读。密码无法找回，请牢记。');
    if (pw == null) return;
    await _run(() async {
      final bytes = await widget.store.buildJsonBytes(password: pw);
      await _saveBytes('shuyi-json-encrypted-${_stamp()}.syb', ['syb'], bytes, '已保存加密 JSON');
    });
  }

  /// 明文 JSON：仅在用户明确确认后导出
  Future<void> _exportJsonPlain() async {
    final ok = await confirmDialog(context, '导出明文 JSON', '明文文件任何人打开都能读到你的日记内容。确定导出吗？');
    if (!ok) return;
    await _run(() async {
      final bytes = await widget.store.buildJsonBytes();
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
      final n = await widget.store.restorePackage(bytes, password: pw);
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
        final n = await widget.store.restorePackage(resp.bodyBytes, password: pw);
        widget.changed();
        if (mounted) toast(context, '已合并云端数据（$n 篇日记）');
      } else {
        toast(context, '下载失败：HTTP ${resp.statusCode}');
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.store.data.settings;
    final hasCustom = s.customFontFamily != null;
    return Container(
      color: pal.bg,
      child: Column(
        children: [
          topBar(title: '设定'),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 28),
              children: [
                _section('外观'),
                cardBox(
                  child: Column(
                    children: [
                      for (final p in palettes.values)
                        PressScale(
                          onTap: () {
                            s.theme = p.id;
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
                                Expanded(child: Text(p.name, style: TextStyle(fontSize: 15, color: pal.ink))),
                                AnimatedOpacity(
                                  opacity: s.theme == p.id ? 1 : 0,
                                  duration: kFast,
                                  child: Icon(Icons.check_rounded, color: pal.deep),
                                ),
                              ],
                            ),
                          ),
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
                        child: Text('提笔留念，慢慢记下生活里的小温柔。', style: bodyStyle(size: 17, height: 1.6)),
                      ),
                      const SizedBox(height: 12),
                      gridChips([
                        for (final f in fontOptions)
                          choiceChip(f[1], s.font == f[0], () {
                            s.font = f[0];
                            widget.changed();
                          }),
                        if (hasCustom)
                          choiceChip(s.customFontLabel.isEmpty ? '自定义字体' : s.customFontLabel, s.font == 'custom', () {
                            s.font = 'custom';
                            widget.changed();
                          }, iconData: Icons.font_download_outlined),
                      ], 3),
                      const SizedBox(height: 12),
                      PressScale(
                        onTap: () {
                          if (!busy) _importFont();
                        },
                        child: Container(
                          width: double.infinity,
                          alignment: Alignment.center,
                          padding: const EdgeInsets.symmetric(vertical: 13),
                          decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(14)),
                          child: Text(
                            hasCustom ? '更换字体文件' : '导入字体文件（ttf / otf）',
                            maxLines: 1,
                            softWrap: false,
                            style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: pal.deep),
                          ),
                        ),
                      ),
                      const SizedBox(height: 10),
                      Text('可导入手机里的 ttf / otf 字体文件，仅保存在本机应用目录中。', style: TextStyle(fontSize: 12, color: pal.muted, height: 1.5)),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _section('数据备份'),
                cardBox(
                  child: Column(
                    children: [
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
                      Text('只会访问你自己填写的地址，上传前会加密；不填写则完全离线使用。', style: TextStyle(fontSize: 12.5, color: pal.muted, height: 1.5)),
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
                _section('关于'),
                cardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [const Emo('herb', size: 22), const SizedBox(width: 8), Text('书忆', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: pal.ink))]),
                      const SizedBox(height: 4),
                      Text('提笔留念', style: TextStyle(fontSize: 14, color: pal.muted)),
                      const SizedBox(height: 12),
                      Text(
                        '所有日记只保存在这台设备的应用私有目录中。书忆没有账号、没有云端服务，也不做统计上报。'
                        '可选的 WebDAV 同步只访问你自己填写的地址。',
                        style: TextStyle(fontSize: 13, color: pal.ink, height: 1.6),
                      ),
                      const SizedBox(height: 8),
                      Text('版本 3.2.0 · 表情图标为 Microsoft Fluent Emoji（MIT）', style: TextStyle(fontSize: 12, color: pal.muted)),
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

  Widget _section(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 4, 0, 8),
        child: Text(t, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800, color: pal.ink)),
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
                    Text(title, style: TextStyle(fontSize: 15, color: pal.ink)),
                    const SizedBox(height: 2),
                    Text(sub, style: TextStyle(fontSize: 12, color: pal.muted, height: 1.4)),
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
