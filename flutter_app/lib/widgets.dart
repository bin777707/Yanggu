import 'dart:io';

import 'package:flutter/material.dart';

import 'theme.dart';

/// 统一卡片：白色圆角 20、柔和投影、内边距 14
Widget cardBox({required Widget child, EdgeInsets padding = const EdgeInsets.all(14), VoidCallback? onTap, Color? color}) {
  final box = Container(
    padding: padding,
    decoration: BoxDecoration(
      color: color ?? pal.card,
      borderRadius: BorderRadius.circular(20),
      boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 12, offset: Offset(0, 4))],
    ),
    child: child,
  );
  if (onTap == null) return box;
  return GestureDetector(behavior: HitTestBehavior.opaque, onTap: onTap, child: box);
}

/// 44dp 最小点击热区
Widget tapArea({required Widget child, required VoidCallback onTap, double size = 44}) {
  return GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTap: onTap,
    child: SizedBox(width: size, height: size, child: Center(child: child)),
  );
}

Widget iconTap(IconData icon, VoidCallback onTap, {Color? color, double size = 24}) {
  return tapArea(child: Icon(icon, size: size, color: color ?? pal.ink), onTap: onTap);
}

/// 心情：彩色圆形表情徽标
Widget moodBadge(String id) {
  final m = moodOf(id);
  return Container(
    width: 34,
    height: 34,
    alignment: Alignment.center,
    decoration: BoxDecoration(color: Color.lerp(m.color, Colors.white, 0.86), shape: BoxShape.circle),
    child: Text(m.emoji, style: const TextStyle(fontSize: 17)),
  );
}

/// 天气：圆角方形文字标签（与心情圆形徽标区分）
Widget weatherTag(String id) {
  final w = weatherOf(id);
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
    decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(8)),
    child: Text('${w.emoji} ${w.label}', style: TextStyle(fontSize: 11.5, color: pal.dark ? pal.ink : const Color(0xFF5F6B61))),
  );
}

Widget softPill(String label, {Color? bg, Color? fg, double size = 11}) {
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(color: bg ?? pal.soft, borderRadius: BorderRadius.circular(999)),
    child: Text(label, style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: fg ?? pal.deep)),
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
      return Text(shown, style: style, maxLines: lines, overflow: TextOverflow.ellipsis);
    });
  }
}

/// 分段切换（时光足迹 / 日记卡片）
Widget segmented(List<String> labels, int index, ValueChanged<int> onChanged) {
  return Container(
    padding: const EdgeInsets.all(4),
    decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(16)),
    child: Row(
      children: [
        for (var i = 0; i < labels.length; i++)
          Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => onChanged(i),
              child: Container(
                height: 38,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: i == index ? pal.card : Colors.transparent,
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: i == index ? const [BoxShadow(color: Color(0x14000000), blurRadius: 6, offset: Offset(0, 2))] : null,
                ),
                child: Text(
                  labels[i],
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: i == index ? FontWeight.w700 : FontWeight.w400,
                    color: i == index ? pal.deep : Color.lerp(pal.ink, Colors.white, 0.35),
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}

/// 选项按钮（心情、天气、分类）
Widget choiceChip(String label, bool active, VoidCallback onTap) {
  return GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTap: onTap,
    child: Container(
      height: 40,
      alignment: Alignment.center,
      padding: const EdgeInsets.symmetric(horizontal: 10),
      decoration: BoxDecoration(
        color: active ? pal.soft : pal.card,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: active ? pal.primary : const Color(0xFFE2E7E2), width: 1.4),
      ),
      child: Text(
        label,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(fontSize: 13, fontWeight: active ? FontWeight.w700 : FontWeight.w400, color: active ? pal.deep : pal.ink),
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
          if (brand) const Text('🌿', style: TextStyle(fontSize: 22)),
          if (brand) const SizedBox(width: 10),
          Expanded(
            child: Text(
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

/// 空状态
Widget emptyState(String emoji, String title, String desc, {String? action, VoidCallback? onAction}) {
  return Padding(
    padding: const EdgeInsets.fromLTRB(30, 56, 30, 30),
    child: Column(
      children: [
        Text(emoji, style: const TextStyle(fontSize: 40)),
        const SizedBox(height: 10),
        Text(title, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: pal.deep)),
        const SizedBox(height: 6),
        Text(desc, textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: pal.muted)),
        if (action != null && onAction != null) ...[
          const SizedBox(height: 16),
          filledButton(action, onAction),
        ],
      ],
    ),
  );
}

Widget filledButton(String label, VoidCallback onTap, {bool ghost = false, bool danger = false}) {
  return GestureDetector(
    behavior: HitTestBehavior.opaque,
    onTap: onTap,
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 11),
      decoration: BoxDecoration(
        color: danger ? const Color(0xFFFBECEC) : (ghost ? pal.soft : pal.primary),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Text(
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

/// 图片：示例图使用 asset:，用户照片为本地文件
Widget diaryImage(String src, {double? height, BoxFit fit = BoxFit.cover, double radius = 12}) {
  Widget img;
  if (src.startsWith('asset:')) {
    img = Image.asset('assets/demo/${src.substring(6)}', fit: fit, height: height, width: double.infinity, errorBuilder: (c, e, s) => _broken());
  } else {
    img = Image.file(File(src), fit: fit, height: height, width: double.infinity, errorBuilder: (c, e, s) => _broken());
  }
  return ClipRRect(borderRadius: BorderRadius.circular(radius), child: SizedBox(height: height, width: double.infinity, child: img));
}

Widget _broken() => Container(color: pal.soft, alignment: Alignment.center, child: Icon(Icons.image_outlined, color: pal.muted));

Future<bool> confirmDialog(BuildContext context, String title, String message) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      backgroundColor: pal.card,
      title: Text(title, style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700)),
      content: Text(message, style: TextStyle(color: pal.ink)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text('取消', style: TextStyle(color: pal.muted))),
        TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text('确定', style: TextStyle(color: pal.deep, fontWeight: FontWeight.w700))),
      ],
    ),
  );
  return ok == true;
}

void toast(BuildContext context, String msg) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg), duration: const Duration(seconds: 2)));
}

/// 页面骨架：背景色 + 顶部栏 + 可滚动内容
class PageFrame extends StatelessWidget {
  const PageFrame({super.key, required this.title, required this.children, this.brand = false, this.back = false, this.actions = const [], this.bottomPad = 32});

  final String title;
  final List<Widget> children;
  final bool brand;
  final bool back;
  final List<Widget> actions;
  final double bottomPad;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: pal.bg,
      child: Column(
        children: [
          topBar(title: title, brand: brand, back: back, onBack: () => Navigator.of(context).maybePop(), actions: actions),
          Expanded(
            child: ListView(
              padding: EdgeInsets.fromLTRB(16, 4, 16, bottomPad),
              children: children,
            ),
          ),
        ],
      ),
    );
  }
}
