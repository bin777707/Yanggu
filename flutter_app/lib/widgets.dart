import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import 'script_text.dart';
import 'theme.dart';

export 'script_text.dart';

const Duration kFast = Duration(milliseconds: 180);
const Duration kMid = Duration(milliseconds: 280);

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
    return GestureDetector(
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

/// 方向感知的翻页切换（与日历翻月一致）：dir 为 1 时新内容从右侧进入，-1 时从左侧进入；高度平滑过渡
Widget slideSwitcher({required Object key, required int dir, required Widget child}) {
  return AnimatedSize(
    duration: kMid,
    curve: Curves.easeOutCubic,
    alignment: Alignment.topCenter,
    child: AnimatedSwitcher(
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
    ),
  );
}

/// 视图切换（时光足迹 / 日记卡片）：只做淡入淡出，高度平滑过渡，避免内容横向或纵向跳动
Widget fadeSwitcher({required Object key, required Widget child}) {
  return AnimatedSize(
    duration: kMid,
    curve: Curves.easeOutCubic,
    alignment: Alignment.topCenter,
    child: AnimatedSwitcher(
      duration: kMid,
      switchInCurve: Curves.easeOut,
      switchOutCurve: Curves.easeIn,
      layoutBuilder: (current, previous) => Stack(
        alignment: Alignment.topCenter,
        children: [...previous, if (current != null) current],
      ),
      transitionBuilder: (c, a) => FadeTransition(opacity: a, child: c),
      child: KeyedSubtree(key: ValueKey(key), child: child),
    ),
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
        boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 12, offset: Offset(0, 4))],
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
    final style = bodyStyle(size: size, color: color);
    return LayoutBuilder(builder: (context, c) {
      final shown = fitText(text, style, c.maxWidth, lines);
      return ScriptText(shown, style: style, maxLines: lines, overflow: TextOverflow.ellipsis);
    });
  }
}

/// 分段切换（时光足迹 / 日记卡片）：白色滑块在选项间平滑移动
Widget segmented(List<String> labels, int index, ValueChanged<int> onChanged) {
  final n = labels.length;
  return Container(
    padding: const EdgeInsets.all(4),
    decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(16)),
    child: SizedBox(
      height: 38,
      child: Stack(
        children: [
          Positioned.fill(
            child: AnimatedAlign(
              duration: kMid,
              curve: Curves.easeOutCubic,
              alignment: Alignment(n == 1 ? 0.0 : -1.0 + 2.0 * index / (n - 1), 0.0),
              child: FractionallySizedBox(
                widthFactor: 1 / n,
                heightFactor: 1,
                child: Container(
                  decoration: BoxDecoration(
                    color: pal.card,
                    borderRadius: BorderRadius.circular(12),
                    boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 6, offset: Offset(0, 2))],
                  ),
                ),
              ),
            ),
          ),
          Row(
            children: [
              for (var i = 0; i < n; i++)
                Expanded(
                  child: PressScale(
                    onTap: () => onChanged(i),
                    child: Center(
                      child: AnimatedDefaultTextStyle(
                        duration: kFast,
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: i == index ? FontWeight.w700 : FontWeight.w400,
                          color: i == index ? pal.deep : Color.lerp(pal.ink, Colors.white, 0.35),
                        ),
                        child: ScriptText(labels[i]),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    ),
  );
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

/// 图片：示例图使用 asset:，用户照片为本地文件。默认点按可放大查看全貌（viewable）
Widget diaryImage(String src, {double? height, BoxFit fit = BoxFit.cover, double radius = 12, bool viewable = true}) {
  final body = ClipRRect(
    borderRadius: BorderRadius.circular(radius),
    child: SizedBox(height: height, width: double.infinity, child: _rawImage(src, fit, height)),
  );
  if (!viewable) return body;
  return Builder(builder: (ctx) => GestureDetector(onTap: () => openImageViewer(ctx, src), child: body));
}

Widget _rawImage(String src, BoxFit fit, double? height) {
  if (src.startsWith('asset:')) {
    return Image.asset('assets/demo/${src.substring(6)}', fit: fit, height: height, width: double.infinity, errorBuilder: (c, e, s) => _broken());
  }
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
            child: IconButton(
              icon: const Icon(Icons.close_rounded, color: Colors.white, size: 26),
              onPressed: () => Navigator.of(context).pop(),
            ),
          ),
        ],
      ),
    );
  }
}

Widget _broken() => Container(color: pal.soft, alignment: Alignment.center, child: Icon(Icons.image_outlined, color: pal.muted));

Future<bool> confirmDialog(BuildContext context, String title, String message) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      backgroundColor: pal.card,
      title: ScriptText(title, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
      content: ScriptText(message, style: TextStyle(color: pal.ink)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: ScriptText('取消', style: TextStyle(color: pal.muted))),
        TextButton(onPressed: () => Navigator.pop(ctx, true), child: ScriptText('确定', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700))),
      ],
    ),
  );
  return ok == true;
}

void toast(BuildContext context, String msg) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: ScriptText(msg), duration: const Duration(seconds: 2)));
}

/// 密码输入框：confirm 时需二次确认，并要求至少 6 位。取消返回 null。
Future<String?> askPassword(BuildContext context, String title, {bool confirm = false, String? hint}) async {
  final c1 = TextEditingController();
  final c2 = TextEditingController();
  String? err;
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, refresh) => AlertDialog(
        backgroundColor: pal.card,
        title: ScriptText(title, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (hint != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: ScriptText(hint, style: TextStyle(fontSize: 12.5, color: pal.muted, height: 1.5))),
            TextField(controller: c1, obscureText: true, autofocus: true, decoration: const InputDecoration(hintText: '密码')),
            if (confirm) TextField(controller: c2, obscureText: true, decoration: const InputDecoration(hintText: '再次输入')),
            if (err != null) Padding(padding: const EdgeInsets.only(top: 8), child: ScriptText(err!, style: const TextStyle(fontSize: 12.5, color: Color(0xFFE25454)))),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: ScriptText('取消', style: TextStyle(color: pal.muted))),
          TextButton(
            onPressed: () {
              if (c1.text.isEmpty) {
                refresh(() => err = '请输入密码');
              } else if (confirm && c1.text.length < 6) {
                refresh(() => err = '密码至少 6 位');
              } else if (confirm && c1.text != c2.text) {
                refresh(() => err = '两次输入不一致');
              } else {
                Navigator.pop(ctx, true);
              }
            },
            child: ScriptText('确定', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    ),
  );
  // 不手动 dispose：对话框退场动画期间输入框仍可能引用控制器
  return ok == true ? c1.text : null;
}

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
