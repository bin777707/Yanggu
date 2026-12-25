import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'pages/backpack.dart';
import 'pages/calendar.dart';
import 'pages/editor.dart';
import 'pages/settings.dart';
import 'pages/timeline.dart';
import 'launcher_icon.dart';
import 'quotes.dart';
import 'store.dart';
import 'theme.dart';
import 'widgets.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ShuyiApp());
}

class ShuyiApp extends StatefulWidget {
  const ShuyiApp({super.key});

  @override
  State<ShuyiApp> createState() => _ShuyiAppState();
}

class _ShuyiAppState extends State<ShuyiApp> with WidgetsBindingObserver {
  final Store store = Store();
  bool ready = false;
  int tab = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future.wait([store.load(), loadQuotes()]).then((_) {
      _applySettings();
      _syncIcon();
      if (mounted) setState(() => ready = true);
      // 后台整理存储：合并重复照片、清理无人引用的照片与临时文件
      store.cleanupStorage().then((freed) {
        if (mounted && freed > 0) setState(() {});
      });
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangePlatformBrightness() => _syncIcon();

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _syncIcon();
  }

  /// 同步桌面图标意图（真正切换在退出应用时由原生层完成）
  void _syncIcon() {
    if (!ready) return;
    LauncherIcon.sync(store.data.settings, WidgetsBinding.instance.platformDispatcher.platformBrightness);
  }

  void _applySettings() {
    final s = store.data.settings;
    pal = palettes[s.theme] ?? palShuyi;
    applyFonts(font: s.font, latin: s.latinFont, digit: s.digitFont);
  }

  /// 数据变更后刷新界面并保存
  void changed() {
    _applySettings();
    _syncIcon();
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
      // 滚动到边界：去掉安卓原生光晕，改为应用内回弹反馈
      scrollBehavior: const ShuyiScrollBehavior(),
      // 根级默认文字样式：无下划线。Flutter 在缺少 DefaultTextStyle 时会给文字加黄色双下划线（写日记页曾出现）
      builder: (context, child) => DefaultTextStyle(
        style: const TextStyle(decoration: TextDecoration.none),
        child: child ?? const SizedBox.shrink(),
      ),
      theme: ThemeData(
        useMaterial3: false,
        scaffoldBackgroundColor: pal.bg,
        colorScheme: ColorScheme.fromSeed(seedColor: pal.primary, brightness: pal.dark ? Brightness.dark : Brightness.light),
      ),
      home: ready
          ? _shell()
          : _startupPlaceholder(),
    );
  }

  /// 启动占位：与原生启动页同色同图（新芽，不带图标底框），按系统明暗选底色，避免闪过不同的画面
  Widget _startupPlaceholder() {
    final dark = WidgetsBinding.instance.platformDispatcher.platformBrightness == Brightness.dark;
    const green = Color(0xFF7A9A72);
    return ColoredBox(
      color: dark ? const Color(0xFF121A26) : const Color(0xFFFBF9F5),
      child: const Center(child: AppMark(size: 96, tile: false, color: green)),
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
        child: Stack(
          children: [
            // 所有页面常驻（保留滚动位置与内部状态），仅切换透明度与位移
            for (var i = 0; i < pages.length; i++)
              Positioned.fill(
                child: AnimatedOpacity(
                  opacity: i == tab ? 1 : 0,
                  duration: kMid,
                  curve: Curves.easeOut,
                  child: AnimatedSlide(
                    offset: i == tab ? Offset.zero : const Offset(0, 0.025),
                    duration: const Duration(milliseconds: 360),
                    curve: Curves.easeOutCubic,
                    child: IgnorePointer(
                      ignoring: i != tab,
                      child: TickerMode(enabled: i == tab, child: pages[i]),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
      // 底栏放在系统手势区之上，避免从屏幕底部上滑时与系统手势冲突
      bottomNavigationBar: SafeArea(
        top: false,
        child: BottomBar(
          tab: tab,
          onTab: (i) => setState(() => tab = i),
          // 注意：这里的回调拿到的是 BottomBar 子树内的 context（位于 Navigator 之下）
          onWrite: (ctx) => openEditor(ctx, store, changed),
        ),
      ),
    );
  }
}

/// 应用内滚动反馈：无原生光晕，到边界时内容回弹
class ShuyiScrollBehavior extends MaterialScrollBehavior {
  const ShuyiScrollBehavior();

  @override
  Widget buildOverscrollIndicator(BuildContext context, Widget child, ScrollableDetails details) => child;

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) => const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics());
}

/// 底部导航：四个标签 + 中间浮起的写日记按钮（带笔形图标与文字）
class BottomBar extends StatelessWidget {
  const BottomBar({super.key, required this.tab, required this.onTab, required this.onWrite});

  final int tab;
  final ValueChanged<int> onTab;
  final void Function(BuildContext context) onWrite;

  static const List<String> labels = ['日记', '日历', '书包', '设定'];
  static const List<IconData> icons = [Icons.menu_book_outlined, Icons.calendar_month_outlined, Icons.backpack_outlined, Icons.settings_outlined];
  static const List<IconData> activeIcons = [Icons.menu_book, Icons.calendar_month, Icons.backpack, Icons.settings];

  Widget _item(int i) {
    final active = tab == i;
    final color = active ? pal.deep : pal.muted;
    return Expanded(
      child: PressScale(
        onTap: () => onTab(i),
        scale: 0.92,
        child: AnimatedContainer(
          duration: kMid,
          curve: Curves.easeOutCubic,
          margin: const EdgeInsets.symmetric(vertical: 2),
          decoration: BoxDecoration(color: active ? pal.soft : Colors.transparent, borderRadius: BorderRadius.circular(999)),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              AnimatedScale(
                scale: active ? 1.08 : 1,
                duration: kMid,
                curve: Curves.easeOutBack,
                child: AnimatedSwitcher(
                  duration: kFast,
                  transitionBuilder: (c, a) => ScaleTransition(scale: a, child: FadeTransition(opacity: a, child: c)),
                  child: Icon(active ? activeIcons[i] : icons[i], key: ValueKey(active), size: 22, color: color),
                ),
              ),
              const SizedBox(height: 1),
              AnimatedDefaultTextStyle(
                duration: kFast,
                style: TextStyle(fontSize: 11, color: color, fontWeight: active ? FontWeight.w700 : FontWeight.w400),
                child: ScriptText(labels[i]),
              ),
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
                        padding: EdgeInsets.only(bottom: 4),
                        child: ScriptText('写日记', style: TextStyle(fontSize: 11, color: pal.deep, fontWeight: FontWeight.w700)),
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
              child: Builder(
                builder: (btnContext) => PressScale(
                  scale: 0.9,
                  onTap: () => onWrite(btnContext),
                  child: TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0.6, end: 1),
                    duration: const Duration(milliseconds: 500),
                    curve: Curves.easeOutBack,
                    builder: (context, v, child) => Transform.scale(scale: v, child: child),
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
            ),
          ),
        ],
      ),
    );
  }
}
