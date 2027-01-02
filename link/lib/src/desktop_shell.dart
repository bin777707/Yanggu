import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:window_manager/window_manager.dart';

import 'settings.dart';

/// 电脑版桌面行为：关闭到托盘、开机自启、收到消息时闪烁任务栏并弹出通知、隐藏时唤起主窗口。
/// 托盘图标与通知由 Windows 运行器（windows_runner）通过 link/desktop 通道提供。仅 Windows 生效。
/// 全局实例（仅电脑版创建），供设置界面与收消息逻辑使用。
DesktopShell? gDesktopShell;

class DesktopShell with WindowListener {
  DesktopShell(this.settings, this.persist);

  final LinkSettings settings;
  final Future<void> Function() persist;

  static const MethodChannel _channel = MethodChannel('link/desktop');
  static bool get supported => Platform.isWindows;

  bool _started = false;

  /// 收到文件路径时回调：拖入窗口、右键菜单/发送到、二次启动，以及冷启动命令行。
  Future<void> Function(List<String> paths)? onPaths;

  /// 启动时调用一次。Windows 上始终拦截关闭按钮，由 [onWindowClose] 决定隐藏还是退出。
  Future<void> start() async {
    if (!supported || _started) return;
    _started = true;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'openPaths') {
        final paths = (call.arguments as List?)?.cast<String>() ?? const <String>[];
        await onPaths?.call(paths);
      }
      return null;
    });
    await windowManager.ensureInitialized();
    windowManager.addListener(this);
    await windowManager.setPreventClose(true);
    // 冷启动时命令行带来的路径（发送到、右键菜单启动）在这里取走。
    try {
      final launch = await _channel.invokeListMethod<String>('takePaths') ?? const <String>[];
      if (launch.isNotEmpty) await onPaths?.call(launch);
    } catch (_) {
      // 忽略：通道不可用时不影响正常启动。
    }
    // 右键菜单与“发送到”快捷方式记录的是启动器路径：每次启动按当前路径刷新，
    // 避免程序移动、升级后右键或发送到没有反应。
    unawaited(_refreshShellEntries());
    // 启动时最小化到任务栏（开机自启已直接进入托盘，不再处理）。
    try {
      final hidden = await _channel.invokeMethod<bool>('startedHidden') ?? false;
      if (!hidden && settings.startMinimized) await windowManager.minimize();
    } catch (_) {}
  }

  /// 右键菜单“用涟 Link 发送”（文件与文件夹，当前用户注册表，无需管理员）。
  Future<bool> isSendMenuEnabled() async {
    if (!supported) return false;
    try {
      return await _channel.invokeMethod<bool>('isSendMenu') ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<bool> setSendMenuEnabled(bool enabled) async {
    if (!supported) return false;
    try {
      return await _channel.invokeMethod<bool>('setSendMenu', {'enabled': enabled}) ?? false;
    } catch (_) {
      return false;
    }
  }

  Future<void> _refreshShellEntries() async {
    try {
      if (await isSendMenuEnabled()) await setSendMenuEnabled(true);
    } catch (_) {}
    try {
      if (await isSendToEnabled()) await setSendToEnabled(true);
    } catch (_) {}
  }

  /// “发送到”快捷方式位于 %APPDATA%\Microsoft\Windows\SendTo。
  static String? get sendToShortcutPath {
    final appData = Platform.environment['APPDATA'];
    if (appData == null || appData.isEmpty) return null;
    return '$appData\\Microsoft\\Windows\\SendTo\\用涟 Link.lnk';
  }

  Future<bool> isSendToEnabled() async {
    final p = sendToShortcutPath;
    return supported && p != null && File(p).existsSync();
  }

  /// 创建或删除“发送到”快捷方式。创建通过 PowerShell 的 WScript.Shell 完成；路径经环境变量传入，避免中文转义问题。
  Future<bool> setSendToEnabled(bool enabled) async {
    final p = sendToShortcutPath;
    if (!supported || p == null) return false;
    try {
      if (!enabled) {
        final f = File(p);
        if (f.existsSync()) await f.delete();
        return true;
      }
      final target = Platform.environment['LINK_LAUNCHER'] ?? Platform.resolvedExecutable;
      const script = r'''
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LINK_LNK)
$s.TargetPath = $env:LINK_TARGET
$s.IconLocation = $env:LINK_TARGET + ',0'
$s.WorkingDirectory = Split-Path -Parent $env:LINK_TARGET
$s.Description = '用涟 Link 发送'
$s.Save()
''';
      final result = await Process.run(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        environment: {'LINK_LNK': p, 'LINK_TARGET': target},
      );
      return result.exitCode == 0 && File(p).existsSync();
    } catch (_) {
      return false;
    }
  }

  @override
  void onWindowClose() {
    unawaited(_handleClose());
  }

  Future<void> _handleClose() async {
    if (settings.closeToTray) {
      await windowManager.hide();
      return;
    }
    await quit();
  }

  /// 真正退出：移除托盘图标并关闭窗口。
  Future<void> quit() async {
    await windowManager.setPreventClose(false);
    await windowManager.close();
  }

  /// 收到消息或文件请求时调用。窗口在后台则闪烁任务栏并弹出系统通知；隐藏在托盘时直接唤起主窗口。
  /// 有消息或请求时：隐藏在托盘或最小化时唤起主窗口，并切到对应页面（[onRestore]）。
  Future<void> attention(String title, String body, int tab, void Function() onRestore) async {
    if (!supported) return;
    try {
      final hidden = !await windowManager.isVisible();
      final minimized = await windowManager.isMinimized();
      if (hidden) {
        await _channel.invokeMethod<void>('show');
      }
      if (hidden || minimized) onRestore();
      if (await windowManager.isFocused()) return;
      await _channel.invokeMethod<void>('flash');
      await _channel.invokeMethod<void>('notify', {'title': title, 'body': body});
    } catch (_) {
      // 通道不可用时静默忽略，不影响收发。
    }
  }

  Future<bool> isAutoStartEnabled() async {
    if (!supported) return false;
    try {
      return await _channel.invokeMethod<bool>('isAutostart') ?? false;
    } catch (_) {
      return false;
    }
  }

  /// 开关开机自启（写入注册表的 HKCU Run 项），并记录到设置中。返回是否成功。
  Future<bool> setAutoStart(bool enabled) async {
    if (!supported) return false;
    final ok = await _channel.invokeMethod<bool>('setAutostart', {'enabled': enabled}) ?? false;
    if (ok) {
      settings.launchAtLogin = enabled;
      await persist();
    }
    return ok;
  }
}
