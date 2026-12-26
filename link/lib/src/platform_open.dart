import 'dart:io';

import 'package:flutter/services.dart';

const _openChannel = MethodChannel('link/open_file');

/// 用系统默认应用打开文件。成功返回 null，失败返回提示文字。
/// Android 通过 FileProvider 交给系统；Windows 使用资源管理器打开。
Future<String?> openFileExternally(String path) async {
  try {
    if (Platform.isAndroid) {
      final ok = await _openChannel.invokeMethod<bool>('open', {'path': path});
      return ok == true ? null : '没有可以打开此文件的应用';
    }
    if (Platform.isWindows) {
      await Process.start('explorer.exe', [path], mode: ProcessStartMode.detached);
      return null;
    }
    if (Platform.isMacOS) {
      await Process.run('open', [path]);
      return null;
    }
    if (Platform.isLinux) {
      await Process.run('xdg-open', [path]);
      return null;
    }
    return '当前平台不支持打开文件';
  } catch (e) {
    return '$e';
  }
}
