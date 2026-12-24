import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../models.dart';
import '../store.dart';
import '../theme.dart';
import '../widgets.dart';

/// 设定：外观（配色、字体）、数据导出、可选的 WebDAV 同步、关于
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

  void _saveSync() {
    final s = widget.store.data.settings;
    s.webdavUrl = url.text.trim();
    s.webdavUser = user.text.trim();
    s.webdavPass = pass.text;
    widget.changed();
  }

  String get _fileUrl {
    final base = url.text.trim();
    return base.endsWith('/') ? '${base}shuyi-journal.json' : '$base/shuyi-journal.json';
  }

  Map<String, String> get _headers {
    final token = base64Encode(utf8.encode('${user.text.trim()}:${pass.text}'));
    return {'Authorization': 'Basic $token', 'Content-Type': 'application/json; charset=utf-8'};
  }

  Future<void> _upload() async {
    if (url.text.trim().isEmpty) {
      toast(context, '请先填写 WebDAV 地址');
      return;
    }
    _saveSync();
    setState(() => busy = true);
    try {
      final body = jsonEncode(widget.store.data.toJson());
      final resp = await http.put(Uri.parse(_fileUrl), headers: _headers, body: body).timeout(const Duration(seconds: 20));
      if (!mounted) return;
      toast(context, resp.statusCode >= 200 && resp.statusCode < 300 ? '已备份到你的 WebDAV' : '上传失败：HTTP ${resp.statusCode}');
    } catch (e) {
      if (mounted) toast(context, '无法连接 WebDAV，请检查地址和网络');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _download() async {
    if (url.text.trim().isEmpty) {
      toast(context, '请先填写 WebDAV 地址');
      return;
    }
    _saveSync();
    setState(() => busy = true);
    try {
      final resp = await http.get(Uri.parse(_fileUrl), headers: _headers).timeout(const Duration(seconds: 20));
      if (!mounted) return;
      if (resp.statusCode == 404) {
        toast(context, '云端还没有备份');
      } else if (resp.statusCode >= 200 && resp.statusCode < 300) {
        final remote = AppData.fromJson(jsonDecode(utf8.decode(resp.bodyBytes)) as Map<String, dynamic>);
        widget.store.data.mergeFrom(remote);
        widget.changed();
        toast(context, '已合并云端数据');
      } else {
        toast(context, '下载失败：HTTP ${resp.statusCode}');
      }
    } catch (e) {
      if (mounted) toast(context, '无法连接 WebDAV，请检查地址和网络');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _export(bool markdown) async {
    final data = widget.store.data;
    final stamp = DateTime.now().millisecondsSinceEpoch;
    String content;
    String name;
    if (markdown) {
      final buf = StringBuffer('# 书忆 日记导出\n\n');
      final list = [...data.diaries]..sort((a, b) => a.date.compareTo(b.date));
      for (final d in list) {
        buf.writeln('## ${d.date} ${d.time}');
        buf.writeln('心情：${moodOf(d.mood).label}　天气：${weatherOf(d.weather).label}　分类：${d.category}');
        buf.writeln();
        buf.writeln(d.content);
        buf.writeln();
      }
      content = buf.toString();
      name = 'shuyi-$stamp.md';
    } else {
      content = const JsonEncoder.withIndent('  ').convert(data.toJson());
      name = 'shuyi-$stamp.json';
    }
    final f = await widget.store.exportFile(name, content);
    if (mounted) toast(context, '已导出到：${f.path}');
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.store.data.settings;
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
                        GestureDetector(
                          behavior: HitTestBehavior.opaque,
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
                                if (s.theme == p.id) Icon(Icons.check_rounded, color: pal.deep),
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
                  child: gridChips([
                    for (final f in fontOptions)
                      choiceChip(f[1], s.font == f[0], () {
                        s.font = f[0];
                        widget.changed();
                      }),
                  ], 3),
                ),
                const SizedBox(height: 14),
                _section('数据'),
                cardBox(
                  child: Column(
                    children: [
                      _row('导出为 JSON', '完整数据，便于备份', () => _export(false)),
                      _row('导出为 Markdown', '按日期排列的可读文本', () => _export(true)),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                _section('云端同步（可选，WebDAV）'),
                cardBox(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('只会访问你自己填写的地址；不填写则完全离线使用。', style: TextStyle(fontSize: 12.5, color: pal.muted, height: 1.5)),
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
                      Text('🌿 书忆', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: pal.ink)),
                      const SizedBox(height: 4),
                      Text('提笔留念', style: TextStyle(fontSize: 14, color: pal.muted)),
                      const SizedBox(height: 12),
                      Text(
                        '所有日记只保存在这台设备的应用私有目录中。书忆没有账号、没有云端服务，也不做统计上报。'
                        '可选的 WebDAV 同步只访问你自己填写的地址。',
                        style: TextStyle(fontSize: 13, color: pal.ink, height: 1.6),
                      ),
                      const SizedBox(height: 8),
                      Text('版本 3.1.0', style: TextStyle(fontSize: 12, color: pal.muted)),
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

  Widget _row(String title, String sub, VoidCallback onTap) => GestureDetector(
        behavior: HitTestBehavior.opaque,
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
                    Text(sub, style: TextStyle(fontSize: 12, color: pal.muted)),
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
