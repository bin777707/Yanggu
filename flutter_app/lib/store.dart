import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import 'compress.dart';
import 'crypto.dart';
import 'models.dart';
import 'theme.dart';

/// 本地存储：全部数据为应用私有目录中的一个 JSON 文件，不上传任何账户或统计。
/// 取文件名（同时兼容 Windows 的 \\ 与 Android 的 / 路径分隔符）
String baseName(String p) => p.split(RegExp(r'[\\/]')).last;

class Store {
  AppData data = AppData();
  late Directory dir;
  late File _file;

  static const String fileName = 'shuyi-journal.json';

  Future<void> load() async {
    dir = await getApplicationDocumentsDirectory();
    _file = File('${dir.path}/$fileName');
    await purgeTemp();
    if (await _file.exists()) {
      try {
        data = AppData.fromJson(jsonDecode(await _file.readAsString()) as Map<String, dynamic>);
      } catch (_) {
        // 文件损坏时保留一份副本，再以示例数据启动，避免用户数据被静默覆盖
        await _file.copy('${dir.path}/$fileName.broken-${DateTime.now().millisecondsSinceEpoch}');
        data = AppData.initial();
        await save();
      }
    } else {
      data = AppData.initial();
      await save();
    }
    await loadFonts();
  }

  Future<void> save() async {
    await _file.writeAsString(jsonEncode(data.toJson()), flush: true);
  }

  /// 将选中的照片压缩后复制到应用私有目录（不依赖原始路径，Android/Windows 统一压缩）
  Future<String> importImage(String srcPath) async {
    final raw = await File(srcPath).readAsBytes();
    final bytes = await compressPhoto(raw);
    return _writeMedia(bytes, 'jpg');
  }

  /// 内容相同的照片只保存一份：重复导入或恢复同一份备份时直接复用已有文件
  Future<String> _writeMedia(List<int> bytes, String ext) async {
    final mediaDir = Directory('${dir.path}/media');
    if (!await mediaDir.exists()) await mediaDir.create(recursive: true);
    await for (final e in mediaDir.list()) {
      if (e is File && await e.length() == bytes.length && _sameBytes(await e.readAsBytes(), bytes)) return e.path;
    }
    final target = File('${mediaDir.path}/img-${DateTime.now().microsecondsSinceEpoch}.$ext');
    await target.writeAsBytes(bytes, flush: true);
    return target.path;
  }

  static bool _sameBytes(List<int> a, List<int> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  /// 清理临时文件：选图、选文件、导出时系统会在缓存目录留下副本，用完即可删除
  Future<void> purgeTemp() async {
    try {
      final tmp = await getTemporaryDirectory();
      await for (final e in tmp.list()) {
        try {
          await e.delete(recursive: true);
        } catch (_) {
          // 正在使用或已被系统回收的文件忽略
        }
      }
    } catch (_) {
      // 缓存目录不可用时忽略
    }
  }

  /// 存储整理：压缩以往的大照片、合并内容相同的照片、删除没有任何日记或胶囊引用的照片、清空临时缓存。
  /// 返回释放的字节数（只统计照片文件）。
  Future<int> cleanupStorage() async {
    var freed = 0;
    var changed = false;
    final mediaDir = Directory('${dir.path}/media');
    final canonical = <String, String>{};
    if (await mediaDir.exists()) {
      // 先压缩以往导入的大照片（原地覆盖，引用路径不变）；压缩后更小才写回
      await for (final e in mediaDir.list()) {
        if (e is! File) continue;
        final b = await e.readAsBytes();
        if (b.length < kPhotoShrinkThreshold) continue;
        final out = await compressPhoto(b);
        if (out.length < b.length) {
          await e.writeAsBytes(out, flush: true);
          freed += b.length - out.length;
          changed = true;
        }
      }
      final bySize = <int, List<File>>{};
      await for (final e in mediaDir.list()) {
        if (e is File) bySize.putIfAbsent(await e.length(), () => []).add(e);
      }
      for (final group in bySize.values) {
        if (group.length < 2) {
          canonical[group.first.path] = group.first.path;
          continue;
        }
        final kept = <File>[];
        for (final f in group) {
          final b = await f.readAsBytes();
          File? same;
          for (final k in kept) {
            if (_sameBytes(await k.readAsBytes(), b)) {
              same = k;
              break;
            }
          }
          if (same == null) {
            kept.add(f);
            canonical[f.path] = f.path;
          } else {
            canonical[f.path] = same.path;
            freed += b.length;
            await f.delete();
            changed = true;
          }
        }
      }
    }
    String fix(String p) => canonical[p] ?? p;
    final used = <String>{};
    for (final d in data.diaries) {
      final next = d.images.map(fix).toSet().toList();
      if (next.length != d.images.length || !_sameList(next, d.images)) changed = true;
      d.images = next;
      used.addAll(next);
    }
    for (final c in data.capsules) {
      final next = c.images.map(fix).toSet().toList();
      if (next.length != c.images.length || !_sameList(next, c.images)) changed = true;
      c.images = next;
      used.addAll(next);
    }
    if (await mediaDir.exists()) {
      await for (final e in mediaDir.list()) {
        if (e is File && !used.contains(e.path)) {
          freed += await e.length();
          await e.delete();
          changed = true;
        }
      }
    }
    await purgeTemp();
    if (changed) await save();
    return freed;
  }

  static bool _sameList(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  // ---------- 字体 ----------

  /// 注册字体：每个字体使用独立族名，避免引擎缓存混淆
  Future<void> _registerFont(String fontId, File f) async {
    final family = customFamilyName(fontId);
    final bytes = await f.readAsBytes();
    final loader = FontLoader(family)..addFont(Future.value(ByteData.view(Uint8List.fromList(bytes).buffer)));
    await loader.load();
    loadedFontFamilies.add(family);
  }

  /// 启动时注册全部已导入字体；文件丢失的字体从列表中移除
  Future<void> loadFonts() async {
    final s = data.settings;
    final keep = <FontEntry>[];
    for (final f in s.fonts) {
      final file = File(f.path);
      if (!await file.exists()) continue;
      try {
        await _registerFont(f.id, file);
        keep.add(f);
      } catch (_) {
        // 字体文件损坏：跳过注册，保留列表项以便用户删除
        keep.add(f);
      }
    }
    s.fonts = keep;
  }

  /// 导入字体文件（ttf/otf），复制到应用私有目录并注册，返回新字体
  Future<FontEntry> importFont(String srcPath, String label) async {
    final fontsDir = Directory('${dir.path}/fonts');
    if (!await fontsDir.exists()) await fontsDir.create(recursive: true);
    final id = DateTime.now().microsecondsSinceEpoch.toString();
    final ext = srcPath.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf';
    final target = File('${fontsDir.path}/font-$id.$ext');
    await File(srcPath).copy(target.path);
    await _registerFont(id, target);
    final entry = FontEntry(id: id, label: label, path: target.path);
    data.settings.fonts.add(entry);
    return entry;
  }

  /// 删除字体：文件与列表项一并删除；正在使用的槽位回退到系统默认或跟随
  Future<void> removeFont(String id) async {
    final s = data.settings;
    final entry = s.fonts.where((f) => f.id == id).toList();
    for (final f in entry) {
      final file = File(f.path);
      if (await file.exists()) await file.delete();
    }
    s.fonts.removeWhere((f) => f.id == id);
    loadedFontFamilies.remove(customFamilyName(id));
    final key = 'custom:$id';
    if (s.font == key) s.font = 'system';
    if (s.latinFont == key) s.latinFont = '';
    if (s.digitFont == key) s.digitFont = '';
  }

  // ---------- 备份：导出 ----------

  List<String> _allImagePaths() => [
        for (final d in data.diaries) ...d.images,
        for (final c in data.capsules) ...c.images,
      ];

  /// 不含 WebDAV 密码的数据快照；portable 时照片路径改为压缩包内的 media/ 相对路径
  Map<String, dynamic> _snapshot({required bool portable}) {
    final j = data.toJson();
    final s = Map<String, dynamic>.from(j['settings'] as Map)
      ..remove('webdavUrl')
      ..remove('webdavUser')
      ..remove('webdavPass');
    j['settings'] = s;
    String pathOf(String p) => (portable && !p.startsWith('asset:')) ? 'media/${baseName(p)}' : p;
    j['diaries'] = [for (final d in data.diaries) (d.toJson()..['images'] = d.images.map(pathOf).toList())];
    j['capsules'] = [for (final c in data.capsules) (c.toJson()..['images'] = c.images.map(pathOf).toList())];
    return j;
  }

  /// 加密压缩包（.syb）：内含 shuyi.json 与 media/ 照片，整体以密码加密
  /// onProgress 回报 0~1 的进度与当前阶段文字，供界面显示进度条
  Future<Uint8List> buildEncryptedZip(String password, {void Function(double p, String label)? onProgress}) async {
    onProgress?.call(0.02, '整理数据…');
    final archive = Archive();
    final jsonBytes = utf8.encode(const JsonEncoder.withIndent('  ').convert(_snapshot(portable: true)));
    archive.addFile(ArchiveFile('shuyi.json', jsonBytes.length, jsonBytes));
    final seen = <String>{};
    final paths = [for (final p in _allImagePaths()) if (!p.startsWith('asset:') && seen.add(p)) p];
    for (var i = 0; i < paths.length; i++) {
      final f = File(paths[i]);
      if (await f.exists()) {
        final b = await f.readAsBytes();
        archive.addFile(ArchiveFile('media/${baseName(paths[i])}', b.length, b));
      }
      onProgress?.call(0.02 + 0.6 * (i + 1) / paths.length, '打包照片 ${i + 1}/${paths.length}');
    }
    onProgress?.call(0.66, '压缩中…');
    final zip = ZipEncoder().encode(archive) ?? <int>[];
    onProgress?.call(0.8, '加密中…');
    final out = await sealPackage(Uint8List.fromList(zip), password, kind: 1);
    onProgress?.call(1, '准备保存…');
    return out;
  }

  /// 各类数据的占用（字节）：照片、字体、数据文件、缓存
  Future<Map<String, int>> storageUsage() async {
    Future<int> sizeOf(Directory d) async {
      if (!await d.exists()) return 0;
      var total = 0;
      await for (final e in d.list(recursive: true)) {
        if (e is File) total += await e.length();
      }
      return total;
    }
    final media = await sizeOf(Directory('${dir.path}/media'));
    final fonts = await sizeOf(Directory('${dir.path}/fonts'));
    final data = await _file.exists() ? await _file.length() : 0;
    var temp = 0;
    try {
      temp = await sizeOf(await getTemporaryDirectory());
    } catch (_) {
      // 缓存目录不可用时按 0 计
    }
    return {'media': media, 'fonts': fonts, 'data': data, 'temp': temp};
  }

  /// JSON 备份：照片以 base64 内嵌；可选密码加密
  Future<Uint8List> buildJsonBytes({String? password, void Function(double p, String label)? onProgress}) async {
    onProgress?.call(0.02, '整理数据…');
    final j = _snapshot(portable: false);
    final embedded = <String, String>{};
    final paths = [for (final p in _allImagePaths()) if (!p.startsWith('asset:') && !embedded.containsKey(p)) p];
    for (var i = 0; i < paths.length; i++) {
      final f = File(paths[i]);
      if (await f.exists()) embedded[paths[i]] = base64Encode(await f.readAsBytes());
      onProgress?.call(0.02 + 0.7 * (i + 1) / paths.length, '编码照片 ${i + 1}/${paths.length}');
    }
    j['embeddedImages'] = embedded;
    onProgress?.call(0.75, '生成文件…');
    final bytes = Uint8List.fromList(utf8.encode(const JsonEncoder.withIndent('  ').convert(j)));
    if (password == null) {
      onProgress?.call(1, '准备保存…');
      return bytes;
    }
    onProgress?.call(0.85, '加密中…');
    final out = await sealPackage(bytes, password, kind: 2);
    onProgress?.call(1, '准备保存…');
    return out;
  }

  /// Markdown：按年月分段，每篇带日期标题、元信息行与段落正文
  String buildMarkdown() {
    final list = [...data.diaries]
      ..sort((a, b) {
        final c = a.date.compareTo(b.date);
        return c != 0 ? c : a.time.compareTo(b.time);
      });
    final now = DateTime.now();
    final buf = StringBuffer()
      ..writeln('# 书忆 · 日记')
      ..writeln()
      ..writeln('> 导出于 ${now.year} 年 ${now.month} 月 ${now.day} 日 · 共 ${list.length} 篇')
      ..writeln();
    String? currentMonth;
    for (final d in list) {
      final dt = parseDay(d.date);
      final month = '${dt.year} 年 ${dt.month} 月';
      if (month != currentMonth) {
        currentMonth = month;
        buf
          ..writeln('---')
          ..writeln()
          ..writeln('## $month')
          ..writeln();
      }
      final time = d.time.isEmpty ? '' : ' · ${d.time}';
      buf
        ..writeln('### ${dt.day} 日 ${weekNames[dt.weekday - 1]}$time')
        ..writeln()
        ..writeln('心情 **${moodOf(d.mood).label}**　天气 **${weatherOf(d.weather).label}**　分类 **${d.category}**${d.favorite ? '　★ 收藏' : ''}')
        ..writeln();
      if (d.tags.isNotEmpty) {
        buf
          ..writeln(d.tags.map((t) => '`#$t`').join(' '))
          ..writeln();
      }
      for (final para in d.content.split(RegExp(r'\n+'))) {
        final t = para.trim();
        if (t.isEmpty) continue;
        buf
          ..writeln(t)
          ..writeln();
      }
      if (d.images.isNotEmpty) {
        buf
          ..writeln('> 附 ${d.images.length} 张照片，请使用加密完整备份查看')
          ..writeln();
      }
    }
    if (list.isEmpty) buf.writeln('还没有日记。');
    return buf.toString();
  }

  // ---------- 备份：恢复 ----------

  /// 统一入口：识别加密压缩包 / 加密 JSON / 明文 JSON。需要密码时请先用 isSealed 判断并询问。
  Future<int> restorePackage(Uint8List bytes, {String? password}) async {
    var payload = bytes;
    if (isSealed(bytes)) {
      if (password == null) throw const FormatException('这个备份已加密，请输入备份密码');
      payload = (await openPackage(bytes, password)).plain;
    }
    if (payload.length > 1 && payload[0] == 0x50 && payload[1] == 0x4B) {
      return _restoreZip(payload);
    }
    return _applyJson(utf8.decode(payload), {});
  }

  Future<int> _restoreZip(Uint8List bytes) async {
    final archive = ZipDecoder().decodeBytes(bytes);
    Uint8List? json;
    final remap = <String, String>{};
    for (final f in archive) {
      if (!f.isFile) continue;
      final content = Uint8List.fromList(f.content as List<int>);
      if (f.name == 'shuyi.json') {
        json = content;
      } else if (f.name.startsWith('media/')) {
        remap[f.name] = await _writeMedia(content, 'jpg');
      }
    }
    if (json == null) throw const FormatException('备份中缺少数据文件');
    return _applyJson(utf8.decode(json), remap);
  }

  /// 合并恢复：同 id 日记以较新的 updatedAt 为准；照片路径经 remap 指向本机文件
  Future<int> _applyJson(String text, Map<String, String> remap) async {
    final j = jsonDecode(text) as Map<String, dynamic>;
    if (j['app'] != '书忆' || j['diaries'] == null) {
      throw const FormatException('不是书忆的备份文件');
    }
    final embedded = (j['embeddedImages'] as Map?)?.cast<String, dynamic>() ?? {};
    for (final e in embedded.entries) {
      if (!remap.containsKey(e.key)) remap[e.key] = await _writeMedia(base64Decode(e.value as String), 'jpg');
    }
    final remote = AppData.fromJson(j);
    String fix(String p) => remap[p] ?? p;
    for (final d in remote.diaries) {
      d.images = d.images.map(fix).toList();
    }
    for (final c in remote.capsules) {
      c.images = c.images.map(fix).toList();
    }
    data.mergeFrom(remote);

    final rs = j['settings'];
    if (rs is Map) {
      final s = data.settings;
      s.theme = '${rs['theme'] ?? s.theme}';
      s.font = normalizeFontId('${rs['font'] ?? s.font}');
      s.lastCategory = '${rs['lastCategory'] ?? s.lastCategory}';
      // 字体文件不跨设备，保留本机已导入的字体
      // 字体文件不跨设备：本机没有的导入字体回退到默认
      bool local(String id) => id.isEmpty || !id.startsWith('custom:') || s.fonts.any((f) => 'custom:${f.id}' == id);
      if (!local(s.font)) s.font = 'system';
      if (!local(s.latinFont)) s.latinFont = '';
      if (!local(s.digitFont)) s.digitFont = '';
      // 树洞密码体系：本机未设置时才采用备份中的盐与校验串
      final rv = '${rs['treeholeVerifier'] ?? ''}';
      if (s.treeholeVerifier.isEmpty && rv.isNotEmpty) {
        s.treeholeVerifier = rv;
        s.treeholeSalt = '${rs['treeholeSalt'] ?? ''}';
      }
    }
    await save();
    return remote.diaries.length;
  }

  /// 连续写日记天数（今天或昨天有记录即计入）
  int streakDays() {
    final days = data.diaries.map((d) => d.date).toSet();
    var cursor = DateTime.now();
    if (!days.contains(dayKey(cursor))) cursor = cursor.subtract(const Duration(days: 1));
    var n = 0;
    while (days.contains(dayKey(cursor))) {
      n++;
      cursor = cursor.subtract(const Duration(days: 1));
    }
    return n;
  }
}
