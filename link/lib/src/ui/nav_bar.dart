import 'dart:io';
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';

import '../theme.dart';
import 'widgets.dart';

/// 导航项：未选中图标、选中图标与文字。
class NavItem {
  const NavItem(this.icon, this.activeIcon, this.label);

  final IconData icon;
  final IconData activeIcon;
  final String label;
}

/// 竖屏底部悬浮栏。
/// 点按切换；按住滑块后左右拖动，滑块跟手，松手吸附到最近的标签；快速滑动则切到相邻标签。
class AppBottomBar extends StatefulWidget {
  const AppBottomBar({super.key, required this.items, required this.index, required this.onChanged});

  /// 栏占用的总高度 96（与书忆一致）：胶囊高 64，左右各 14，底部 10；上方 22 为内容可滑到的留白。
  static const double height = 96;

  final List<NavItem> items;
  final int index;
  final ValueChanged<int> onChanged;

  @override
  State<AppBottomBar> createState() => _AppBottomBarState();
}

class _AppBottomBarState extends State<AppBottomBar> {
  /// 拖动中滑块的中心 x（胶囊内坐标）；null 表示未拖动。
  double? _dragX;

  static const double _pad = 5;

  /// 选中块上下留白：胶囊 64 高，选中块 44 高，与书忆一致。
  static const double _vInset = 10;

  /// 选中块宽度上限：只包住图标与文字，不占满整个槽位。
  static const double _indicatorMaxW = 56;

  int _nearest(double x, double w) {
    final n = widget.items.length;
    final slotW = (w - _pad * 2) / n;
    var best = 0;
    var bestD = double.infinity;
    for (var i = 0; i < n; i++) {
      final c = _pad + (i + 0.5) * slotW;
      final d = (x - c).abs();
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  void _select(int i) {
    if (i != widget.index) widget.onChanged(i);
  }

  Widget _item(int i, bool active) {
    final item = widget.items[i];
    final color = active ? context.pal.primary : context.pal.muted;
    return Expanded(
      child: PressScale(
        scale: 0.92,
        onTap: () => _select(i),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedScale(
              scale: active ? 1.05 : 1,
              duration: kMid,
              curve: Curves.easeOutCubic,
              child: AnimatedSwitcher(
                duration: kFast,
                transitionBuilder: (child, anim) => ScaleTransition(
                  scale: anim,
                  child: FadeTransition(opacity: anim, child: child),
                ),
                child: Icon(
                  active ? item.activeIcon : item.icon,
                  key: ValueKey<bool>(active),
                  size: 20,
                  color: color,
                ),
              ),
            ),
            const SizedBox(height: 1),
            AnimatedDefaultTextStyle(
              duration: kFast,
              style: TextStyle(
                fontSize: 11,
                color: color,
                fontWeight: active ? FontWeight.w700 : FontWeight.w400,
              ),
              child: Text(item.label),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.pal;
    final n = widget.items.length;
    // 独立重绘层：页面切换与滑块动画不会带动整条栏重绘。
    return RepaintBoundary(
      child: SizedBox(
        height: AppBottomBar.height,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 22, 14, 10),
          child: Container(
            height: 64,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(32),
              // 书忆规格：阴影 #1A000000，模糊 14，偏移 (0, 4)；仅底栏有 1px soft 描边。
              boxShadow: const [BoxShadow(color: Color(0x1A000000), blurRadius: 14, offset: Offset(0, 4))],
              border: Border.all(color: p.soft, width: 1),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(32),
            child: _pill(
              context,
              p,
              child: LayoutBuilder(
                builder: (context, c) {
                  final w = c.maxWidth;
                  final slotW = (w - _pad * 2) / n;
                  final indicatorW = (slotW - 12) < _indicatorMaxW ? slotW - 12 : _indicatorMaxW;
                  final dragging = _dragX != null;
                  final shown = dragging ? _nearest(_dragX!, w) : widget.index;
                  final targetLeft = _pad + shown * slotW + (slotW - indicatorW) / 2;
                  final left = dragging
                      ? (_dragX! - indicatorW / 2).clamp(_pad + 2, w - _pad - 2 - indicatorW).toDouble()
                      : targetLeft;
                  return GestureDetector(
                    // 透明：空白处的滑动仍可传给下面的页面内容
                    behavior: HitTestBehavior.translucent,
                    onHorizontalDragStart: (d) => setState(() => _dragX = d.localPosition.dx),
                    onHorizontalDragUpdate: (d) => setState(() => _dragX = d.localPosition.dx),
                    onHorizontalDragCancel: () => setState(() => _dragX = null),
                    onHorizontalDragEnd: (d) {
                      final v = d.primaryVelocity ?? 0;
                      final x = _dragX ?? targetLeft + indicatorW / 2;
                      final target = v.abs() > 500
                          ? (widget.index + (v < 0 ? 1 : -1)).clamp(0, n - 1).toInt()
                          : _nearest(x, w);
                      setState(() => _dragX = null);
                      _select(target);
                    },
                    child: Stack(
                      children: [
                        AnimatedPositioned(
                          duration: dragging ? Duration.zero : kMid,
                          curve: Curves.easeOutCubic,
                          top: _vInset,
                          bottom: _vInset,
                          left: left,
                          width: indicatorW,
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              color: p.soft,
                              borderRadius: BorderRadius.circular(22),
                            ),
                          ),
                        ),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: _pad, vertical: _pad),
                          child: Row(
                            children: [
                              for (var i = 0; i < n; i++) _item(i, shown == i),
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ),
        ),
      ),
      ),
    );
  }

  /// 胶囊底：与书忆一致的半透明。
  /// 手机：卡片色 0.78 透明度 + 背景模糊（sigma 16），让下方内容透出来。
  /// 电脑：0.96 不透明度、不做模糊，大窗口上逐帧模糊开销很大（书忆设计文档第 8 节）。
  Widget _pill(BuildContext context, AppPalette p, {required Widget child}) {
    final mobile = Platform.isAndroid || Platform.isIOS;
    // 深色纯黑模式下卡片色接近黑色，叠在黑底上看不出透明；适当往 soft 色提亮，模糊与透明才可见。
    final base = p.dark ? Color.alphaBlend(p.soft.withValues(alpha: 0.45), p.card) : p.card;
    final body = Container(
      color: base.withValues(alpha: mobile ? 0.78 : 0.96),
      child: child,
    );
    if (!mobile) return body;
    return BackdropFilter(
      filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
      child: body,
    );
  }
}

/// 横屏侧栏：贴边的竖向导航，支持上下拖动滑块。
class AppSideBar extends StatefulWidget {
  const AppSideBar({
    super.key,
    required this.items,
    required this.index,
    required this.onChanged,
  });

  /// 侧栏宽度。
  static const double width = 92;

  final List<NavItem> items;
  final int index;
  final ValueChanged<int> onChanged;

  @override
  State<AppSideBar> createState() => _AppSideBarState();
}

class _AppSideBarState extends State<AppSideBar> {
  double? _dragY;

  static const double _pad = 8;

  int _nearest(double y, double h) {
    final n = widget.items.length;
    final slotH = (h - _pad * 2) / n;
    var best = 0;
    var bestD = double.infinity;
    for (var i = 0; i < n; i++) {
      final c = _pad + (i + 0.5) * slotH;
      final d = (y - c).abs();
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  void _select(int i) {
    if (i != widget.index) widget.onChanged(i);
  }

  Widget _item(int i, bool active) {
    final item = widget.items[i];
    // 侧栏可读性：选中用 deep（亮暗两种模式都与底色形成足够对比），未选中用正文色，避免发灰看不清。
    final color = active ? context.pal.deep : context.pal.ink.withValues(alpha: 0.62);
    return Expanded(
      child: PressScale(
        scale: 0.92,
        onTap: () => _select(i),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedScale(
              scale: active ? 1.05 : 1,
              duration: kMid,
              curve: Curves.easeOutCubic,
              child: Icon(active ? item.activeIcon : item.icon, size: 24, color: color),
            ),
            const SizedBox(height: 4),
            AnimatedDefaultTextStyle(
              duration: kFast,
              style: TextStyle(
                fontSize: 12,
                color: color,
                fontWeight: active ? FontWeight.w700 : FontWeight.w500,
              ),
              child: Text(item.label),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.pal;
    final n = widget.items.length;
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 10, 8, 10),
      child: Container(
        width: AppSideBar.width - 16,
        decoration: BoxDecoration(
          color: p.card,
          borderRadius: BorderRadius.circular(kRadiusPill),
          boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 12, offset: Offset(0, 4))],
        ),
        child: LayoutBuilder(
          builder: (context, c) {
            final h = c.maxHeight;
            final slotH = (h - _pad * 2) / n;
            final indicatorH = slotH - 8;
            final dragging = _dragY != null;
            final shown = dragging ? _nearest(_dragY!, h) : widget.index;
            final targetTop = _pad + shown * slotH + 4;
            final top = dragging
                ? (_dragY! - indicatorH / 2).clamp(_pad + 2, h - _pad - 2 - indicatorH).toDouble()
                : targetTop;
            return GestureDetector(
              behavior: HitTestBehavior.translucent,
              onVerticalDragStart: (d) => setState(() => _dragY = d.localPosition.dy),
              onVerticalDragUpdate: (d) => setState(() => _dragY = d.localPosition.dy),
              onVerticalDragCancel: () => setState(() => _dragY = null),
              onVerticalDragEnd: (d) {
                final v = d.primaryVelocity ?? 0;
                final y = _dragY ?? targetTop + indicatorH / 2;
                final target = v.abs() > 500
                    ? (widget.index + (v < 0 ? 1 : -1)).clamp(0, n - 1).toInt()
                    : _nearest(y, h);
                setState(() => _dragY = null);
                _select(target);
              },
              child: Stack(
                children: [
                  AnimatedPositioned(
                    duration: dragging ? Duration.zero : kMid,
                    curve: Curves.easeOutCubic,
                    left: _pad,
                    right: _pad,
                    top: top,
                    height: indicatorH,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        // 选中底：主色的淡叠加，比 soft 更明显，在深色卡片上也能看清
                        color: p.primary.withValues(alpha: p.dark ? 0.24 : 0.16),
                        borderRadius: BorderRadius.circular(kRadiusPill),
                      ),
                    ),
                  ),
                  Positioned.fill(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: _pad, horizontal: 4),
                      child: Column(
                        children: [
                          for (var i = 0; i < n; i++) _item(i, shown == i),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}
