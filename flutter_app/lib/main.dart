import 'dart:async';
import 'dart:io' show Platform;
import 'dart:ui' show ImageFilter, FontFeature;

import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;
import 'package:flutter/gestures.dart' show PointerDeviceKind, kBackMouseButton, kForwardMouseButton;
import 'package:flutter/services.dart';

import 'pages/backpack.dart';
import 'pages/calendar.dart';
import 'pages/editor.dart';
import 'pages/settings.dart';
import 'pages/timeline.dart';
import 'reminder.dart';
import 'launcher_icon.dart';
import 'orientation.dart';
import 'models.dart';
import 'quotes.dart';
import 'store.dart';
import 'window_keeper.dart';
import 'theme.dart';
import 'widgets.dart';

/// 启动：在第一帧之前完成数据、语录与配色加载，原生启动画面保持到此时，
/// 因此第一帧即为用户所选配色的最终界面，不再出现占位画面与配色切换闪烁。
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows) {
    // 桌面端没有原生启动画面：先立即显示窗口，数据加载完成后再进入应用，出错时直接显示原因
    runApp(const _DesktopBoot());
    return;
  }
  final store = Store();
  await Future.wait([store.load(), loadQuotes()]);
  applyStoreSettings(store.data.settings);
  runApp(ShuyiApp(store: store));
}

/// 桌面端启动壳：窗口立即出现，加载完成后切换到正式应用
class _DesktopBoot extends StatefulWidget {
  const _DesktopBoot();

  @override
  State<_DesktopBoot> createState() => _DesktopBootState();
}

/// 恢复上次的窗口大小与位置（失败时保持系统默认窗口，不影响启动）
Future<void> _initWindow(Store store) async {
  if (!WindowKeeper.supported) return;
  try {
    final keeper = WindowKeeper(store.data.settings, store.save);
    gWindowKeeper = keeper;
    await keeper.start();
  } catch (_) {
    gWindowKeeper = null;
  }
}

class _DesktopBootState extends State<_DesktopBoot> {
  Store? _store;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _boot();
  }

  Future<void> _boot() async {
    try {
      final store = Store();
      await Future.wait([store.load(), loadQuotes()]);
      applyStoreSettings(store.data.settings);
      await _initWindow(store);
      if (mounted) setState(() => _store = store);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = _store;
    if (store != null) return ShuyiApp(store: store);
    final text = _error == null ? '正在打开书忆…' : '启动失败：$_error';
    return Directionality(
      textDirection: TextDirection.ltr,
      child: ColoredBox(
        color: const Color(0xFFFBF9F5),
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(text, textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, color: Color(0xFF555555))),
          ),
        ),
      ),
    );
  }
}

/// 按已保存的设置应用配色与字体（启动时与设置变更时共用）
void applyStoreSettings(Settings s) {
  applyOrientationMode(s.orientation);
  final base = palettes[s.theme] ?? palShuyi;
  pal = s.pureBlack ? pureBlackOf(base) : base;
  applyFonts(font: s.font, latin: s.latinFont, digit: s.digitFont);
}

class ShuyiApp extends StatefulWidget {
  const ShuyiApp({super.key, required this.store});

  final Store store;

  @override
  State<ShuyiApp> createState() => _ShuyiAppState();
}

class _ShuyiAppState extends State<ShuyiApp> with WidgetsBindingObserver {
  Store get store => widget.store;
  int tab = 0;
  // 全局导航键：快捷键（桌面端）需要在没有 BuildContext 的回调里打开编辑器与搜索
  final _navKey = GlobalKey<NavigatorState>();
  // 页面状态键：桌面端快捷键需要调用日历翻月、时光页切换与滚动
  final _calKey = GlobalKey<CalendarPageState>();
  final _timeKey = GlobalKey<TimelinePageState>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _syncIcon();
    // 写日记提醒：到点（Windows）或点击通知（Android）时，显示“上次这个时候写了什么”
    DiaryReminder.attach(store, onRemind: _openReview, onTap: _openReview);
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (await DiaryReminder.takeLaunchTap()) _openReview();
    });
    // 注意：存储整理不在启动时自动执行（会读取全部照片，拖慢启动），改为在设定页手动触发
  }

  /// 提醒回顾：打开上次在提醒时间前后写下的内容；没有则提示
  void _openReview() {
    final ctx = _navKey.currentContext;
    if (ctx == null) return;
    final s = store.data.settings;
    final d = DiaryReminder.lastNear(store.data.diaries, s.diaryReminderTime, DateTime.now());
    if (d == null) {
      showDialog<void>(
        context: ctx,
        builder: (c) => AlertDialog(
          backgroundColor: pal.bg,
          content: ScriptText('该写日记啦。上次这个时间前后（${s.diaryReminderTime}）还没有写过内容。',
              style: TextStyle(color: pal.ink, height: 1.5)),
          actions: [TextButton(onPressed: () => Navigator.pop(c), child: ScriptText('好', style: TextStyle(color: pal.primary)))],
        ),
      );
      return;
    }
    openDetail(ctx, store, changed, d.id);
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
    LauncherIcon.sync(store.data.settings, WidgetsBinding.instance.platformDispatcher.platformBrightness);
    LauncherIcon.setWindowBackground(pal.bg);
  }

  void _applySettings() => applyStoreSettings(store.data.settings);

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
      navigatorKey: _navKey,
      debugShowCheckedModeBanner: false,
      title: '书忆',
      // 滚动到边界：去掉安卓原生光晕，改为应用内回弹反馈
      scrollBehavior: const ShuyiScrollBehavior(),
      // 根级默认文字样式：无下划线。Flutter 在缺少 DefaultTextStyle 时会给文字加黄色双下划线（写日记页曾出现）
      // Esc 返回上一页：放在导航器之上，推入的页面（书包页内各项等）里按 Esc 同样有效
      builder: (context, child) => CallbackShortcuts(
        bindings: <ShortcutActivator, VoidCallback>{
          const SingleActivator(LogicalKeyboardKey.escape): () => _navKey.currentState?.maybePop(),
        },
        // 全局字体：选中的（或导入的）中文字体作为根级默认字体，所有未单独指定字体的文字都继承它
        child: DefaultTextStyle(
          style: TextStyle(decoration: TextDecoration.none, fontFamily: fontFamily, fontFamilyFallback: kFontFallback),
          child: child ?? const SizedBox.shrink(),
        ),
      ),
      theme: ThemeData(
        useMaterial3: false,
        fontFamily: fontFamily,
        scaffoldBackgroundColor: pal.bg,
        colorScheme: ColorScheme.fromSeed(seedColor: pal.primary, brightness: pal.dark ? Brightness.dark : Brightness.light),
      ),
      home: _shell(),
    );
  }

  Widget _shell() {
    final pages = <Widget>[
      TimelinePage(key: _timeKey, store: store, changed: changed),
      CalendarPage(key: _calKey, store: store, changed: changed),
      BackpackPage(store: store, changed: changed),
      SettingsPage(store: store, changed: changed),
    ];
    // 页面区域：bottomInset 为底部悬浮栏占用的高度（竖屏）；横屏侧栏时为 0
    Widget pageArea(double bottomInset) => Builder(
          builder: (ctx) {
            final mq = MediaQuery.of(ctx);
            return MediaQuery(
              data: mq.copyWith(padding: mq.padding.copyWith(bottom: bottomInset + mq.padding.bottom)),
              child: Stack(
                children: [
                  // 所有页面常驻（保留滚动位置与内部状态），仅切换透明度与位移
                  for (var i = 0; i < pages.length; i++)
                    if (kDesktopUi)
                      // 电脑版：切换标签不做透明度淡入淡出（离屏叠加在大窗口下掉帧），非当前页直接不绘制、保留状态
                      Positioned.fill(
                        child: Offstage(
                          offstage: i != tab,
                          child: TickerMode(enabled: i == tab, child: RepaintBoundary(child: pages[i])),
                        ),
                      )
                    else
                    Positioned.fill(
                      child: AnimatedOpacity(
                        opacity: i == tab ? 1 : 0,
                        duration: kMid,
                        curve: Curves.easeOut,
                        child: AnimatedSlide(
                          offset: i == tab ? Offset.zero : const Offset(0, 0.025),
                          duration: const Duration(milliseconds: 260),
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
            );
          },
        );

    void onWriteFrom(BuildContext ctx) => openEditor(ctx, store, changed);

    // 桌面端快捷键（Windows 键盘）：Ctrl+N 新建日记，Ctrl+F 搜索，Ctrl+1~4 切换标签，Ctrl+, 设定
    // 移动端外接键盘同样可用，不影响触屏操作
    BuildContext? nav() => _navKey.currentContext;
    // 方向键与翻页键（与鼠标拖动互补，翻月、切换视图比划动更快）：
    //   日历：←→ 翻月；时光页：←→ 切换「时光足迹 / 日记卡片」
    void horizontal(int d) {
      if (tab == 1) _calKey.currentState?.shiftMonth(d);
      if (tab == 0) _timeKey.currentState?.switchBy(d);
    }

    void cycleTab(int d) => setState(() => tab = (tab + d + 4) % 4);

    return Listener(
      behavior: HitTestBehavior.translucent,
      // 鼠标侧键：后退 / 前进 与 ←→ 相同（翻月或切换视图）
      onPointerDown: (e) {
        if (e.buttons & kBackMouseButton != 0) horizontal(-1);
        if (e.buttons & kForwardMouseButton != 0) horizontal(1);
      },
      child: CallbackShortcuts(
      bindings: <ShortcutActivator, VoidCallback>{
        const SingleActivator(LogicalKeyboardKey.keyN, control: true): () {
          final c = nav();
          if (c != null) openEditor(c, store, changed);
        },
        const SingleActivator(LogicalKeyboardKey.keyF, control: true): () {
          final c = nav();
          if (c != null) Navigator.push(c, slideRoute(SearchPage(store: store, changed: changed)));
        },
        const SingleActivator(LogicalKeyboardKey.digit1, control: true): () => setState(() => tab = 0),
        const SingleActivator(LogicalKeyboardKey.digit2, control: true): () => setState(() => tab = 1),
        const SingleActivator(LogicalKeyboardKey.digit3, control: true): () => setState(() => tab = 2),
        const SingleActivator(LogicalKeyboardKey.digit4, control: true): () => setState(() => tab = 3),
        const SingleActivator(LogicalKeyboardKey.comma, control: true): () => setState(() => tab = 3),
        const SingleActivator(LogicalKeyboardKey.tab, control: true): () => cycleTab(1),
        const SingleActivator(LogicalKeyboardKey.tab, control: true, shift: true): () => cycleTab(-1),
        const SingleActivator(LogicalKeyboardKey.arrowLeft): () => horizontal(-1),
        const SingleActivator(LogicalKeyboardKey.arrowRight): () => horizontal(1),
      },
      child: Focus(
        autofocus: true,
        child: Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        bottom: false,
        child: LayoutBuilder(
          builder: (context, c) {
            // 横竖屏布局由软件内设置决定：横屏/竖屏强制，跟随时按当前窗口宽高判断
            final mode = store.data.settings.orientation;
            final landscape = mode == 'landscape' || (mode == 'auto' && c.maxWidth > c.maxHeight);
            final right = store.data.settings.sideBarOnRight;
            const sideW = SideBar.width;
            const h = BottomBar.height;
            const dur = Duration(milliseconds: 420);
            const curve = Curves.easeInOutCubic;
            // t：横屏程度（0 竖屏，1 横屏）；s：侧栏位置（0 左，1 右）。两者都做插值动画，切换方向或旋转时平滑过渡
            return TweenAnimationBuilder<double>(
              tween: Tween<double>(end: landscape ? 1.0 : 0.0),
              duration: dur,
              curve: curve,
              builder: (context, t, _) => TweenAnimationBuilder<double>(
                tween: Tween<double>(end: right ? 1.0 : 0.0),
                duration: dur,
                curve: curve,
                builder: (context, s, _) {
                  final w = c.maxWidth;
                  final pageLeft = sideW * t * (1 - s);
                  final pageRight = sideW * t * s;
                  final sideXLeft = -sideW * (1 - t);
                  final sideXRight = w - sideW * t;
                  final sideX = sideXLeft + (sideXRight - sideXLeft) * s;
                  final dividerXLeft = pageLeft - 1;
                  final dividerXRight = w - pageRight;
                  final dividerX = dividerXLeft + (dividerXRight - dividerXLeft) * s;
                  return Stack(
                    children: [
                      // 页面区域：竖屏时底部留出悬浮栏高度，横屏时让出侧栏宽度
                      Positioned(
                        top: 0,
                        bottom: 0,
                        left: pageLeft,
                        right: pageRight,
                        child: pageArea(h * (1 - t)),
                      ),
                      Positioned(
                        top: 0,
                        bottom: 0,
                        left: dividerX,
                        width: 1,
                        child: Opacity(opacity: t, child: Container(color: pal.soft)),
                      ),
                      Positioned(
                        top: 0,
                        bottom: 0,
                        left: sideX,
                        width: sideW,
                        child: IgnorePointer(
                          ignoring: t < 0.5,
                          child: Opacity(
                            opacity: t,
                            child: SafeArea(
                              left: !right,
                              right: right,
                              bottom: false,
                              child: SideBar(tab: tab, onTab: (i) => setState(() => tab = i), onWrite: onWriteFrom),
                            ),
                          ),
                        ),
                      ),
                      // 底部悬浮栏：竖屏时在底部，横屏时向下滑出
                      Positioned(
                        left: 0,
                        right: 0,
                        bottom: -h * t,
                        child: IgnorePointer(
                          ignoring: t > 0.5,
                          child: Opacity(
                            opacity: 1 - t,
                            child: SafeArea(
                              top: false,
                              child: BottomBar(
                                tab: tab,
                                onTab: (i) => setState(() => tab = i),
                                // 注意：这里的回调拿到的是 BottomBar 子树内的 context（位于 Navigator 之下）
                                onWrite: (ctx) => openEditor(ctx, store, changed),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
            );
          },
        ),
      ),
        ),
      ),
      ),
    );
  }
}

/// 横屏侧栏：顶部时间与电量，中间写日记按钮，下方竖排四个标签（可按住滑块上下拖动，与竖屏底栏同款）
/// 整块内容按可用高度与宽度等比缩放（FittedBox），保证在矮屏或窄屏上也能一口气完整显示。
class SideBar extends StatefulWidget {
  const SideBar({super.key, required this.tab, required this.onTab, required this.onWrite});

  final int tab;
  final ValueChanged<int> onTab;
  final void Function(BuildContext context) onWrite;

  static const double width = 92;
  static const double _innerWidth = 76;
  static const double _tabH = 58;
  static const double _gap = 8;
  static const double _pitch = _tabH + _gap;
  static const double _tabsH = 4 * _tabH + 3 * _gap;

  @override
  State<SideBar> createState() => _SideBarState();
}

class _SideBarState extends State<SideBar> {
  static const _channel = MethodChannel('shuyi/system');
  Timer? _timer;
  DateTime _now = DateTime.now();
  int? _battery;

  /// 拖动中滑块的中心 y（侧栏标签区坐标）；null 表示未拖动
  double? _dragY;

  @override
  void initState() {
    super.initState();
    _refresh();
    _timer = Timer.periodic(const Duration(seconds: 30), (_) => _refresh());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  /// 电量仅在安卓显示；电脑版不读取也不显示
  bool get _showBattery => defaultTargetPlatform == TargetPlatform.android;

  Future<void> _refresh() async {
    int? level;
    if (_showBattery) {
      try {
        level = await _channel.invokeMethod<int>('batteryLevel');
      } catch (_) {
        level = null;
      }
    }
    if (!mounted) return;
    setState(() {
      _now = DateTime.now();
      _battery = (level != null && level >= 0) ? level : null;
    });
  }

  int _nearest(double y) {
    var best = 0;
    var bestD = double.infinity;
    for (var i = 0; i < 4; i++) {
      final c = i * SideBar._pitch + SideBar._tabH / 2;
      final d = (y - c).abs();
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  void _select(int i) {
    if (i != widget.tab) widget.onTab(i);
  }

  Widget _tabContent(int i, bool active) {
    final color = active ? pal.deep : pal.muted;
    return AnimatedScale(
      scale: active ? 1.06 : 1,
      duration: kMid,
      curve: Curves.easeOutBack,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        mainAxisSize: MainAxisSize.max,
        children: [
          Icon(active ? BottomBar.activeIcons[i] : BottomBar.icons[i], size: 22, color: color),
          const SizedBox(height: 2),
          AnimatedDefaultTextStyle(
            duration: kFast,
            style: TextStyle(fontSize: 11, color: color, fontWeight: active ? FontWeight.w700 : FontWeight.w400),
            child: ScriptText(BottomBar.labels[i]),
          ),
        ],
      ),
    );
  }

  Widget _tabsBlock() {
    final dragging = _dragY != null;
    final shown = dragging ? _nearest(_dragY!) : widget.tab;
    final indicatorTop = dragging
        ? (_dragY! - SideBar._tabH / 2).clamp(0.0, SideBar._tabsH - SideBar._tabH).toDouble()
        : shown * SideBar._pitch;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapUp: (d) => _select(_nearest(d.localPosition.dy)),
      onVerticalDragStart: (d) => setState(() => _dragY = d.localPosition.dy),
      onVerticalDragUpdate: (d) => setState(() => _dragY = d.localPosition.dy),
      onVerticalDragCancel: () => setState(() => _dragY = null),
      onVerticalDragEnd: (d) {
        final v = d.primaryVelocity ?? 0;
        final y = _dragY ?? widget.tab * SideBar._pitch + SideBar._tabH / 2;
        // 快速滑动：切到相邻标签；否则吸附到滑块所在的最近标签
        final target = v.abs() > 500 ? (widget.tab + (v < 0 ? -1 : 1)).clamp(0, 3).toInt() : _nearest(y);
        setState(() => _dragY = null);
        _select(target);
      },
      child: SizedBox(
        width: SideBar._innerWidth,
        height: SideBar._tabsH,
        child: Stack(
          children: [
            AnimatedPositioned(
              duration: dragging ? Duration.zero : kMid,
              curve: Curves.easeOutCubic,
              top: indicatorTop,
              left: 0,
              right: 0,
              height: SideBar._tabH,
              child: DecoratedBox(decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(18))),
            ),
            Column(
              children: [
                for (var i = 0; i < 4; i++) ...[
                  if (i > 0) const SizedBox(height: SideBar._gap),
                  SizedBox(height: SideBar._tabH, width: SideBar._innerWidth, child: _tabContent(i, shown == i)),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final time = '${two(_now.hour)}:${two(_now.minute)}';
    return LayoutBuilder(
      builder: (context, c) => FittedBox(
        fit: BoxFit.scaleDown,
        alignment: Alignment.topCenter,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 12, 8, 12),
          child: SizedBox(
            width: SideBar._innerWidth,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(time, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: pal.ink, fontFeatures: const [FontFeature.tabularFigures()])),
                const SizedBox(height: 4),
                if (_showBattery) ...[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.battery_std_rounded, size: 14, color: pal.muted),
                      const SizedBox(width: 3),
                      Text(_battery == null ? '--' : '$_battery%', style: TextStyle(fontSize: 12, color: pal.muted)),
                    ],
                  ),
                  const SizedBox(height: 18),
                ] else
                  const SizedBox(height: 14),
                Builder(
                  builder: (btnContext) => PressScale(
                    scale: 0.9,
                    onTap: () => widget.onWrite(btnContext),
                    child: Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: pal.primary,
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white, width: 3),
                        boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 10, offset: Offset(0, 4))],
                      ),
                      child: const Icon(Icons.edit_outlined, color: Colors.white, size: 22),
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                ScriptText('记录', style: TextStyle(fontSize: 11, color: pal.deep, fontWeight: FontWeight.w700)),
                const SizedBox(height: 16),
                _tabsBlock(),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 底栏背景模糊：电脑版不做（大窗口下每帧模糊耗时，是掉帧来源），改用更不透明的纯色
class _GlassBlur extends StatelessWidget {
  const _GlassBlur({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => kDesktopUi
      ? child
      : BackdropFilter(filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16), child: child);
}

/// 应用内滚动反馈：无原生光晕，到边界时内容回弹
class ShuyiScrollBehavior extends MaterialScrollBehavior {
  const ShuyiScrollBehavior();

  @override
  Widget buildOverscrollIndicator(BuildContext context, Widget child, ScrollableDetails details) => child;

  // 电脑版允许按住鼠标拖动列表（默认只有触摸、手写笔可以拖动）
  @override
  Set<PointerDeviceKind> get dragDevices => const {
        PointerDeviceKind.touch,
        PointerDeviceKind.mouse,
        PointerDeviceKind.stylus,
        PointerDeviceKind.invertedStylus,
        PointerDeviceKind.trackpad,
        PointerDeviceKind.unknown,
      };

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) => const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics());
}

/// 底部导航（悬浮、毛玻璃）：四个标签 + 中间的写日记按钮（独立，不参与滑块）
/// 滑块可以按住拖动，跟着手指走，松手吸附到最近的标签；快速滑动会直接切到下一个/上一个标签。
class BottomBar extends StatefulWidget {
  const BottomBar({super.key, required this.tab, required this.onTab, required this.onWrite});

  final int tab;
  final ValueChanged<int> onTab;
  final void Function(BuildContext context) onWrite;

  static const List<String> labels = ['日记', '日历', '书包', '设定'];
  static const List<IconData> icons = [Icons.menu_book_outlined, Icons.calendar_month_outlined, Icons.backpack_outlined, Icons.settings_outlined];
  static const List<IconData> activeIcons = [Icons.menu_book, Icons.calendar_month, Icons.backpack, Icons.settings];

  /// 四个标签在五等分槽位中的索引（中间第 3 个槽位留给写日记）
  static const List<int> slotOf = [0, 1, 3, 4];

  /// 底栏占用高度（不含系统底部内边距），页面列表需要留出这段空间
  static const double height = 96;

  @override
  State<BottomBar> createState() => _BottomBarState();
}

class _BottomBarState extends State<BottomBar> {
  /// 拖动中滑块的中心 x（胶囊内坐标）；null 表示未拖动
  double? _dragX;

  static const double _pad = 6;

  int _nearest(double x, double w) {
    final slotW = (w - _pad * 2) / 5;
    var best = 0;
    var bestD = double.infinity;
    for (var i = 0; i < 4; i++) {
      final c = _pad + (BottomBar.slotOf[i] + 0.5) * slotW;
      final d = (x - c).abs();
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  void _select(int i) {
    if (i != widget.tab) widget.onTab(i);
  }

  Widget _item(int i, bool active) {
    final color = active ? pal.deep : pal.muted;
    return Expanded(
      child: PressScale(
        onTap: () => _select(i),
        scale: 0.92,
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
                child: Icon(active ? BottomBar.activeIcons[i] : BottomBar.icons[i], key: ValueKey(active), size: 22, color: color),
              ),
            ),
            const SizedBox(height: 1),
            AnimatedDefaultTextStyle(
              duration: kFast,
              style: TextStyle(fontSize: 11, color: color, fontWeight: active ? FontWeight.w700 : FontWeight.w400),
              child: ScriptText(BottomBar.labels[i]),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: BottomBar.height,
      child: Stack(
        children: [
          Positioned(
            left: 14,
            right: 14,
            bottom: 10,
            height: 64,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: _GlassBlur(
                child: Stack(
                  children: [
                  // 背景只负责绘制，不拦截触摸：手指落在栏附近时，滑动会传给下面的列表
                  Positioned.fill(
                    child: IgnorePointer(
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: pal.card.withOpacity(kDesktopUi ? 0.96 : 0.78),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: pal.soft, width: 1),
                          boxShadow: const [BoxShadow(color: Color(0x1A000000), blurRadius: 14, offset: Offset(0, 4))],
                        ),
                      ),
                    ),
                  ),
                  LayoutBuilder(
                    builder: (context, c) {
                      final w = c.maxWidth;
                      final slotW = (w - _pad * 2) / 5;
                      final indicatorW = slotW - 8;
                      final dragging = _dragX != null;
                      final shown = dragging ? _nearest(_dragX!, w) : widget.tab;
                      final targetLeft = _pad + BottomBar.slotOf[shown] * slotW + 4;
                      final left = dragging ? (_dragX! - indicatorW / 2).clamp(_pad + 2, w - _pad - 2 - indicatorW).toDouble() : targetLeft;
                      return GestureDetector(
                        // 透明：空白处的滑动穿透到下面的列表；标签与滑块仍可拖动/点击
                        behavior: HitTestBehavior.translucent,
                        onHorizontalDragStart: (d) => setState(() => _dragX = d.localPosition.dx),
                        onHorizontalDragUpdate: (d) => setState(() => _dragX = d.localPosition.dx),
                        onHorizontalDragCancel: () => setState(() => _dragX = null),
                        onHorizontalDragEnd: (d) {
                          final v = d.primaryVelocity ?? 0;
                          final x = _dragX ?? targetLeft + indicatorW / 2;
                          // 快速滑动：切到相邻标签；否则吸附到滑块所在的最近标签
                          final target = v.abs() > 500 ? (widget.tab + (v < 0 ? 1 : -1)).clamp(0, 3).toInt() : _nearest(x, w);
                          setState(() => _dragX = null);
                          _select(target);
                        },
                        child: Stack(
                          children: [
                            // 滑块：拖动时直接跟手，松手后动画吸附
                            AnimatedPositioned(
                              duration: dragging ? Duration.zero : kMid,
                              curve: Curves.easeOutCubic,
                              top: _pad,
                              bottom: _pad,
                              left: left,
                              width: indicatorW,
                              child: Container(decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(999))),
                            ),
                            Padding(
                              padding: const EdgeInsets.symmetric(horizontal: _pad, vertical: _pad),
                              child: Row(
                                children: [
                                  _item(0, shown == 0),
                                  _item(1, shown == 1),
                                  const Expanded(child: SizedBox()),
                                  _item(2, shown == 2),
                                  _item(3, shown == 3),
                                ],
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                  ],
                ),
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
                  onTap: () => widget.onWrite(btnContext),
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
          // 写日记按钮下方的文字
          Positioned(
            bottom: 14,
            left: 0,
            right: 0,
            child: IgnorePointer(
              child: Center(
                child: SizedBox(
                  width: 74,
                  child: Align(
                    alignment: Alignment.center,
                    child: ScriptText('记录', style: TextStyle(fontSize: 11, color: pal.deep, fontWeight: FontWeight.w700)),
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
