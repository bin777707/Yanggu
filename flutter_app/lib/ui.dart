import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'script_text.dart';
import 'widgets.dart';
import 'theme.dart';

/// 书忆自绘界面组件：弹窗、底部面板、提示、开关、输入框、日期选择。
/// 不使用 Material 默认的 AlertDialog / BottomSheet / SnackBar / Switch / DatePicker，
/// 统一配色、圆角与动效，跟随当前配色。

const Duration _uiMid = Duration(milliseconds: 260);

/// 底部面板：从底部滑入，点遮罩关闭。Navigator.pop(ctx, value) 可返回结果。
Future<T?> showShuyiSheet<T>(BuildContext context, WidgetBuilder builder) {
  return Navigator.of(context).push<T>(PageRouteBuilder<T>(
    opaque: false,
    transitionDuration: _uiMid,
    reverseTransitionDuration: const Duration(milliseconds: 200),
    pageBuilder: (ctx, _, __) => _SheetFrame(child: builder(ctx)),
    transitionsBuilder: (_, a, __, child) {
      final curved = CurvedAnimation(parent: a, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
      return FadeTransition(
        opacity: curved,
        child: SlideTransition(position: Tween<Offset>(begin: const Offset(0, 0.12), end: Offset.zero).animate(curved), child: child),
      );
    },
  ));
}

class _SheetFrame extends StatelessWidget {
  const _SheetFrame({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Positioned.fill(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => Navigator.of(context).maybePop(),
            child: const ColoredBox(color: Color(0x66000000)),
          ),
        ),
        Align(
          alignment: Alignment.bottomCenter,
          child: SafeArea(
            top: false,
            // 面板高度上限：屏幕高度的 86%，超长内容在面板内滚动，不会溢出到面板外
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.86),
              child: Container(
                width: double.infinity,
                margin: const EdgeInsets.fromLTRB(10, 0, 10, 10),
                decoration: BoxDecoration(
                  color: pal.card,
                  borderRadius: BorderRadius.circular(26),
                  boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 24, offset: Offset(0, 8))],
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(26),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 18),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Center(
                          child: Container(width: 40, height: 4, decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(2))),
                        ),
                        const SizedBox(height: 12),
                        Flexible(child: child),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// 面板中的一行（图标 + 文字），点按有按压反馈
class ShuyiSheetItem extends StatelessWidget {
  const ShuyiSheetItem({super.key, required this.icon, required this.label, required this.onTap, this.color});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? pal.deep;
    return _Press(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 13),
        child: Row(
          children: [
            Icon(icon, color: c, size: 22),
            const SizedBox(width: 14),
            Expanded(child: ScriptText(label, style: TextStyle(fontSize: 15.5, color: color ?? pal.ink))),
          ],
        ),
      ),
    );
  }
}

/// 中间带弹出动效的对话框（替代 AlertDialog）
Future<T?> showShuyiDialog<T>(BuildContext context, WidgetBuilder builder) {
  return Navigator.of(context).push<T>(PageRouteBuilder<T>(
    opaque: false,
    transitionDuration: _uiMid,
    reverseTransitionDuration: const Duration(milliseconds: 180),
    pageBuilder: (ctx, _, __) => _DialogFrame(child: builder(ctx)),
    transitionsBuilder: (_, a, __, child) {
      final curved = CurvedAnimation(parent: a, curve: Curves.easeOutBack, reverseCurve: Curves.easeIn);
      return FadeTransition(
        opacity: a,
        child: ScaleTransition(scale: Tween<double>(begin: 0.92, end: 1).animate(curved), child: child),
      );
    },
  ));
}

class _DialogFrame extends StatelessWidget {
  const _DialogFrame({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Positioned.fill(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => Navigator.of(context).maybePop(),
            child: const ColoredBox(color: Color(0x66000000)),
          ),
        ),
        Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 28),
            child: Container(
              constraints: const BoxConstraints(maxWidth: 420),
              padding: const EdgeInsets.fromLTRB(22, 20, 22, 14),
              decoration: BoxDecoration(
                color: pal.card,
                borderRadius: BorderRadius.circular(22),
                boxShadow: const [BoxShadow(color: Color(0x40000000), blurRadius: 28, offset: Offset(0, 10))],
              ),
              child: child,
            ),
          ),
        ),
      ],
    );
  }
}

/// 对话框主体：标题、内容、底部按钮
class ShuyiDialog extends StatelessWidget {
  const ShuyiDialog({super.key, required this.title, this.content, this.actions = const []});

  final String title;
  final Widget? content;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ScriptText(title, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: pal.ink)),
        if (content != null) ...[const SizedBox(height: 12), content!],
        if (actions.isNotEmpty) ...[
          const SizedBox(height: 14),
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            for (var i = 0; i < actions.length; i++) ...[if (i > 0) const SizedBox(width: 6), actions[i]],
          ]),
        ],
      ],
    );
  }
}

/// 对话框按钮（文字按钮，带按压反馈）
class ShuyiDialogAction extends StatelessWidget {
  const ShuyiDialogAction({super.key, required this.label, required this.onTap, this.primary = false, this.danger = false});

  final String label;
  final VoidCallback onTap;
  final bool primary;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final color = danger ? const Color(0xFFE25454) : (primary ? pal.deep : pal.muted);
    return _Press(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: primary ? BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(999)) : null,
        child: ScriptText(label, style: TextStyle(fontSize: 15, color: color, fontWeight: primary ? FontWeight.w700 : FontWeight.w500)),
      ),
    );
  }
}

/// 确认框：返回 true 表示确定
Future<bool> shuyiConfirm(BuildContext context, String title, String message) async {
  final ok = await showShuyiDialog<bool>(
    context,
    (ctx) => ShuyiDialog(
      title: title,
      content: ScriptText(message, style: TextStyle(fontSize: 14, color: pal.ink, height: 1.5)),
      actions: [
        ShuyiDialogAction(label: '取消', onTap: () => Navigator.pop(ctx, false)),
        ShuyiDialogAction(label: '确定', primary: true, onTap: () => Navigator.pop(ctx, true)),
      ],
    ),
  );
  return ok == true;
}

/// 轻提示：底部浮出，约 2 秒后淡出（替代 SnackBar）
void shuyiToast(BuildContext context, String msg) {
  final overlay = Overlay.maybeOf(context);
  if (overlay == null) return;
  late OverlayEntry entry;
  var shown = true;
  entry = OverlayEntry(builder: (_) => _ToastView(message: msg, visible: shown));
  overlay.insert(entry);
  Future.delayed(const Duration(milliseconds: 1900), () {
    shown = false;
    entry.markNeedsBuild();
  });
  Future.delayed(const Duration(milliseconds: 2200), () {
    if (entry.mounted) entry.remove();
  });
}

class _ToastView extends StatelessWidget {
  const _ToastView({required this.message, required this.visible});

  final String message;
  final bool visible;

  @override
  Widget build(BuildContext context) {
    return Positioned(
      left: 0,
      right: 0,
      bottom: MediaQuery.of(context).padding.bottom + 120,
      child: IgnorePointer(
        child: AnimatedOpacity(
          opacity: visible ? 1 : 0,
          duration: const Duration(milliseconds: 280),
          child: Center(
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 10),
              decoration: BoxDecoration(color: pal.ink.withOpacity(0.92), borderRadius: BorderRadius.circular(999)),
              child: ScriptText(message, style: TextStyle(fontSize: 14, color: pal.bg)),
            ),
          ),
        ),
      ),
    );
  }
}

/// 自绘开关（替代 Switch）
class ShuyiSwitch extends StatelessWidget {
  const ShuyiSwitch({super.key, required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return _Press(
      scale: 0.96,
      onTap: () => onChanged(!value),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOutCubic,
        width: 50,
        height: 28,
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(color: value ? pal.primary : pal.soft, borderRadius: BorderRadius.circular(999)),
        child: AnimatedAlign(
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOutCubic,
          alignment: value ? Alignment.centerRight : Alignment.centerLeft,
          child: Container(
            width: 22,
            height: 22,
            decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: [BoxShadow(color: Color(0x33000000), blurRadius: 4, offset: Offset(0, 1))]),
          ),
        ),
      ),
    );
  }
}

/// 自绘输入框外观（无下划线，圆角填充）
Widget shuyiField({
  required TextEditingController controller,
  String? hint,
  bool autofocus = false,
  bool obscure = false,
  int? maxLines = 1,
  int? maxLength,
  ValueChanged<String>? onChanged,
  ValueChanged<String>? onSubmitted,
}) {
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 14),
    decoration: BoxDecoration(color: pal.soft.withOpacity(0.55), borderRadius: BorderRadius.circular(14)),
    child: TextField(
      controller: controller,
      autofocus: autofocus,
      obscureText: obscure,
      maxLines: obscure ? 1 : maxLines,
      maxLength: maxLength,
      onChanged: onChanged,
      onSubmitted: onSubmitted,
      cursorColor: pal.primary,
      style: bodyStyle(size: 15, color: pal.ink),
      decoration: InputDecoration(
        border: InputBorder.none,
        isCollapsed: false,
        counterText: '',
        hintText: hint,
        hintStyle: TextStyle(fontSize: 14, color: pal.muted),
        contentPadding: const EdgeInsets.symmetric(vertical: 12),
      ),
    ),
  );
}

/// 自绘日期选择面板（替代 showDatePicker）：按月浏览，点选日期即返回
Future<DateTime?> showShuyiDate(BuildContext context, {required DateTime initial, required DateTime first, required DateTime last}) {
  return showShuyiSheet<DateTime>(context, (ctx) => _DatePanel(initial: initial, first: first, last: last));
}

class _DatePanel extends StatefulWidget {
  const _DatePanel({required this.initial, required this.first, required this.last});

  final DateTime initial;
  final DateTime first;
  final DateTime last;

  @override
  State<_DatePanel> createState() => _DatePanelState();
}

class _DatePanelState extends State<_DatePanel> {
  late DateTime _month;
  late DateTime _selected;

  @override
  void initState() {
    super.initState();
    _selected = DateTime(widget.initial.year, widget.initial.month, widget.initial.day);
    _month = DateTime(_selected.year, _selected.month);
  }

  bool _inRange(DateTime d) {
    final day = DateTime(d.year, d.month, d.day);
    final f = DateTime(widget.first.year, widget.first.month, widget.first.day);
    final l = DateTime(widget.last.year, widget.last.month, widget.last.day);
    return !day.isBefore(f) && !day.isAfter(l);
  }

  int _dir = 0; // 翻月方向：1 向后，-1 向前（与日历页翻月动效一致）

  bool get _canPrev => DateTime(_month.year, _month.month - 1, 1).isAfter(DateTime(widget.first.year, widget.first.month - 1, 1));
  bool get _canNext => DateTime(_month.year, _month.month + 1, 1).isBefore(DateTime(widget.last.year, widget.last.month + 1, 1));

  void _shift(int delta) {
    if (delta < 0 ? !_canPrev : !_canNext) return;
    setState(() {
      _dir = delta;
      _month = DateTime(_month.year, _month.month + delta);
    });
  }

  Widget _grid() {
    final first = DateTime(_month.year, _month.month, 1);
    final days = DateTime(_month.year, _month.month + 1, 0).day;
    final lead = first.weekday % 7; // 周日为 0
    final cells = <Widget>[];
    for (var i = 0; i < lead; i++) {
      cells.add(const SizedBox());
    }
    for (var d = 1; d <= days; d++) {
      final date = DateTime(_month.year, _month.month, d);
      final enabled = _inRange(date);
      final sel = date == _selected;
      cells.add(GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: enabled ? () => Navigator.pop(context, date) : null,
        child: Container(
          alignment: Alignment.center,
          decoration: sel ? BoxDecoration(color: pal.primary, shape: BoxShape.circle) : null,
          child: Text('$d', style: TextStyle(fontSize: 15, color: sel ? Colors.white : (enabled ? pal.ink : pal.muted.withOpacity(0.4)))),
        ),
      ));
    }
    // 固定 6 行：翻月时高度不变，动效只体现在内容滑动上
    while (cells.length < 42) {
      cells.add(const SizedBox());
    }
    return GridView.count(
      key: ValueKey('${_month.year}-${_month.month}'),
      crossAxisCount: 7,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 4,
      crossAxisSpacing: 4,
      children: cells,
    );
  }

  @override
  Widget build(BuildContext context) {
    final monthKey = '${_month.year}-${_month.month}';
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(children: [
          _Press(
            onTap: () => _shift(-1),
            child: Icon(Icons.chevron_left_rounded, color: _canPrev ? pal.ink : pal.muted.withOpacity(0.3)),
          ),
          Expanded(
            child: Center(
              child: slideSwitcher(
                key: monthKey,
                dir: _dir,
                child: ScriptText('${_month.year}年${_month.month}月', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.ink)),
              ),
            ),
          ),
          _Press(
            onTap: () => _shift(1),
            child: Icon(Icons.chevron_right_rounded, color: _canNext ? pal.ink : pal.muted.withOpacity(0.3)),
          ),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          for (final w in ['日', '一', '二', '三', '四', '五', '六'])
            Expanded(child: Center(child: ScriptText(w, style: TextStyle(fontSize: 12, color: pal.muted)))),
        ]),
        const SizedBox(height: 4),
        // 左右滑动翻月：松手后按距离/速度判断，与日历页的翻月动效一致
        GestureDetector(
          behavior: HitTestBehavior.translucent,
          onHorizontalDragEnd: (d) {
            final v = d.primaryVelocity ?? 0;
            if (v < -250) _shift(1);
            if (v > 250) _shift(-1);
          },
          child: slideSwitcher(key: monthKey, dir: _dir, child: _grid()),
        ),
        const SizedBox(height: 8),
      ],
    );
  }
}

/// 通用按压反馈：缩放 + 可选点击
class _Press extends StatefulWidget {
  const _Press({required this.child, required this.onTap, this.scale = 0.97});

  final Widget child;
  final VoidCallback onTap;
  final double scale;

  @override
  State<_Press> createState() => _PressState();
}

class _PressState extends State<_Press> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (_) => setState(() => _down = true),
      onTapCancel: () => setState(() => _down = false),
      onTapUp: (_) => setState(() => _down = false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _down ? widget.scale : 1,
        duration: const Duration(milliseconds: 120),
        child: widget.child,
      ),
    );
  }
}

/// 自绘时间选择面板（替代 showTimePicker）：纯 Flutter 绘制，安卓与电脑外观一致，跟随配色。
/// 两列滚轮（小时 0–23、分钟 0–59），选中项放大变色，点击任一项可直接跳过去。
Future<TimeOfDay?> showShuyiTime(BuildContext context, {required TimeOfDay initial}) {
  return showShuyiSheet<TimeOfDay>(context, (ctx) => _TimePanel(initial: initial));
}

class _TimePanel extends StatefulWidget {
  const _TimePanel({required this.initial});

  final TimeOfDay initial;

  @override
  State<_TimePanel> createState() => _TimePanelState();
}

class _TimePanelState extends State<_TimePanel> {
  static const double _itemExtent = 44;
  static const double _wheelHeight = 200;

  late int _h = widget.initial.hour;
  late int _m = widget.initial.minute;
  late final FixedExtentScrollController _hc = FixedExtentScrollController(initialItem: _h);
  late final FixedExtentScrollController _mc = FixedExtentScrollController(initialItem: _m);

  @override
  void dispose() {
    _hc.dispose();
    _mc.dispose();
    super.dispose();
  }

  Widget _wheel({
    required FixedExtentScrollController controller,
    required int count,
    required int value,
    required ValueChanged<int> onChanged,
  }) {
    return SizedBox(
      width: 88,
      height: _wheelHeight,
      child: ListWheelScrollView.useDelegate(
        controller: controller,
        itemExtent: _itemExtent,
        perspective: 0.004,
        diameterRatio: 1.9,
        physics: const FixedExtentScrollPhysics(),
        onSelectedItemChanged: (i) {
          HapticFeedback.selectionClick();
          setState(() => onChanged(i));
        },
        childDelegate: ListWheelChildBuilderDelegate(
          childCount: count,
          builder: (ctx, i) {
            final sel = i == value;
            return GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => controller.animateToItem(i, duration: kMid, curve: Curves.easeOutCubic),
              child: Center(
                child: TweenAnimationBuilder<double>(
                  tween: Tween<double>(begin: 0, end: sel ? 1 : 0),
                  duration: kFast,
                  curve: Curves.easeOutCubic,
                  builder: (_, t, __) => ScriptText(
                    two(i),
                    style: TextStyle(
                      fontSize: 20 + 7 * t,
                      fontWeight: t > 0.5 ? FontWeight.w800 : FontWeight.w500,
                      color: Color.lerp(pal.muted, pal.deep, t),
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        ScriptText('提醒时间', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: pal.ink)),
        const SizedBox(height: 14),
        Stack(
          alignment: Alignment.center,
          children: [
            // 选中行的高亮底：与滚轮中线对齐
            Container(
              width: 220,
              height: _itemExtent,
              decoration: BoxDecoration(color: pal.soft, borderRadius: BorderRadius.circular(12)),
            ),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _wheel(controller: _hc, count: 24, value: _h, onChanged: (i) => _h = i),
                SizedBox(
                  width: 18,
                  child: Center(child: ScriptText(':', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: pal.deep))),
                ),
                _wheel(controller: _mc, count: 60, value: _m, onChanged: (i) => _m = i),
              ],
            ),
          ],
        ),
        const SizedBox(height: 16),
        Row(
          children: [
            Expanded(child: filledButton('取消', () => Navigator.pop(context), ghost: true)),
            const SizedBox(width: 10),
            Expanded(child: filledButton('确定', () => Navigator.pop(context, TimeOfDay(hour: _h, minute: _m)))),
          ],
        ),
      ],
    );
  }
}
