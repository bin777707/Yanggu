import 'dart:ui' show Brightness, Color, PlatformDispatcher;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'settings.dart';
import 'theme.dart';

const MethodChannel _launcherChannel = MethodChannel('link/launcher_icon');

/// 按设置同步平台外观：屏幕方向（所有平台尝试）、冷启动窗口底色与桌面图标（仅 Android）。
/// 任何一步失败都静默忽略，不影响使用。
Future<void> applyPlatformAppearance(LinkSettings s) async {
  await _applyOrientation(s.orientation);
  final dark = effectiveDark(s);
  // 明暗各用自己的配色：窗口底色与桌面图标都跟随当前实际的明暗。
  final p = paletteById(dark ? s.darkTheme : s.theme);
  await _setWindowBackground(resolvePalette(p, dark: dark, pureBlack: s.pureBlack).bg);
  if (s.iconSync) await _syncLauncherIcon('${p.id}_${dark ? 'dark' : 'light'}');
}

/// 应用当前实际是否为深色：设置为深色/浅色时直接取设置，跟随系统时取系统亮度。
bool effectiveDark(LinkSettings s) {
  switch (s.themeMode) {
    case 'dark':
      return true;
    case 'light':
      return false;
    default:
      return PlatformDispatcher.instance.platformBrightness == Brightness.dark;
  }
}

Future<void> _applyOrientation(String mode) async {
  final List<DeviceOrientation> orientations;
  switch (mode) {
    case 'landscape':
      orientations = const [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight];
      break;
    case 'portrait':
      orientations = const [DeviceOrientation.portraitUp];
      break;
    default:
      orientations = const [
        DeviceOrientation.portraitUp,
        DeviceOrientation.landscapeLeft,
        DeviceOrientation.landscapeRight,
        DeviceOrientation.portraitDown,
      ];
  }
  try {
    await SystemChrome.setPreferredOrientations(orientations);
  } catch (_) {
    // 部分平台不支持锁定方向，忽略
  }
}

/// 冷启动窗口底色：原生层保存，下次启动时在 Flutter 绘制第一帧之前使用。
Future<void> _setWindowBackground(Color bg) async {
  if (defaultTargetPlatform != TargetPlatform.android) return;
  try {
    await _launcherChannel.invokeMethod<bool>('setWindowBackground', {'color': bg.toARGB32()});
  } on PlatformException {
    // 原生层不可用时忽略
  } on MissingPluginException {
    // 非 Android 平台没有该通道
  }
}

/// 桌面图标：变体为 `<配色 id>_<light|dark>`。原生层通过 activity-alias 启用对应图标，
/// 切换在应用进入后台时生效，以免启动器立即刷新打断使用。
Future<void> _syncLauncherIcon(String variant) async {
  if (defaultTargetPlatform != TargetPlatform.android) return;
  try {
    await _launcherChannel.invokeMethod<bool>('setVariant', {'variant': variant});
  } on PlatformException {
    // 原生层不可用时图标保持不变
  } on MissingPluginException {
    // 非 Android 平台没有该通道
  }
}
