import 'dart:async';
import 'dart:io' show Platform;
import 'dart:ui' show Rect, Size;

import 'package:window_manager/window_manager.dart';

import 'models.dart';

/// 电脑版窗口管理：记住横屏、竖屏各自的大小与位置；可一键恢复默认比例。
/// 仅在 Windows 上生效，其他平台不会调用这里的任何接口。
const double kDefaultPortraitWidth = 432; // 竖屏默认 9:16
const double kDefaultPortraitHeight = 768;
const double kDefaultLandscapeWidth = 1024; // 横屏默认 16:9
const double kDefaultLandscapeHeight = 576;
const double kMinWindowWidth = 360;
const double kMinWindowHeight = 540;

WindowKeeper? gWindowKeeper;

class WindowKeeper with WindowListener {
  WindowKeeper(this.settings, this.persist);

  final Settings settings;
  final Future<void> Function() persist;
  Timer? _timer;

  static bool get supported => Platform.isWindows;

  /// 启动时调用：按设置中的方向恢复上次窗口；未记录过则使用默认比例并居中
  Future<void> start() async {
    await windowManager.ensureInitialized();
    await windowManager.setMinimumSize(const Size(kMinWindowWidth, kMinWindowHeight));
    windowManager.addListener(this);
    final mode = settings.orientation == 'auto' ? settings.winLastMode : settings.orientation;
    await _applyMode(mode, remembered: true);
  }

  /// 屏幕方向在设置里被切换时调用：切到该方向上次的窗口大小
  Future<void> switchTo(String mode) async {
    if (mode != 'landscape' && mode != 'portrait') return;
    settings.winLastMode = mode;
    await _applyMode(mode, remembered: true);
    await persist();
  }

  /// 一键复原默认比例：清除两个方向的记忆，并按当前方向恢复默认大小、居中
  Future<void> resetToDefault() async {
    settings.winLandscape = null;
    settings.winPortrait = null;
    final mode = await _currentMode();
    settings.winLastMode = mode;
    await _applyMode(mode, remembered: false);
    await persist();
  }

  Future<String> _currentMode() async {
    final b = await windowManager.getBounds();
    return b.width > b.height ? 'landscape' : 'portrait';
  }

  Future<void> _applyMode(String mode, {required bool remembered}) async {
    final slot = remembered ? (mode == 'landscape' ? settings.winLandscape : settings.winPortrait) : null;
    if (slot != null) {
      await windowManager.setBounds(Rect.fromLTWH(slot[0].toDouble(), slot[1].toDouble(), slot[2].toDouble(), slot[3].toDouble()));
    } else {
      final landscape = mode == 'landscape';
      await windowManager.setSize(Size(
        landscape ? kDefaultLandscapeWidth : kDefaultPortraitWidth,
        landscape ? kDefaultLandscapeHeight : kDefaultPortraitHeight,
      ));
      await windowManager.center();
    }
  }

  // 用户拖动或缩放结束后记录（防抖，避免频繁写盘）
  void _schedule() {
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 500), _record);
  }

  Future<void> _record() async {
    final b = await windowManager.getBounds();
    final rect = [b.left.round(), b.top.round(), b.width.round(), b.height.round()];
    final landscape = b.width > b.height;
    if (landscape) {
      settings.winLandscape = rect;
    } else {
      settings.winPortrait = rect;
    }
    settings.winLastMode = landscape ? 'landscape' : 'portrait';
    await persist();
  }

  @override
  void onWindowResized() => _schedule();

  @override
  void onWindowMoved() => _schedule();
}
