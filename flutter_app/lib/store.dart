import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

import 'models.dart';
import 'theme.dart';

/// 本地存储：全部数据为应用私有目录中的一个 JSON 文件，不上传任何账户或统计。
class Store {
  AppData data = AppData();
  late Directory dir;
  late File _file;

  static const String fileName = 'shuyi-journal.json';

  Future<void> load() async {
    dir = await getApplicationDocumentsDirectory();
    _file = File('${dir.path}/$fileName');
    if (await _file.exists()) {
      try {
        data = AppData.fromJson(jsonDecode(await _file.readAsString()) as Map<String, dynamic>);
      } catch (_) {
        // 文件损坏时保留一份副本，再以示例数据启动，避免用户数据被静默覆盖
        await _file.copy('${dir.path}/$fileName.broken-${DateTime.now().millisecondsSinceEpoch}');
        data = AppData.demo();
        await save();
      }
    } else {
      data = AppData.demo();
      await save();
    }
    await loadCustomFont();
  }

  Future<void> save() async {
    await _file.writeAsString(jsonEncode(data.toJson()), flush: true);
  }

  /// 将选中的照片复制到应用私有目录（不依赖原始路径）
  Future<String> importImage(String srcPath) async {
    final bytes = await File(srcPath).readAsBytes();
    return _writeMedia(bytes, 'jpg');
  }

  Future<String> _writeMedia(List<int> bytes, String ext) async {
    final mediaDir = Directory('${dir.path}/media');
    if (!await mediaDir.exists()) await mediaDir.create(recursive: true);
    final target = File('${mediaDir.path}/img-${DateTime.now().microsecondsSinceEpoch}.$ext');
    await target.writeAsBytes(bytes, flush: true);
    return target.path;
  }

  /// 注册字体：每次导入使用唯一族名，避免 Flutter 缓存旧字体
  Future<void> _registerFont(String family, File f) async {
    final bytes = await f.readAsBytes();
    final loader = FontLoader(family)..addFont(Future.value(ByteData.view(Uint8List.fromList(bytes).buffer)));
    await loader.load();
  }

  /// 启动时恢复已导入的自定义字体
  Future<void> loadCustomFont() async {
    final s = data.settings;
    final family = s.customFontFamily;
    if (family == null || s.customFontPath.isEmpty) return;
    final f = File(s.customFontPath);
    if (!await f.exists()) return;
    try {
      await _registerFont(family, f);
    } catch (_) {
      // 字体文件损坏时回退到系统字体
      s.customFontFamily = null;
    }
  }

  /// 导入字体文件（ttf/otf），复制到应用私有目录并注册
  Future<void> importFont(String srcPath, String label) async {
    final fontsDir = Directory('${dir.path}/fonts');
    if (!await fontsDir.exists()) await fontsDir.create(recursive: true);
    final ext = srcPath.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf';
    final family = 'UserFont${DateTime.now().millisecondsSinceEpoch}';
    final target = File('${fontsDir.path}/$family.$ext');
    await File(srcPath).copy(target.path);
    await _registerFont(family, target);
    // 删除旧的导入字体文件
    final old = data.settings.customFontPath;
    if (old.isNotEmpty && old != target.path) {
      final of = File(old);
      if (await of.exists()) await of.delete();
    }
    data.settings
      ..customFontFamily = family
      ..customFontPath = target.path
      ..customFontLabel = label;
  }

  /// 完整 JSON 备份：包含日记、胶囊、心愿、树洞、分类与设定（不含 WebDAV 密码），
  /// 并把本地照片以 base64 内嵌，保证单个文件即可完整恢复。
  Future<String> buildBackupJson() async {
    final j = data.toJson();
    final s = Map<String, dynamic>.from(j['settings'] as Map)
      ..remove('webdavUrl')
      ..remove('webdavUser')
      ..remove('webdavPass');
    j['settings'] = s;
    final embedded = <String, String>{};
    for (final d in data.diaries) {
      for (final p in d.images) {
        if (p.startsWith('asset:') || embedded.containsKey(p)) continue;
        final f = File(p);
        if (await f.exists()) embedded[p] = base64Encode(await f.readAsBytes());
      }
    }
    j['embeddedImages'] = embedded;
    return const JsonEncoder.withIndent('  ').convert(j);
  }

  /// 从备份 JSON 恢复（合并模式：同 id 日记按 updatedAt 取较新者）
  Future<int> restoreBackup(String text) async {
    final j = jsonDecode(text) as Map<String, dynamic>;
    if (j['app'] != '书忆' || j['diaries'] == null) {
      throw const FormatException('不是书忆的备份文件');
    }
    final remote = AppData.fromJson(j);
    final embedded = (j['embeddedImages'] as Map?)?.cast<String, dynamic>() ?? {};
    final remap = <String, String>{};
    for (final e in embedded.entries) {
      remap[e.key] = await _writeMedia(base64Decode(e.value as String), 'jpg');
    }
    for (final d in remote.diaries) {
      d.images = [for (final p in d.images) remap[p] ?? p];
    }
    data.mergeFrom(remote);
    final rs = j['settings'];
    if (rs is Map) {
      // 恢复外观与分类偏好；字体文件不跨设备，保留本机已导入的字体
      final s = data.settings;
      s.theme = '${rs['theme'] ?? s.theme}';
      s.font = '${rs['font'] ?? s.font}';
      s.lastCategory = '${rs['lastCategory'] ?? s.lastCategory}';
      if (s.font == 'custom' && s.customFontFamily == null) s.font = 'system';
    }
    await save();
    return remote.diaries.length;
  }

  Future<File> exportFile(String name, String content) async {
    final exportDir = Directory('${dir.path}/exports');
    if (!await exportDir.exists()) await exportDir.create(recursive: true);
    final f = File('${exportDir.path}/$name');
    await f.writeAsString(content, flush: true);
    return f;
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
