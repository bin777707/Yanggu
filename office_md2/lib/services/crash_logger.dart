import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Pure local crash & diagnostic logger for Office MD2.
/// Captures Flutter framework errors, async uncaught errors, and engine bridge errors.
class AppCrashLogger {
  static const _pendingKey = 'office_md2_crash_pending';
  static const _lastStageKey = 'office_md2_last_checkpoint';
  static const _crashFileName = 'office-md2-crash.txt';
  static const _bootFileName = 'office-md2-boot.log';
  static const _maxBytes = 128 * 1024;

  static Future<File> _file(String name) async {
    final dir = await getApplicationDocumentsDirectory();
    return File('${dir.path}/$name');
  }

  static Future<void> checkpoint(String stage) async {
    final ts = DateTime.now().toIso8601String();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_lastStageKey, '$ts | $stage');
      final f = await _file(_bootFileName);
      if (await f.exists() && await f.length() > _maxBytes) {
        final content = await f.readAsString();
        final trimmed = content.length > _maxBytes ~/ 2 ? content.substring(content.length - _maxBytes ~/ 2) : content;
        await f.writeAsString('...(truncated)...\n$trimmed$ts [BOOT] $stage\n');
      } else {
        await f.writeAsString('$ts [BOOT] $stage\n', mode: FileMode.append);
      }
    } catch (_) {}
  }

  static Future<void> recordError(String where, Object error, StackTrace? stack, {bool fatal = false}) async {
    final ts = DateTime.now().toIso8601String();
    final block = StringBuffer()
      ..writeln('Time: $ts')
      ..writeln('Where: $where')
      ..writeln('Platform: ${defaultTargetPlatform.name} (${Platform.operatingSystemVersion})')
      ..writeln('Error: $error')
      ..writeln('Stack:')
      ..writeln(stack?.toString() ?? '(no stack)')
      ..writeln('----------------------------------------');
    try {
      if (fatal) {
        final f = await _file(_crashFileName);
        await f.writeAsString(block.toString());
        final prefs = await SharedPreferences.getInstance();
        await prefs.setBool(_pendingKey, true);
      } else {
        final f = await _file(_bootFileName);
        await f.writeAsString(block.toString(), mode: FileMode.append);
      }
    } catch (_) {}
  }

  static Future<bool> hasPendingCrash() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      return prefs.getBool(_pendingKey) ?? false;
    } catch (_) {
      return false;
    }
  }

  static Future<void> clearPending() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_pendingKey, false);
    } catch (_) {}
  }

  static Future<void> clearAll() async {
    try {
      for (final n in [_crashFileName, _bootFileName]) {
        final f = await _file(n);
        if (await f.exists()) await f.delete();
      }
      await clearPending();
    } catch (_) {}
  }

  static Future<String> readFullReport() async {
    final sb = StringBuffer();
    try {
      final prefs = await SharedPreferences.getInstance();
      final stage = prefs.getString(_lastStageKey) ?? '(none)';
      sb.writeln('=== Office MD2 诊断报告 ===');
      sb.writeln('Generated: ${DateTime.now().toIso8601String()}');
      sb.writeln('Platform: ${Platform.operatingSystem} ${Platform.operatingSystemVersion}');
      sb.writeln('Last checkpoint: $stage');
      sb.writeln('===========================');

      final cf = await _file(_crashFileName);
      sb.writeln('\n[LAST FATAL CRASH]');
      sb.writeln(await cf.exists() ? await cf.readAsString() : '(无未处理崩溃记录)');

      final bf = await _file(_bootFileName);
      sb.writeln('\n[BOOT & ERROR LOG]');
      sb.writeln(await bf.exists() ? await bf.readAsString() : '(暂无启动记录)');
    } catch (e) {
      sb.writeln('读取日志失败: $e');
    }
    return sb.toString();
  }
}
