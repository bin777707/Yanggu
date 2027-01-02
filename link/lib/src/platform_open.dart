import 'dart:io';

import 'package:flutter/services.dart';

const _openChannel = MethodChannel('link/open_file');

/// Windows：在资源管理器中打开文件所在文件夹并选中该文件。成功返回 null，失败返回提示文字。
/// 使用 detached 启动：explorer 即使成功也可能返回非零退出码，不能用 run 判断结果。
Future<String?> revealFileInFolder(String path) async {
  try {
    if (!Platform.isWindows) return '仅 Windows 支持';
    if (!File(path).existsSync()) return '文件已不存在';
    await Process.start('explorer.exe', ['/select,$path'], mode: ProcessStartMode.detached);
    return null;
  } catch (e) {
    return '$e';
  }
}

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
