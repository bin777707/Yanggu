import 'dart:io';

import 'package:flutter/material.dart';
import 'package:window_manager/window_manager.dart';

import 'widgets.dart';

/// 电脑版窗口（分册 06 §6.4 / 13 §13.2）：
/// - 最小 360×540；默认横屏 1024×576、竖屏 432×768；
/// - 调整后防抖 500ms 记住大小（内存版；持久化由桥接层的本地存储实现）；
/// - 设置页「一键复原默认比例」可清除记录并居中（修复窗口落在拔出显示器上的已知风险）。
class WindowService {
  static Size? _rememberedPortrait;
  static Size? _rememberedLandscape;

  static const _minSize = Size(360, 540);
  static const _defaultPortrait = Size(432, 768);
  static const _defaultLandscape = Size(1024, 576);

  static Future<void> init() async {
    if (!kDesktopUi) return;
    try {
      await windowManager.ensureInitialized();
      const options = WindowOptions(
        size: _defaultLandscape,
        minimumSize: _minSize,
        center: true,
        title: 'Aether',
        titleBarStyle: TitleBarStyle.normal,
      );
      await windowManager.setMinimumSize(_minSize);
      await windowManager.setTitle('Aether');
      await windowManager.waitUntilReadyToShow(options, () async {
        await windowManager.show();
        await windowManager.focus();
      });
    } on Object {
      // 非桌面宿主或插件不可用时静默跳过，UI 本身不受影响。
    }
  }

  /// 记录当前大小（防抖由调用方调度，此处仅保存）。
  static Future<void> rememberCurrent(Size size) async {
    if (!kDesktopUi) return;
    if (size.width > size.height) {
      _rememberedLandscape = size;
    } else {
      _rememberedPortrait = size;
    }
  }

  static Future<void> resetToDefault({required bool landscape}) async {
    if (!kDesktopUi) return;
    _rememberedPortrait = null;
    _rememberedLandscape = null;
    final target = landscape ? _defaultLandscape : _defaultPortrait;
    try {
      await windowManager.setSize(target);
      await windowManager.center();
    } on Object {
      // 忽略：窗口服务不可用时仅清除内存记录。
    }
  }

  static Size? get rememberedPortrait => _rememberedPortrait;
  static Size? get rememberedLandscape => _rememberedLandscape;

  static bool get isDesktop => kDesktopUi;
  static bool get isWindows => Platform.isWindows;
}
