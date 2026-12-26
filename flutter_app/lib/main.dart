import 'dart:io';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'bridge.dart';
import 'models.dart';
import 'pages/browse.dart';
import 'pages/library.dart';
import 'pages/settings.dart';
import 'pages/updates_history.dart';
import 'pages/detail_reader.dart';
import 'theme.dart';
import 'widgets.dart';
import 'window_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await WindowService.init(); // 仅桌面端生效，内部已判平台
  runApp(const AetherApp());
}

/// Aether 全局 Flutter UI：Android + Windows 同一套视觉与导航。
/// 数据经 [AetherRepository] 注入；演示构建用 Mock，正式版替换为桥接实现。
class AetherApp extends StatefulWidget {
  const AetherApp({super.key});

  @override
  State<AetherApp> createState() => _AetherAppState();
}

class _AetherAppState extends State<AetherApp> {
  final AetherRepository _repo = MockAetherRepository();
  late final ValueNotifier<AetherSettings> _settings;

  @override
  void initState() {
    super.initState();
    final brightness =
        WidgetsBinding.instance.platformDispatcher.platformBrightness;
    _settings = ValueNotifier(
      AetherSettings(paletteId: initialPaletteId(brightness)),
    );
    _settings.addListener(_applyOrientation);
    WidgetsBinding.instance.addPostFrameCallback((_) => _applyOrientation());
  }

  void _applyOrientation() {
    if (!Platform.isAndroid) return; // 方向锁定只对移动端有意义；桌面由窗口决定
    final mode = _settings.value.orientationMode;
    final orientations = switch (mode) {
      OrientationMode.portrait => const [
        DeviceOrientation.portraitUp,
        DeviceOrientation.portraitDown,
      ],
      OrientationMode.landscape => const [
        DeviceOrientation.landscapeLeft,
        DeviceOrientation.landscapeRight,
      ],
      OrientationMode.auto => DeviceOrientation.values,
    };
    SystemChrome.setPreferredOrientations(orientations);
  }

  @override
  void dispose() {
    _settings.removeListener(_applyOrientation);
    _settings.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<AetherSettings>(
      valueListenable: _settings,
      builder: (context, settings, _) {
        final palette = settings.palette;
        final overlayStyle = SystemUiOverlayStyle(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: palette.dark
              ? Brightness.light
              : Brightness.dark,
          statusBarBrightness: palette.dark
              ? Brightness.light
              : Brightness.dark,
          systemNavigationBarColor: palette.bg,
          systemNavigationBarIconBrightness: palette.dark
              ? Brightness.light
              : Brightness.dark,
        );
        return MaterialApp(
          title: 'Aether',
          debugShowCheckedModeBanner: false,
          theme: palette.toThemeData(),
          builder: (context, child) {
            return AetherScope(
              notifier: _settings,
              child: AnnotatedRegion<SystemUiOverlayStyle>(
                value: overlayStyle,
                child: ScrollConfiguration(
                  behavior: AetherScrollBehavior(),
                  child: child ?? const SizedBox.shrink(),
                ),
              ),
            );
          },
          home: AetherShell(repo: _repo),
        );
      },
    );
  }
}

const List<NavTab> _tabs = [
  NavTab(
    icon: Icons.menu_book_outlined,
    activeIcon: Icons.menu_book_rounded,
    label: '书库',
  ),
  NavTab(
    icon: Icons.new_releases_outlined,
    activeIcon: Icons.new_releases_rounded,
    label: '更新',
    badge: 5,
  ),
  NavTab(
    icon: Icons.history_rounded,
    activeIcon: Icons.history_rounded,
    label: '历史',
  ),
  NavTab(
    icon: Icons.explore_outlined,
    activeIcon: Icons.explore_rounded,
    label: '探索',
  ),
  NavTab(
    icon: Icons.settings_outlined,
    activeIcon: Icons.settings_rounded,
    label: '设定',
  ),
];

class AetherShell extends StatefulWidget {
  final AetherRepository repo;

  const AetherShell({super.key, required this.repo});

  @override
  State<AetherShell> createState() => _AetherShellState();
}

class _AetherShellState extends State<AetherShell> {
  int _tab = 0;
  final GlobalKey<LibraryPageState> _libraryKey = GlobalKey<LibraryPageState>();

  void _select(int index) {
    if (index == _tab) return;
    setState(() => _tab = index.clamp(0, _tabs.length - 1));
  }

  void _openSearch() {
    Navigator.of(context).push(aetherSlideRoute(SearchPage(repo: widget.repo)));
  }

  void _openManga(MangaItem manga) {
    Navigator.of(
      context,
    ).push(aetherSlideRoute(MangaDetailsPage(manga: manga, repo: widget.repo)));
  }

  /// Esc 行为（分册 10 §10.4）：有页面栈先退栈；顶层回第一个标签（现 Android 行为）。
  void _onEscape() {
    final nav = Navigator.of(context);
    if (nav.canPop()) {
      nav.maybePop();
    } else {
      _select(0);
    }
  }

  void _onArrow(int dir) {
    // 推入页（阅读器/搜索等）自己处理方向键，主壳层不抢占。
    if (Navigator.of(context).canPop()) return;
    switch (_tab) {
      case 0:
        _libraryKey.currentState?.toggleView(dir);
      default:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final settings = AetherScope.settingsOf(context);
    return LayoutBuilder(
      builder: (context, constraints) {
        // 分册的 auto 模式按布局宽高判断横竖屏；宽窗再换侧栏。
        final effectiveLandscape = switch (settings.orientationMode) {
          OrientationMode.portrait => false,
          OrientationMode.landscape => true,
          OrientationMode.auto => constraints.maxWidth > constraints.maxHeight,
        };
        final rail = constraints.maxWidth >= 640 && effectiveLandscape;
        final shortcuts = CallbackShortcuts(
          bindings: {
            const SingleActivator(
              LogicalKeyboardKey.digit1,
              control: true,
            ): () =>
                _select(0),
            const SingleActivator(
              LogicalKeyboardKey.digit2,
              control: true,
            ): () =>
                _select(1),
            const SingleActivator(
              LogicalKeyboardKey.digit3,
              control: true,
            ): () =>
                _select(2),
            const SingleActivator(
              LogicalKeyboardKey.digit4,
              control: true,
            ): () =>
                _select(3),
            const SingleActivator(
              LogicalKeyboardKey.digit5,
              control: true,
            ): () =>
                _select(4),
            const SingleActivator(
              LogicalKeyboardKey.comma,
              control: true,
            ): () =>
                _select(4),
            const SingleActivator(LogicalKeyboardKey.tab, control: true): () =>
                _select((_tab + 1) % _tabs.length),
            const SingleActivator(
              LogicalKeyboardKey.tab,
              control: true,
              shift: true,
            ): () =>
                _select((_tab - 1 + _tabs.length) % _tabs.length),
            const SingleActivator(LogicalKeyboardKey.keyF, control: true):
                _openSearch,
            const SingleActivator(LogicalKeyboardKey.escape): _onEscape,
            const SingleActivator(LogicalKeyboardKey.arrowLeft): () =>
                _onArrow(-1),
            const SingleActivator(LogicalKeyboardKey.arrowRight): () =>
                _onArrow(1),
          },
          child: Focus(
            autofocus: false,
            child: Listener(
              onPointerDown: (event) {
                if (event.buttons == kBackMouseButton) _onEscape();
                if (event.buttons == kForwardMouseButton) {
                  _select((_tab + 1) % _tabs.length);
                }
              },
              child: _buildLayout(
                rail: rail,
                sideRight: settings.sideBarOnRight,
              ),
            ),
          ),
        );
        return shortcuts;
      },
    );
  }

  Widget _buildLayout({required bool rail, required bool sideRight}) {
    final p = AetherScope.paletteOf(context);
    final content = _TabHost(
      tab: _tab,
      railVisible: rail,
      libraryKey: _libraryKey,
      repo: widget.repo,
      onOpenManga: _openManga,
      onOpenSearch: _openSearch,
    );
    if (rail) {
      final railWidget = _SideRail(tabs: _tabs, index: _tab, onSelect: _select);
      final divider = Container(width: 1, color: p.soft);
      return Row(
        children: sideRight
            ? [Expanded(child: content), divider, railWidget]
            : [railWidget, divider, Expanded(child: content)],
      );
    }
    return Stack(
      children: [
        Positioned.fill(child: content),
        _FloatingBottomBar(tabs: _tabs, index: _tab, onSelect: _select),
      ],
    );
  }
}

/// 标签页宿主（分册 12 §12.2）：状态常驻；
/// 手机：280ms 淡入 + 0.025 位移；桌面：Offstage 即时切换（无离屏合成）。
class _TabHost extends StatelessWidget {
  final int tab;
  final bool railVisible;
  final GlobalKey<LibraryPageState> libraryKey;
  final AetherRepository repo;
  final ValueChanged<MangaItem> onOpenManga;
  final VoidCallback onOpenSearch;

  const _TabHost({
    required this.tab,
    required this.railVisible,
    required this.libraryKey,
    required this.repo,
    required this.onOpenManga,
    required this.onOpenSearch,
  });

  @override
  Widget build(BuildContext context) {
    final pages = <Widget>[
      LibraryPage(
        key: libraryKey,
        repo: repo,
        railVisible: railVisible,
        onOpenManga: onOpenManga,
        onOpenSearch: onOpenSearch,
      ),
      UpdatesPage(repo: repo, railVisible: railVisible),
      HistoryPage(repo: repo, railVisible: railVisible),
      ExplorePage(
        repo: repo,
        railVisible: railVisible,
        onOpenSearch: onOpenSearch,
      ),
      SettingsPage(railVisible: railVisible),
    ];
    if (kDesktopUi) {
      return Stack(
        children: [
          for (var i = 0; i < pages.length; i++)
            Offstage(
              key: ValueKey<int>(i),
              offstage: i != tab,
              child: TickerMode(enabled: i == tab, child: pages[i]),
            ),
        ],
      );
    }
    return Stack(
      children: [
        for (var i = 0; i < pages.length; i++)
          Positioned.fill(
            key: ValueKey<int>(i),
            child: IgnorePointer(
              ignoring: i != tab,
              child: ExcludeSemantics(
                excluding: i != tab,
                child: AnimatedOpacity(
                  opacity: i == tab ? 1 : 0,
                  duration: AetherMotion.mid,
                  curve: AetherMotion.enterCurve,
                  child: AnimatedSlide(
                    offset: Offset(0, i == tab ? 0 : 0.025),
                    duration: AetherMotion.mid,
                    curve: AetherMotion.enterCurve,
                    child: pages[i],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// 悬浮胶囊底栏（现 SlidingBottomNavigationView 的 Flutter 版）：
/// 左右各 14、底部 10、高 64、圆角 999；滑块可拖动，松手 280ms 吸附（V15 已核定），
/// 快速横滑（>500）直接切相邻标签（分册 10 §10.1）；空白区触摸穿透到列表。
class _FloatingBottomBar extends StatefulWidget {
  final List<NavTab> tabs;
  final int index;
  final ValueChanged<int> onSelect;

  const _FloatingBottomBar({
    required this.tabs,
    required this.index,
    required this.onSelect,
  });

  @override
  State<_FloatingBottomBar> createState() => _FloatingBottomBarState();
}

class _FloatingBottomBarState extends State<_FloatingBottomBar> {
  double? _dragFraction;
  double _barWidth = 0;

  double get _slotWidth =>
      _barWidth <= 0 ? 0 : (_barWidth - 12) / widget.tabs.length;
  double get _fraction => _dragFraction ?? widget.index.toDouble();

  void _onDragStart(DragStartDetails details) {
    setState(() => _dragFraction = widget.index.toDouble());
  }

  void _onDragUpdate(DragUpdateDetails details) {
    if (_slotWidth <= 0) return;
    setState(() {
      _dragFraction =
          ((_dragFraction ?? widget.index.toDouble()) +
                  (details.primaryDelta ?? 0) / _slotWidth)
              .clamp(0, widget.tabs.length - 1);
    });
  }

  void _onDragEnd(DragEndDetails details) {
    final velocity = details.primaryVelocity ?? 0;
    final int target;
    if (velocity.abs() > 500) {
      target = (widget.index + (velocity > 0 ? 1 : -1)).clamp(
        0,
        widget.tabs.length - 1,
      );
    } else {
      target = _fraction.round().clamp(0, widget.tabs.length - 1);
    }
    setState(() => _dragFraction = null);
    widget.onSelect(target);
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    return Positioned(
      left: AetherDimens.screenPadding - 2,
      right: AetherDimens.screenPadding - 2,
      bottom: bottomInset + 10,
      height: AetherDimens.bottomBarCapsuleHeight,
      child: LayoutBuilder(
        builder: (context, constraints) {
          _barWidth = constraints.maxWidth;
          final slot = _slotWidth;
          final indicatorColor =
              Color.lerp(p.primary, p.card, 0.72) ?? p.primary;
          final capsuleColor = kDesktopUi
              ? p.card.withValues(alpha: 0.96)
              : p.card.withValues(alpha: 0.78);
          return blurOrSolid(
            palette: p,
            child: Container(
              decoration: BoxDecoration(
                color: capsuleColor,
                borderRadius: BorderRadius.circular(999),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x14000000),
                    blurRadius: 12,
                    offset: Offset(0, 4),
                  ),
                ],
              ),
              child: GestureDetector(
                onHorizontalDragStart: _onDragStart,
                onHorizontalDragUpdate: _onDragUpdate,
                onHorizontalDragEnd: _onDragEnd,
                child: Stack(
                  children: [
                    AnimatedPositioned(
                      duration: _dragFraction == null
                          ? AetherMotion.snap
                          : Duration.zero,
                      curve: AetherMotion.enterCurve,
                      left: 6 + _fraction * slot + 2,
                      top: 6,
                      bottom: 6,
                      width: slot - 4,
                      child: Container(
                        decoration: BoxDecoration(
                          color: indicatorColor,
                          borderRadius: BorderRadius.circular(999),
                        ),
                      ),
                    ),
                    Row(
                      children: [
                        for (var i = 0; i < widget.tabs.length; i++)
                          Expanded(
                            child: GestureDetector(
                              behavior: HitTestBehavior.opaque,
                              onTap: () => widget.onSelect(i),
                              child: _barItem(
                                context,
                                widget.tabs[i],
                                i == widget.index,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _barItem(BuildContext context, NavTab tab, bool active) {
    final p = pal(context);
    return PressScale(
      scale: 0.92,
      onTap: () => widget.onSelect(_tabs.indexOf(tab)),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                AnimatedScale(
                  scale: active ? 1.08 : 1,
                  duration: AetherMotion.mid,
                  curve: AetherMotion.backCurve,
                  child: Icon(
                    active ? tab.activeIcon : tab.icon,
                    size: 24,
                    color: active ? p.deep : p.muted,
                  ),
                ),
                if (tab.badge > 0)
                  Positioned(
                    right: -8,
                    top: -4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 4,
                        vertical: 1,
                      ),
                      decoration: BoxDecoration(
                        color: p.primary,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '${tab.badge}',
                        style: TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w700,
                          color: p.onPrimary,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 2),
            AnimatedDefaultTextStyle(
              duration: AetherMotion.fast,
              style: TextStyle(
                fontSize: 11,
                fontWeight: active ? FontWeight.w700 : FontWeight.w400,
                color: active ? p.deep : p.muted,
              ),
              child: Text(tab.label),
            ),
          ],
        ),
      ),
    );
  }
}

/// 横屏/宽窗侧栏（分册 06 §6.3）：宽 92、内宽 76、标签高 58、间隙 8，可左右互换。
class _SideRail extends StatelessWidget {
  final List<NavTab> tabs;
  final int index;
  final ValueChanged<int> onSelect;

  const _SideRail({
    required this.tabs,
    required this.index,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    final topInset = MediaQuery.paddingOf(context).top;
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    return Container(
      width: AetherDimens.railWidth,
      color: p.card.withValues(alpha: kDesktopUi ? 0.96 : 1),
      child: SafeArea(
        top: false,
        bottom: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(8, topInset + 12, 8, bottomInset + 12),
          child: Column(
            children: [
              for (var i = 0; i < tabs.length; i++) ...[
                if (i > 0) const SizedBox(height: AetherDimens.railGap),
                _railTab(context, tabs[i], i == index, () => onSelect(i)),
              ],
              const Spacer(),
              Text(
                'Aether',
                style: TextStyle(
                  fontSize: 11,
                  color: p.muted,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _railTab(
    BuildContext context,
    NavTab tab,
    bool active,
    VoidCallback onTap,
  ) {
    final p = pal(context);
    return PressScale(
      scale: 0.94,
      onTap: onTap,
      child: AnimatedContainer(
        duration: AetherMotion.fast,
        curve: AetherMotion.enterCurve,
        width: AetherDimens.railInnerWidth,
        height: AetherDimens.railTabHeight,
        decoration: BoxDecoration(
          color: active
              ? (Color.lerp(p.primary, p.card, 0.72) ?? p.primary)
              : Colors.transparent,
          borderRadius: BorderRadius.circular(18),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                AnimatedScale(
                  scale: active ? 1.08 : 1,
                  duration: AetherMotion.mid,
                  curve: AetherMotion.backCurve,
                  child: Icon(
                    active ? tab.activeIcon : tab.icon,
                    size: 24,
                    color: active ? p.deep : p.muted,
                  ),
                ),
                if (tab.badge > 0)
                  Positioned(
                    right: -8,
                    top: -4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 4,
                        vertical: 1,
                      ),
                      decoration: BoxDecoration(
                        color: p.primary,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '${tab.badge}',
                        style: TextStyle(
                          fontSize: 9,
                          fontWeight: FontWeight.w700,
                          color: p.onPrimary,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              tab.label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: active ? FontWeight.w700 : FontWeight.w400,
                color: active ? p.deep : p.muted,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
