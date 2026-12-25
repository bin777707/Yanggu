import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';

import 'src/controller.dart';
import 'src/settings.dart';
import 'src/ui/shell.dart';
import 'src/ui/widgets.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final store = await LinkSettingsStore.open();
  final settings = await store.load();
  final support = await getApplicationSupportDirectory();
  final historyDir = Directory('${support.path}${Platform.pathSeparator}history');
  final controller = LinkController(store: store, settings: settings, historyDir: historyDir);
  runApp(LinkApp(controller: controller));
  // 引擎在后台启动，界面先显示出来。
  unawaited(controller.start());
}

class LinkApp extends StatelessWidget {
  const LinkApp({super.key, required this.controller});

  final LinkController controller;

  @override
  Widget build(BuildContext context) {
    final scheme = ColorScheme.fromSeed(seedColor: kBrand, brightness: Brightness.light);
    final dark = ColorScheme.fromSeed(seedColor: kBrand, brightness: Brightness.dark);
    return MaterialApp(
      title: '涟 Link',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: scheme,
        useMaterial3: true,
        scaffoldBackgroundColor: const Color(0xFFF4F7F8),
        appBarTheme: const AppBarTheme(centerTitle: false, elevation: 0),
        cardTheme: CardThemeData(
          elevation: 0,
          color: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(color: scheme.outlineVariant),
          ),
        ),
      ),
      darkTheme: ThemeData(
        colorScheme: dark,
        useMaterial3: true,
        cardTheme: CardThemeData(
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(color: dark.outlineVariant),
          ),
        ),
      ),
      home: LinkShell(controller: controller),
    );
  }
}
