import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' show Brightness, Color;
import 'package:flutter/services.dart';

import 'models.dart';
import 'theme.dart';

/// 桌面图标：纯色新芽，颜色跟随主题强调色，背景白/黑跟随系统明暗。
/// 这里只把“想要的图标”交给原生层；真正切换在应用退出（进入后台）后进行。
/// 锁定时不再发送变更，图标保持现状。
class LauncherIcon {
  LauncherIcon._();

  static const _channel = MethodChannel('shuyi/launcher_icon');

  /// 把当前配色的背景色交给原生层：应用启动时，在 Flutter 绘制第一帧之前先用这个颜色作为窗口背景，
  /// 避免启动后先闪出系统默认底色。（Android 12+ 的系统启动页颜色在安装时已固定，无法随主题变化。）
  static Future<void> setWindowBackground(Color bg) async {
    if (defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await _channel.invokeMethod('setWindowBackground', {'color': bg.value});
    } on PlatformException {
      // 原生层不可用时忽略
    } on MissingPluginException {
      // 非 Android 平台没有该通道
    }
  }

  static Future<void> sync(Settings s, Brightness platformBrightness) async {
    if (defaultTargetPlatform != TargetPlatform.android || s.iconLocked) return;
    final systemDark = platformBrightness == Brightness.dark;
    final themeId = s.themeFor(systemDark);
    // 纯白 / 纯黑没有单独的图标变体，分别使用极简素白 / 煤黑的图标
    const alias = {'white': 'pure', 'black': 'coal'};
    final id = alias[themeId] ?? (palettes.containsKey(themeId) ? themeId : 'shuyi');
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
