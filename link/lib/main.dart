import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';

import 'src/controller.dart';
import 'src/desktop_shell.dart';
import 'src/platform_appearance.dart';
import 'src/settings.dart';
import 'src/theme.dart';
import 'src/ui/shell.dart';
import 'src/window_keeper.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final store = await LinkSettingsStore.open();
  final settings = await store.load();
  final support = await getApplicationSupportDirectory();
  final historyDir = Directory('${support.path}${Platform.pathSeparator}history');
  final controller = LinkController(store: store, settings: settings, historyDir: historyDir);
  // 电脑版：收到消息或请求时闪烁任务栏、弹出通知，隐藏在托盘时唤起主窗口。
  gDesktopShell = DesktopShell(settings, () => store.save(settings));
  controller.onAttention = (title, body, tab) =>
      unawaited(gDesktopShell?.attention(title, body, tab, () => controller.requestTab(tab)));
  // 拖入窗口、右键/发送到或二次启动带来的文件：加入待发送列表，并切到“传输”页。
  gDesktopShell?.onPaths = (paths) async {
    await controller.stagePaths(paths);
    controller.requestTab(1);
  };
  runApp(LinkApp(controller: controller));
  // 屏幕方向与桌面图标在后台同步，不阻塞首屏。
  unawaited(applyPlatformAppearance(settings));
  // 电脑版：恢复上次的窗口大小与位置（失败时保持系统默认窗口）。
  unawaited(_initWindow(store, settings));
  unawaited(gDesktopShell?.start());
  // 引擎在后台启动，界面先显示出来。
  unawaited(controller.start());
}

Future<void> _initWindow(LinkSettingsStore store, LinkSettings settings) async {
  if (!WindowKeeper.supported) return;
  try {
    final keeper = WindowKeeper(settings, () => store.save(settings));
    gWindowKeeper = keeper;
    await keeper.start();
  } catch (_) {
    gWindowKeeper = null;
  }
}

class LinkApp extends StatefulWidget {
  const LinkApp({super.key, required this.controller});

  final LinkController controller;

  @override
  State<LinkApp> createState() => _LinkAppState();
}

class _LinkAppState extends State<LinkApp> {
  // 主题只在配色或明暗相关设置变化时重新生成，传输进度等高频通知不会重建整套主题。
  String? _themeKey;
  AppPalette? _lightPal;
  AppPalette? _darkPal;
  ThemeData? _lightTheme;
  ThemeData? _darkTheme;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.controller,
      builder: (context, _) {
        final s = widget.controller.settings;
        final key = '${s.theme}|${s.darkTheme}|${s.themeMode}|${s.pureBlack}';
        if (key != _themeKey) {
          _themeKey = key;
          _lightPal = resolvePalette(paletteById(s.theme), dark: false, pureBlack: s.pureBlack);
          _darkPal = resolvePalette(paletteById(s.darkTheme), dark: true, pureBlack: s.pureBlack);
          _lightTheme = buildAppTheme(_lightPal!);
          _darkTheme = buildAppTheme(_darkPal!);
        }
        final mode = switch (s.themeMode) {
          'light' => ThemeMode.light,
          'dark' => ThemeMode.dark,
          _ => ThemeMode.system,
        };
        return MaterialApp(
          title: '涟 Link',
          debugShowCheckedModeBanner: false,
          themeMode: mode,
          theme: _lightTheme,
          darkTheme: _darkTheme,
          home: LinkShell(controller: widget.controller),
        );
      },
    );
  }
}
