import 'dart:convert';
import 'dart:io';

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
  }

  Future<void> save() async {
    await _file.writeAsString(jsonEncode(data.toJson()), flush: true);
  }

  /// 将选中的照片复制到应用私有目录（不依赖原始路径）
  Future<String> importImage(String srcPath) async {
    final mediaDir = Directory('${dir.path}/media');
    if (!await mediaDir.exists()) await mediaDir.create(recursive: true);
    final name = 'img-${DateTime.now().microsecondsSinceEpoch}.jpg';
    final target = File('${mediaDir.path}/$name');
    await File(srcPath).copy(target.path);
    return target.path;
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
