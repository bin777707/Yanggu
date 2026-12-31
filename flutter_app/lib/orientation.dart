import 'package:flutter/services.dart';

/// 屏幕方向模式（软件内设置）：
/// - auto：跟随设备传感器，四个方向都允许
/// - landscape：锁定横屏
/// - portrait：锁定竖屏
const List<String> orientationModes = ['auto', 'landscape', 'portrait'];

/// 按软件内设置锁定或放开屏幕方向。失败时静默忽略，不影响使用。
void applyOrientationMode(String mode) {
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
  SystemChrome.setPreferredOrientations(orientations).catchError((_) {});
}
