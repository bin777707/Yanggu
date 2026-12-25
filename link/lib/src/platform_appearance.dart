import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'settings.dart';
import 'theme.dart';

const MethodChannel _launcherChannel = MethodChannel('link/launcher_icon');

/// 按设置同步平台外观：屏幕方向（所有平台尝试）与桌面图标（仅 Android）。
/// 任何一步失败都静默忽略，不影响使用。
Future<void> applyPlatformAppearance(LinkSettings s) async {
  await _applyOrientation(s.orientation);
  if (s.iconSync) await _syncLauncherIcon(paletteById(s.theme).id);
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

/// 桌面图标：原生层通过 activity-alias 启用对应配色的图标（Icon_<配色 id>）。
/// 切换在应用进入后台时生效，以免启动器立即刷新打断使用。
Future<void> _syncLauncherIcon(String paletteId) async {
  if (defaultTargetPlatform != TargetPlatform.android) return;
  try {
    await _launcherChannel.invokeMethod<bool>('setVariant', {'variant': paletteId});
  } on PlatformException {
    // 原生层不可用时图标保持不变
  } on MissingPluginException {
    // 非 Android 平台没有该通道
  }
}
