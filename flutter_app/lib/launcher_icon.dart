import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'models.dart';
import 'theme.dart';

/// 桌面图标：纯色新芽，颜色跟随主题强调色，背景白/黑跟随系统明暗。
/// 这里只把“想要的图标”交给原生层；真正切换在应用退出（进入后台）后进行。
/// 锁定时不再发送变更，图标保持现状。
class LauncherIcon {
  LauncherIcon._();

  static const _channel = MethodChannel('shuyi/launcher_icon');

  static Future<void> sync(Settings s, Brightness platformBrightness) async {
    if (defaultTargetPlatform != TargetPlatform.android || s.iconLocked) return;
    final id = palettes.containsKey(s.theme) ? s.theme : 'shuyi';
    final dark = s.iconBackground == 'black' || (s.iconBackground == 'system' && platformBrightness == Brightness.dark);
    try {
      await _channel.invokeMethod('setVariant', {'variant': '${id}_${dark ? 'dark' : 'light'}'});
    } on PlatformException {
      // 原生层不可用时忽略，图标保持不变
    } on MissingPluginException {
      // 非 Android 平台没有该通道
    }
  }
}
