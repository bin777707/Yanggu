import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'script_text.dart';
import 'theme.dart';
import 'ui.dart';

export 'script_text.dart';

const Duration kFast = Duration(milliseconds: 180);
const Duration kMid = Duration(milliseconds: 280);

/// 电脑版（Windows/macOS/Linux）：动效只用位移，不做透明度叠加、模糊等需要离屏缓冲的效果，
/// 大窗口下每帧逐像素合成很耗时，是掉帧的主要来源。
final bool kDesktopUi = Platform.isWindows || Platform.isMacOS || Platform.isLinux;
const Duration kDesktopMid = Duration(milliseconds: 220);

/// Fluent Emoji（Microsoft，flat 风格）矢量图标，文件位于 assets/emoji
class Emo extends StatelessWidget {
  const Emo(this.name, {super.key, this.size = 18});

  final String name;
  final double size;

  @override
  Widget build(BuildContext context) {
    return SvgPicture.asset('assets/emoji/$name.svg', width: size, height: size);
  }
}

/// 按压时轻微缩放，松手触发 onTap（统一的可点击反馈）
class PressScale extends StatefulWidget {
  const PressScale({super.key, required this.child, this.onTap, this.scale = 0.96});

  final Widget child;
  final VoidCallback? onTap;
  final double scale;

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final tappable = widget.onTap != null;
    // 桌面端（Windows）：可点击元素悬停时显示手型光标；移动端无影响
    return MouseRegion(
      cursor: tappable ? SystemMouseCursors.click : MouseCursor.defer,
      child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: tappable ? (_) => setState(() => _down = true) : null,
      onTapUp: tappable
          ? (_) {
              setState(() => _down = false);
              widget.onTap!();
            }
          : null,
      onTapCancel: tappable ? () => setState(() => _down = false) : null,
      child: AnimatedScale(
        scale: _down ? widget.scale : 1,
        duration: const Duration(milliseconds: 120),
        curve: Curves.easeOut,
        child: widget.child,
      ),
      ),
    );
  }
}

/// 页面转场：淡入 + 从右侧轻微滑入
Route<T> slideRoute<T>(Widget page) {
  return PageRouteBuilder<T>(
    transitionDuration: const Duration(milliseconds: 320),
    reverseTransitionDuration: const Duration(milliseconds: 260),
    pageBuilder: (_, __, ___) => page,
    transitionsBuilder: (_, animation, __, child) {
      final curved = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
      return FadeTransition(
        opacity: curved,
        child: SlideTransition(
          position: Tween<Offset>(begin: const Offset(0.06, 0), end: Offset.zero).animate(curved),
          child: child,
        ),
      );
    },
  );
}

/// 轮播裁剪框：左右只裁到列宽外 16px（内容滑出时不越界到侧栏），上下完全不裁，卡片阴影得以完整显示
class _SlideClipper extends CustomClipper<Rect> {
  const _SlideClipper();

  @override
  Rect getClip(Size size) => Rect.fromLTRB(-16, -60, size.width + 16, size.height + 60);

  @override
  bool shouldReclip(covariant CustomClipper<Rect> oldClipper) => false;
}

/// 方向感知的翻页切换（与日历翻月一致）：dir 为 1 时新内容从右侧进入，-1 时从左侧进入；高度平滑过渡
Widget slideSwitcher({required Object key, required int dir, required Widget child}) {
  // 电脑版：只平移（每个子树单独的 RepaintBoundary，滑动时不重绘整页），去掉淡入淡出的离屏叠加
  // 整宽轮播：旧内容整体滑出、新内容从另一侧整体滑入，两者在裁剪框内不叠加（不透明的内容叠在一起会显得错乱）
  if (kDesktopUi) {
    return ClipRect(
      clipper: const _SlideClipper(),
      child: AnimatedSwitcher(
        duration: kDesktopMid,
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeInCubic,
        layoutBuilder: (current, previous) => Stack(
          alignment: Alignment.topCenter,
          children: [...previous, if (current != null) current],
        ),
        transitionBuilder: (c, a) {
          final incoming = c.key == ValueKey(key);
          final from = (incoming ? dir : -dir).toDouble();
          return RepaintBoundary(
            child: SlideTransition(position: Tween<Offset>(begin: Offset(from, 0), end: Offset.zero).animate(a), child: c),
          );
        },
        child: KeyedSubtree(key: ValueKey(key), child: child),
      ),
    );
  }
  return AnimatedSwitcher(
      duration: kMid,
      switchInCurve: Curves.easeOutCubic,
      switchOutCurve: Curves.easeInCubic,
      layoutBuilder: (current, previous) => Stack(
        alignment: Alignment.topCenter,
        children: [...previous, if (current != null) current],
      ),
      transitionBuilder: (c, a) {
        final incoming = c.key == ValueKey(key);
        final from = (incoming ? dir : -dir) * 0.14;
        return FadeTransition(
          opacity: a,
          child: SlideTransition(position: Tween<Offset>(begin: Offset(from, 0), end: Offset.zero).animate(a), child: c),
        );
      },
      child: KeyedSubtree(key: ValueKey(key), child: child),
  );
}

/// 视图切换（时光足迹 / 日记卡片）：只做淡入淡出，高度平滑过渡，避免内容横向或纵向跳动
Widget fadeSwitcher({required Object key, required Widget child}) {
  return AnimatedSwitcher(
      duration: kMid,
      switchInCurve: Curves.easeOut,
      switchOutCurve: Curves.easeIn,
      layoutBuilder: (current, previous) => Stack(
        alignment: Alignment.topCenter,
        children: [...previous, if (current != null) current],
      ),
      transitionBuilder: (c, a) => FadeTransition(opacity: a, child: c),
      child: KeyedSubtree(key: ValueKey(key), child: child),
  );
}

/// 列表内容切换：淡入并轻微上移
Widget fadeSlideSwitcher({required Widget child, required Object key}) {
  return AnimatedSwitcher(
    duration: kMid,
    switchInCurve: Curves.easeOutCubic,
    switchOutCurve: Curves.easeInCubic,
    transitionBuilder: (c, a) => FadeTransition(
      opacity: a,
      child: SlideTransition(position: Tween<Offset>(begin: const Offset(0, 0.02), end: Offset.zero).animate(a), child: c),
    ),
    child: KeyedSubtree(key: ValueKey(key), child: child),
  );
}

/// 统一卡片：白色圆角 20、柔和投影、内边距 14，点按时轻微缩放
Widget cardBox({required Widget child, EdgeInsets padding = const EdgeInsets.all(14), VoidCallback? onTap, Color? color}) {
  // RepaintBoundary：卡片内容变化或滚动时，阴影不随列表整体重绘
  final box = RepaintBoundary(
    child: AnimatedContainer(
      duration: kFast,
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? pal.card,
        borderRadius: BorderRadius.circular(20),
        // 两层阴影：远而柔的扩散层 + 贴近卡片的轻投影，边缘过渡自然
        boxShadow: const [
          BoxShadow(color: Color(0x0F000000), blurRadius: 28, spreadRadius: -4, offset: Offset(0, 10)),
          BoxShadow(color: Color(0x0D000000), blurRadius: 6, offset: Offset(0, 2)),
        ],
      ),
      child: child,
    ),
  );
  if (onTap == null) return box;
  return PressScale(onTap: onTap, scale: 0.985, child: box);
}

/// 44dp 最小点击热区
Widget tapArea({required Widget child, required VoidCallback onTap, double size = 44}) {
  return PressScale(
    onTap: onTap,
    scale: 0.88,
    child: SizedBox(width: size, height: size, child: Center(child: child)),
  );
}

Widget iconTap(IconData icon, VoidCallback onTap, {Color? color, double size = 24}) {
  return tapArea(child: Icon(icon, size: size, color: color ?? pal.ink), onTap: onTap);
}

/// 心情：彩色圆形底 + Fluent 表情
Widget moodBadge(String id) {
  if (id.isEmpty) return const SizedBox.shrink();
  final m = moodOf(id);
  return AnimatedContainer(
    duration: kMid,
    width: 34,
    height: 34,
    alignment: Alignment.center,
    decoration: BoxDecoration(color: Color.lerp(m.color, Colors.white, 0.84), shape: BoxShape.circle),
    child: Emo(m.icon, size: 22),
  );
}

/// 天气：Fluent 图标 + 文字标签
Widget weatherTag(String id) {
  if (id.isEmpty) return const SizedBox.shrink();
  final w = weatherOf(id);
  return Container(
    padding: const EdgeInsets.fromLTRB(6, 3, 9, 3),
    decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(8)),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Emo(w.icon, size: 14),
        const SizedBox(width: 4),
        ScriptText(w.label, style: TextStyle(fontSize: 11.5, color: pal.dark ? pal.ink : const Color(0xFF5F6B61))),
      ],
    ),
  );
}

Widget softPill(String label, {Color? bg, Color? fg, double size = 11}) {
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(color: bg ?? pal.soft, borderRadius: BorderRadius.circular(999)),
    child: ScriptText(label, style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: fg ?? pal.deep)),
  );
}

/// 正文预览：按宽度计算截断，避免「。…」
class Preview extends StatelessWidget {
  const Preview({super.key, required this.text, required this.lines, this.size = 14.5, this.color});

  final String text;
  final int lines;
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    // 不使用 LayoutBuilder：卡片位于 IntrinsicHeight 内，LayoutBuilder 不支持固有尺寸计算，
    // 会导致列表高度异常、滑到底部时整屏空白。省略号交给 maxLines + ellipsis 处理。
    final style = bodyStyle(size: size, color: color);
    return ScriptText(text, style: style, maxLines: lines, overflow: TextOverflow.ellipsis);
  }
}

/// 分段切换（时光足迹 / 日记卡片；写日记 / 写笔记）：白色滑块可以按住拖动，松手后自动吸附到最近的选项；点按也可切换
Widget segmented(List<String> labels, int index, ValueChanged<int> onChanged) =>
    _SnapSegmented(labels: labels, index: index, onChanged: onChanged);

class _SnapSegmented extends StatefulWidget {
  const _SnapSegmented({required this.labels, required this.index, required this.onChanged});

  final List<String> labels;
  final int index;
  final ValueChanged<int> onChanged;

  @override
  State<_SnapSegmented> createState() => _SnapSegmentedState();
}

class _SnapSegmentedState extends State<_SnapSegmented> with SingleTickerProviderStateMixin {
  late final AnimationController _ctl = AnimationController(vsync: this, duration: kMid);
  late final CurvedAnimation _curved = CurvedAnimation(parent: _ctl, curve: Curves.easeOutCubic);
  Tween<double> _tween = Tween<double>(begin: 0, end: 0);
  late double _pos = widget.index.toDouble(); // 滑块位置（小数，拖动时连续变化）
  bool _dragging = false;

  @override
  void initState() {
    super.initState();
    _ctl.addListener(() => setState(() => _pos = _tween.transform(_curved.value)));
  }

  @override
  void didUpdateWidget(covariant _SnapSegmented old) {
    super.didUpdateWidget(old);
    if (!_dragging && old.index != widget.index) _animateTo(widget.index.toDouble());
  }

  @override
  void dispose() {
    _curved.dispose();
    _ctl.dispose();
    super.dispose();
  }

  void _animateTo(double target) {
    _tween = Tween<double>(begin: _pos, end: target);
    _ctl.forward(from: 0);
  }

  /// 松手或点按后：吸附到目标选项，并通知外部
  void _settle(int target) {
    _dragging = false;
    final t = target.clamp(0, widget.labels.length - 1).toInt();
    _animateTo(t.toDouble());
    if (t != widget.index) widget.onChanged(t);
  }

  @override
  Widget build(BuildContext context) {
    final n = widget.labels.length;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(16)),
      child: SizedBox(
        height: 38,
        child: LayoutBuilder(builder: (ctx, c) {
          final segW = c.maxWidth / n;
          return GestureDetector(
            behavior: HitTestBehavior.opaque,
            onHorizontalDragStart: (_) {
              _ctl.stop();
              _dragging = true;
            },
            onHorizontalDragUpdate: (d) => setState(() => _pos = (_pos + d.delta.dx / segW).clamp(0.0, n - 1.0).toDouble()),
            onHorizontalDragEnd: (_) => _settle(_pos.round()),
            onHorizontalDragCancel: () => _settle(_pos.round()),
            onTapUp: (d) => _settle((d.localPosition.dx / segW).floor()),
            child: Stack(
              children: [
                Positioned(
                  left: _pos * segW,
                  top: 0,
                  bottom: 0,
                  width: segW,
                  child: Container(
                    decoration: BoxDecoration(
                      color: pal.card,
                      borderRadius: BorderRadius.circular(12),
                      boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 6, offset: Offset(0, 2))],
                    ),
                  ),
                ),
                Row(
                  children: [
                    for (var i = 0; i < n; i++)
                      Expanded(
                        child: Builder(builder: (_) {
                          // 离滑块越近，文字越接近选中样式（拖动时颜色与字重平滑过渡）
                          final w = (1 - (_pos - i).abs()).clamp(0.0, 1.0);
                          return Center(
                            child: ScriptText(
                              widget.labels[i],
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: w > 0.5 ? FontWeight.w700 : FontWeight.w400,
                                color: Color.lerp(Color.lerp(pal.ink, Colors.white, 0.35), pal.deep, w),
                              ),
                            ),
                          );
                        }),
                      ),
                  ],
                ),
              ],
            ),
          );
        }),
      ),
    );
  }
}

/// 选项按钮（心情、天气、分类、字体）
Widget choiceChip(String label, bool active, VoidCallback onTap, {String? icon, IconData? iconData}) {
  return PressScale(
    onTap: onTap,
    child: AnimatedContainer(
      duration: kFast,
      curve: Curves.easeOut,
      height: 40,
      alignment: Alignment.center,
      padding: const EdgeInsets.symmetric(horizontal: 10),
      decoration: BoxDecoration(
        color: active ? pal.soft : pal.card,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: active ? pal.primary : const Color(0xFFE2E7E2), width: 1.4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Emo(icon, size: 16), const SizedBox(width: 5)],
          if (iconData != null) ...[Icon(iconData, size: 16, color: pal.deep), const SizedBox(width: 4)],
          Flexible(
            child: ScriptText(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 13, fontWeight: active ? FontWeight.w700 : FontWeight.w400, color: active ? pal.deep : pal.ink),
            ),
          ),
        ],
      ),
    ),
  );
}

/// 等宽网格：每行固定列数，末行用空位补齐，左边缘严格对齐
Widget gridChips(List<Widget> items, int cols, {double gap = 8}) {
  final rows = <Widget>[];
  for (var i = 0; i < items.length; i += cols) {
    final rowItems = <Widget>[];
    for (var j = 0; j < cols; j++) {
      final idx = i + j;
      rowItems.add(Expanded(child: idx < items.length ? items[idx] : const SizedBox()));
      if (j < cols - 1) rowItems.add(SizedBox(width: gap));
    }
    if (rows.isNotEmpty) rows.add(SizedBox(height: gap));
    rows.add(Row(children: rowItems));
  }
  return Column(children: rows);
}

/// 顶部栏
Widget topBar({required String title, bool brand = false, bool back = false, VoidCallback? onBack, List<Widget> actions = const []}) {
  return SizedBox(
    height: 64,
    child: Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 8, 0),
      child: Row(
        children: [
          if (back)
            tapArea(child: Icon(Icons.arrow_back_rounded, size: 24, color: pal.ink), onTap: onBack ?? () {})
          else
            const SizedBox(width: 8),
          if (brand) const AppMark(size: 26),
          if (brand) const SizedBox(width: 8),
          Expanded(
            child: ScriptText(
              title,
              textAlign: back ? TextAlign.center : TextAlign.start,
              style: TextStyle(fontSize: brand ? 22 : 19, fontWeight: FontWeight.w800, color: pal.ink),
            ),
          ),
          ...actions,
        ],
      ),
    ),
  );
}

/// 空状态：图标轻微上浮淡入
Widget emptyState(String icon, String title, String desc, {String? action, VoidCallback? onAction}) {
  return Padding(
    padding: const EdgeInsets.fromLTRB(30, 56, 30, 30),
    child: Column(
      children: [
        TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: const Duration(milliseconds: 520),
          curve: Curves.easeOutBack,
          builder: (context, v, child) => Opacity(
            opacity: v.clamp(0.0, 1.0),
            child: Transform.translate(offset: Offset(0, (1 - v) * 14), child: child),
          ),
          child: Emo(icon, size: 56),
        ),
        const SizedBox(height: 12),
        ScriptText(title, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: pal.deep)),
        const SizedBox(height: 6),
        ScriptText(desc, textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: pal.muted)),
        if (action != null && onAction != null) ...[
          const SizedBox(height: 16),
          filledButton(action, onAction),
        ],
      ],
    ),
  );
}

Widget filledButton(String label, VoidCallback onTap, {bool ghost = false, bool danger = false}) {
  return PressScale(
    onTap: onTap,
    child: AnimatedContainer(
      duration: kFast,
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
      decoration: BoxDecoration(
        color: danger ? const Color(0xFFFBECEC) : (ghost ? pal.soft : pal.primary),
        borderRadius: BorderRadius.circular(14),
      ),
      child: ScriptText(
        label,
        style: TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w700,
          color: danger ? const Color(0xFFE25454) : (ghost ? pal.deep : Colors.white),
        ),
      ),
    ),
  );
}

/// 图片：用户照片为本地文件。默认点按可放大查看全貌（viewable）
Widget diaryImage(String src, {double? height, BoxFit fit = BoxFit.cover, double radius = 12, bool viewable = true}) {
  final body = ClipRRect(
    borderRadius: BorderRadius.circular(radius),
    child: SizedBox(height: height, width: double.infinity, child: _rawImage(src, fit, height)),
  );
  if (!viewable) return body;
  return Builder(builder: (ctx) => GestureDetector(onTap: () => openImageViewer(ctx, src), child: body));
}

Widget _rawImage(String src, BoxFit fit, double? height) {
  return Image.file(File(src), fit: fit, height: height, width: double.infinity, errorBuilder: (c, e, s) => _broken());
}

/// 点按图片：全屏查看完整图片，双指缩放、拖动，点左上角关闭
void openImageViewer(BuildContext context, String src) {
  Navigator.of(context).push(PageRouteBuilder<void>(
    opaque: false,
    barrierColor: Colors.black,
    transitionDuration: const Duration(milliseconds: 220),
    pageBuilder: (_, __, ___) => _ImageViewerPage(src: src),
    transitionsBuilder: (_, a, __, child) => FadeTransition(opacity: a, child: child),
  ));
}

class _ImageViewerPage extends StatelessWidget {
  const _ImageViewerPage({required this.src});

  final String src;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          Positioned.fill(
            child: InteractiveViewer(
              minScale: 1,
              maxScale: 5,
              child: Center(child: _rawImage(src, BoxFit.contain, null)),
            ),
          ),
          Positioned(
            top: MediaQuery.of(context).padding.top + 4,
            left: 4,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => Navigator.of(context).pop(),
              child: const Padding(
                padding: EdgeInsets.all(12),
                child: Icon(Icons.close_rounded, color: Colors.white, size: 26),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

Widget _broken() => Container(color: pal.soft, alignment: Alignment.center, child: Icon(Icons.image_outlined, color: pal.muted));

Future<bool> confirmDialog(BuildContext context, String title, String message) => shuyiConfirm(context, title, message);

void toast(BuildContext context, String msg) => shuyiToast(context, msg);

/// 密码输入框：confirm 时需二次确认，不限制长度。取消返回 null。
Future<String?> askPassword(BuildContext context, String title, {bool confirm = false, String? hint}) async {
  final c1 = TextEditingController();
  final c2 = TextEditingController();
  String? err;
  final ok = await showShuyiDialog<bool>(
    context,
    (ctx) => StatefulBuilder(
      builder: (ctx, refresh) {
        // 确定（按钮或键盘 Enter 均走这里）
        void submit() {
          if (c1.text.isEmpty) {
            refresh(() => err = '请输入密码');
          } else if (confirm && c1.text != c2.text) {
            refresh(() => err = '两次输入不一致');
          } else {
            Navigator.pop(ctx, true);
          }
        }

        return ShuyiDialog(
        title: title,
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (hint != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: ScriptText(hint, style: TextStyle(fontSize: 12.5, color: pal.muted, height: 1.5))),
            shuyiField(controller: c1, hint: '密码', obscure: true, autofocus: true, onSubmitted: (_) => submit()),
            if (confirm) ...[const SizedBox(height: 8), shuyiField(controller: c2, hint: '再次输入', obscure: true, onSubmitted: (_) => submit())],
            if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: ScriptText(err!, style: const TextStyle(fontSize: 12.5, color: Color(0xFFE25454)))),
          ],
        ),
        actions: [
          ShuyiDialogAction(label: '取消', onTap: () => Navigator.pop(ctx, false)),
          ShuyiDialogAction(label: '确定', primary: true, onTap: submit),
        ],
      );
      },
    ),
  );
  // 不手动 dispose：对话框退场动画期间输入框仍可能引用控制器
  return ok == true ? c1.text : null;
}

/// 根级列表底部留白：保证最后一项能滚到悬浮底栏之上（内容可从底栏下方穿过）
/// 列表底部留白 = 悬浮底栏高度 + 导航栏高度。
/// 注意：页面外层有 SafeArea，它会把 MediaQuery.padding 的底部清零，因此这里必须读 viewPadding。
/// 列表底部留白：页面内 MediaQuery 的底部内边距已包含悬浮栏高度（见 main.dart），这里再加一小段间距。
EdgeInsets barSpace(BuildContext context) => EdgeInsets.fromLTRB(16, 0, 16, MediaQuery.paddingOf(context).bottom + 16);

/// 软件标记：与当前桌面图标同款的新芽，颜色随主题强调色变化
class AppMark extends StatelessWidget {
  const AppMark({super.key, this.size = 24, this.tile = true, this.color, this.bg});

  final double size;
  /// 是否绘制圆角底（顶栏使用；启动占位只画新芽）
  final bool tile;
  final Color? color;
  final Color? bg;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _SproutPainter(color ?? pal.primary, bg ?? pal.soft, tile)),
    );
  }
}

class _SproutPainter extends CustomPainter {
  _SproutPainter(this.color, this.bg, this.tile);

  final Color color;
  final Color bg;
  final bool tile;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 24);
    // 圆角底（与图标一致的浅色底）
    if (tile) {
      canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(0, 0, 24, 24), const Radius.circular(7)), Paint()..color = bg);
    }
    // 新芽：居中缩小到约 78%
    canvas.translate(12, 12);
    canvas.scale(0.78);
    canvas.translate(-12, -12);
    final fill = Paint()..color = color..style = PaintingStyle.fill;
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.7
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawLine(const Offset(12, 21), const Offset(12, 13), stroke);
    canvas.drawLine(const Offset(8, 21), const Offset(16, 21), stroke);
    final left = Path()
      ..moveTo(12, 13)
      ..cubicTo(12, 8.5, 8.5, 5, 4, 5)
      ..cubicTo(4, 9.5, 7.5, 13, 12, 13)
      ..close();
    final right = Path()
      ..moveTo(12, 13)
      ..cubicTo(12, 9, 15, 6, 20, 6)
      ..cubicTo(20, 10, 17, 13, 12, 13)
      ..close();
    canvas.drawPath(left, fill);
    canvas.drawPath(right, fill);
  }

  @override
  bool shouldRepaint(_SproutPainter old) => old.color != color || old.bg != bg || old.tile != tile;
}

/// 瀑布式入场：子项依次从下方滑入并淡入。trigger 变化时重新播放（用于切换视图、换日期）。
/// 不使用 AnimatedSwitcher 包裹可滚动内容，避免切换过程中残留的旧子树影响滚动范围。
class WaterfallIn extends StatefulWidget {
  const WaterfallIn({super.key, required this.trigger, required this.children});

  final Object trigger;
  final List<Widget> children;

  @override
  State<WaterfallIn> createState() => _WaterfallInState();
}

class _WaterfallInState extends State<WaterfallIn> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 520))..forward();

  @override
  void didUpdateWidget(covariant WaterfallIn old) {
    super.didUpdateWidget(old);
    if (old.trigger != widget.trigger) _c.forward(from: 0);
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // 只对前 8 项做错峰，其余同时出现，避免长列表等待过久
    final n = widget.children.length.clamp(1, 8);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < widget.children.length; i++)
          AnimatedBuilder(
            animation: _c,
            child: widget.children[i],
            builder: (context, child) {
              final start = (i.clamp(0, 8) / (n + 2)) * 0.6;
              final t = Curves.easeOutCubic.transform(((_c.value - start) / 0.45).clamp(0.0, 1.0));
              return Opacity(
                opacity: t,
                child: Transform.translate(offset: Offset(0, (1 - t) * 18), child: child),
              );
            },
          ),
      ],
    );
  }
}

/// 配色行（圆点 + 名称 + 勾选），设定页与配色面板共用
Widget paletteRow(Palette p, bool selected, VoidCallback onTap) {
  return PressScale(
    onTap: onTap,
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        children: [
          Container(width: 22, height: 22, decoration: BoxDecoration(color: p.primary, shape: BoxShape.circle)),
          const SizedBox(width: 8),
          Container(width: 22, height: 22, decoration: BoxDecoration(color: p.bg, shape: BoxShape.circle, border: Border.all(color: p.soft))),
          const SizedBox(width: 12),
          Expanded(child: ScriptText(p.name, style: TextStyle(fontSize: 15, color: pal.ink))),
          AnimatedOpacity(
            opacity: selected ? 1 : 0,
            duration: kFast,
            child: Icon(Icons.check_rounded, color: pal.deep),
          ),
        ],
      ),
    ),
  );
}

/// 可折叠的配色列表：常用配色直接显示，其余收在“更多外观”里。
/// 点击展开时，更多配色依次从上方滑出（瀑布式），收起时反向平滑收回。
class PaletteCollapsible extends StatefulWidget {
  const PaletteCollapsible({super.key, required this.selected, required this.onPick, this.primaryCount = 6});

  final String selected;
  final ValueChanged<Palette> onPick;
  final int primaryCount;

  @override
  State<PaletteCollapsible> createState() => _PaletteCollapsibleState();
}

class _PaletteCollapsibleState extends State<PaletteCollapsible> with SingleTickerProviderStateMixin {
  late final List<Palette> _primary = palettes.values.take(widget.primaryCount).toList();
  late final List<Palette> _extra = palettes.values.skip(widget.primaryCount).toList();
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 460));
  late bool _open = _extra.any((p) => p.id == widget.selected); // 当前选中项在折叠区内时默认展开

  @override
  void initState() {
    super.initState();
    if (_open) _c.value = 1;
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  void _toggle() {
    setState(() => _open = !_open);
    _open ? _c.forward() : _c.reverse();
  }

  @override
  Widget build(BuildContext context) {
    final curve = CurvedAnimation(parent: _c, curve: Curves.easeInOutCubic, reverseCurve: Curves.easeInCubic);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final p in _primary) paletteRow(p, widget.selected == p.id, () => widget.onPick(p)),
        PressScale(
          onTap: _toggle,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Row(
              children: [
                Expanded(child: ScriptText('更多外观（${_extra.length}）', style: TextStyle(fontSize: 15, color: pal.deep, fontWeight: FontWeight.w700))),
                AnimatedRotation(
                  turns: _open ? 0.5 : 0,
                  duration: const Duration(milliseconds: 460),
                  curve: Curves.easeInOutCubic,
                  child: Icon(Icons.keyboard_arrow_down_rounded, color: pal.deep),
                ),
              ],
            ),
          ),
        ),
        SizeTransition(
          sizeFactor: curve,
          axisAlignment: -1,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              for (var i = 0; i < _extra.length; i++)
                AnimatedBuilder(
                  animation: curve,
                  builder: (context, child) {
                    // 每项错峰 40ms：依次从上方滑入并淡入
                    final start = (i * 0.09).clamp(0.0, 0.6);
                    final t = Curves.easeOutCubic.transform(((curve.value - start) / (1 - start)).clamp(0.0, 1.0));
                    return Opacity(
                      opacity: t,
                      child: Transform.translate(offset: Offset(0, -(1 - t) * 14), child: child),
                    );
                  },
                  child: paletteRow(_extra[i], widget.selected == _extra[i].id, () => widget.onPick(_extra[i])),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

