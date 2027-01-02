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

  /// 启动时调用一次。Windows 上始终拦截关闭按钮，由 [onWindowClose] 决定隐藏还是退出。
  Future<void> start() async {
    if (!supported || _started) return;
    _started = true;
    await windowManager.ensureInitialized();
    windowManager.addListener(this);
    await windowManager.setPreventClose(true);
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
  Future<void> attention(String title, String body) async {
    if (!supported) return;
    try {
      if (!await windowManager.isVisible()) {
        await _channel.invokeMethod<void>('show');
      }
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
