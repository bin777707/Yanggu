import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart' show VoidCallback;
import 'package:flutter/services.dart';
import 'package:window_manager/window_manager.dart';

import 'models.dart';
import 'store.dart';
import 'theme.dart' show dayKey;

/// 写日记提醒。
/// - Android：由原生层 AlarmManager 定时发出系统通知；点击通知打开应用并显示“上次这个时候写了什么”。
/// - Windows：应用运行期间由定时器检查时间，到点后把窗口调到前台并显示同样的回顾。
///   （Windows 版不做系统级定时通知：应用未运行时不会提醒。）
class DiaryReminder {
  DiaryReminder._();

  static const _channel = MethodChannel('shuyi/reminder');
  static Store? _store;
  static VoidCallback? _onRemind;
  static VoidCallback? _onTap;
  static Timer? _timer;
  static String? _firedOn; // Windows：当天已提醒过的日期，避免每分钟重复弹出

  /// 应用启动时调用一次
  static void attach(Store store, {required VoidCallback onRemind, required VoidCallback onTap}) {
    _store = store;
    _onRemind = onRemind;
    _onTap = onTap;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'tap') _onTap?.call();
    });
    if (Platform.isWindows) {
      _timer?.cancel();
      _timer = Timer.periodic(const Duration(seconds: 20), (_) => _tick());
    }
  }

  /// 应用启动时检查：是否由点击提醒通知打开（Android 冷启动）
  static Future<bool> takeLaunchTap() async {
    if (!Platform.isAndroid) return false;
    try {
      return await _channel.invokeMethod<bool>('takeLaunchTap') ?? false;
    } catch (_) {
      return false;
    }
  }

  /// 按设置更新提醒（开关或时间变化后调用）
  static Future<void> apply(Settings s) async {
    if (!Platform.isAndroid) return; // Windows 由定时器读取设置，无需登记
    try {
      if (s.diaryReminderOn) {
        final p = parseHm(s.diaryReminderTime);
        await _channel.invokeMethod('schedule', {'hour': p.$1, 'minute': p.$2});
      } else {
        await _channel.invokeMethod('cancel');
      }
    } catch (_) {
      // 原生层不可用时静默忽略，设置本身仍然保存
    }
  }

  /// Android 13+ 需要运行时通知权限；返回是否允许
  static Future<bool> requestPermission() async {
    if (!Platform.isAndroid) return true;
    try {
      return await _channel.invokeMethod<bool>('requestNotificationPermission') ?? false;
    } catch (_) {
      return false;
    }
  }

  static void _tick() {
    final store = _store;
    if (store == null) return;
    final s = store.data.settings;
    if (!s.diaryReminderOn) return;
    final now = DateTime.now();
    final p = parseHm(s.diaryReminderTime);
    final today = dayKey(now);
    if (_firedOn == today) return;
    if (now.hour == p.$1 && now.minute == p.$2) {
      _firedOn = today;
      _bringToFront();
      _onRemind?.call();
    }
  }

  static Future<void> _bringToFront() async {
    try {
      await windowManager.show();
      await windowManager.focus();
    } catch (_) {}
  }

  /// 解析 HH:mm；格式不对时返回 21:00
  static (int, int) parseHm(String s) {
    final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(s.trim());
    if (m == null) return (21, 0);
    final h = int.parse(m.group(1)!);
    final mi = int.parse(m.group(2)!);
    if (h > 23 || mi > 59) return (21, 0);
    return (h, mi);
  }

  /// 找出“上次在这个时间前后”写下的内容：只看之前的日子，最近的一天优先，其次时间最接近的。
  /// 时间差超过 90 分钟的不算。
  static Diary? lastNear(List<Diary> all, String hhmm, DateTime now) {
    final p = parseHm(hhmm);
    final target = p.$1 * 60 + p.$2;
    final today = DateTime(now.year, now.month, now.day);
    Diary? best;
    DateTime? bestDay;
    int bestGap = 1 << 30;
    for (final d in all) {
      final tm = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(d.time.trim());
      if (tm == null) continue;
      final day = DateTime.tryParse(d.date);
      if (day == null) continue;
      final dayOnly = DateTime(day.year, day.month, day.day);
      if (!dayOnly.isBefore(today)) continue;
      final mins = int.parse(tm.group(1)!) * 60 + int.parse(tm.group(2)!);
      final gap = (mins - target).abs();
      if (gap > 90) continue;
      final newer = bestDay == null || dayOnly.isAfter(bestDay);
      final sameDayCloser = bestDay != null && dayOnly.isAtSameMomentAs(bestDay) && gap < bestGap;
      if (newer || sameDayCloser) {
        best = d;
        bestDay = dayOnly;
        bestGap = gap;
      }
    }
    return best;
  }
}
