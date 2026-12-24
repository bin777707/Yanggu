import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'pages/backpack.dart';
import 'pages/calendar.dart';
import 'pages/editor.dart';
import 'pages/settings.dart';
import 'pages/timeline.dart';
import 'store.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ShuyiApp());
}

class ShuyiApp extends StatefulWidget {
  const ShuyiApp({super.key});

  @override
  State<ShuyiApp> createState() => _ShuyiAppState();
}

class _ShuyiAppState extends State<ShuyiApp> {
  final Store store = Store();
  bool ready = false;
  int tab = 0;

  @override
  void initState() {
    super.initState();
    store.load().then((_) {
      _applySettings();
      if (mounted) setState(() => ready = true);
    });
  }

  void _applySettings() {
    pal = palettes[store.data.settings.theme] ?? palShuyi;
    applyFont(store.data.settings.font);
  }

  /// 数据变更后刷新界面并保存
  void changed() {
    _applySettings();
    setState(() {});
    store.save();
  }

  @override
  Widget build(BuildContext context) {
    SystemChrome.setSystemUIOverlayStyle(
      SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: pal.dark ? Brightness.light : Brightness.dark,
        systemNavigationBarColor: pal.bg,
      ),
    );
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: '书忆',
      theme: ThemeData(
        useMaterial3: false,
        scaffoldBackgroundColor: pal.bg,
        colorScheme: ColorScheme.fromSeed(seedColor: pal.primary, brightness: pal.dark ? Brightness.dark : Brightness.light),
      ),
      home: ready ? _shell() : Scaffold(backgroundColor: pal.bg, body: Center(child: Text('🌿', style: TextStyle(fontSize: 40, color: pal.primary)))),
    );
  }

  Widget _shell() {
    final pages = <Widget>[
      TimelinePage(store: store, changed: changed),
      CalendarPage(store: store, changed: changed),
      BackpackPage(store: store, changed: changed),
      SettingsPage(store: store, changed: changed),
    ];
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        bottom: false,
        child: IndexedStack(index: tab, children: pages),
      ),
      bottomNavigationBar: BottomBar(
        tab: tab,
        onTab: (i) => setState(() => tab = i),
        onWrite: () => openEditor(context, store, changed),
      ),
    );
  }
}

/// 底部导航：四个标签 + 中间浮起的写日记按钮（带笔形图标与文字）
class BottomBar extends StatelessWidget {
  const BottomBar({super.key, required this.tab, required this.onTab, required this.onWrite});

  final int tab;
  final ValueChanged<int> onTab;
  final VoidCallback onWrite;

  static const List<String> labels = ['日记', '日历', '书包', '设定'];
  static const List<IconData> icons = [Icons.menu_book_outlined, Icons.calendar_month_outlined, Icons.backpack_outlined, Icons.settings_outlined];

  Widget _item(int i) {
    final active = tab == i;
    final color = active ? pal.deep : pal.muted;
    return Expanded(
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => onTab(i),
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 2),
          decoration: BoxDecoration(color: active ? pal.soft : Colors.transparent, borderRadius: BorderRadius.circular(999)),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icons[i], size: 22, color: color),
              const SizedBox(height: 1),
              Text(labels[i], style: TextStyle(fontSize: 11, color: color, fontWeight: active ? FontWeight.w700 : FontWeight.w400)),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 96,
      child: Stack(
        children: [
          Positioned(
            left: 14,
            right: 14,
            bottom: 10,
            height: 64,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
              decoration: BoxDecoration(
                color: pal.card,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: pal.soft, width: 1),
                boxShadow: const [BoxShadow(color: Color(0x1A000000), blurRadius: 14, offset: Offset(0, 4))],
              ),
              child: Row(
                children: [
                  _item(0),
                  _item(1),
                  Expanded(
                    child: Align(
                      alignment: Alignment.bottomCenter,
                      child: Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Text('写日记', style: TextStyle(fontSize: 11, color: pal.deep, fontWeight: FontWeight.w700)),
                      ),
                    ),
                  ),
                  _item(2),
                  _item(3),
                ],
              ),
            ),
          ),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: Center(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: onWrite,
                child: Container(
                  width: 60,
                  height: 60,
                  decoration: BoxDecoration(
                    color: pal.primary,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 3),
                    boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 10, offset: Offset(0, 4))],
                  ),
                  child: const Icon(Icons.edit_outlined, color: Colors.white, size: 26),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
