import 'dart:async';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/gestures.dart' show PointerDeviceKind;
import 'package:flutter/material.dart';

import 'models.dart';
import 'theme.dart';

/// 平台判断（分册 12 §12.1）：所有平台差异都从这里分叉，视觉不变、实现可变。
final bool kDesktopUi =
    Platform.isWindows || Platform.isMacOS || Platform.isLinux;

/// 鼠标拖动滚动（分册 10 §10.3）：桌面端允许按住拖动列表。
class AetherScrollBehavior extends MaterialScrollBehavior {
  @override
  Set<PointerDeviceKind> get dragDevices => {
    PointerDeviceKind.touch,
    PointerDeviceKind.mouse,
    PointerDeviceKind.trackpad,
  };
}

/// 页面级滑动转场（分册 09）：320ms 进入 / 260ms 返回，淡入 + 0.06 横移。
Route<T> aetherSlideRoute<T>(Widget page) {
  return PageRouteBuilder<T>(
    transitionDuration: AetherMotion.pageIn,
    reverseTransitionDuration: AetherMotion.pageOut,
    pageBuilder: (context, animation, secondaryAnimation) => page,
    transitionsBuilder: (context, animation, secondaryAnimation, child) {
      final curved = CurvedAnimation(
        parent: animation,
        curve: AetherMotion.enterCurve,
      );
      return FadeTransition(
        opacity: curved,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0.06, 0),
            end: Offset.zero,
          ).animate(curved),
          child: child,
        ),
      );
    },
  );
}

AetherPalette pal(BuildContext context) => AetherScope.paletteOf(context);

/// 按压反馈（分册 07 §7.2）：120ms，缩放值按元素类型传入。
class PressScale extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  final double scale;
  final BorderRadius? borderRadius;

  const PressScale({
    super.key,
    required this.child,
    this.onTap,
    this.scale = 0.96,
    this.borderRadius,
  });

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    Widget content = AnimatedScale(
      scale: _pressed && widget.onTap != null ? widget.scale : 1,
      duration: AetherMotion.press,
      curve: AetherMotion.pressCurve,
      child: widget.child,
    );
    if (kDesktopUi && widget.onTap != null) {
      content = MouseRegion(cursor: SystemMouseCursors.click, child: content);
    }
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTap,
      onTapDown: widget.onTap == null
          ? null
          : (_) => setState(() => _pressed = true),
      onTapUp: widget.onTap == null
          ? null
          : (_) => setState(() => _pressed = false),
      onTapCancel: widget.onTap == null
          ? null
          : () => setState(() => _pressed = false),
      child: content,
    );
  }
}

/// 最小热区 44（分册 06 §6.5）。
class TapArea extends StatelessWidget {
  final Widget child;
  final VoidCallback? onTap;
  final double minSize;

  const TapArea({
    super.key,
    required this.child,
    this.onTap,
    this.minSize = AetherDimens.minTap,
  });

  @override
  Widget build(BuildContext context) {
    return PressScale(
      scale: 0.88,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(minWidth: minSize, minHeight: minSize),
        child: Center(child: child),
      ),
    );
  }
}

Widget iconTap(
  IconData icon,
  VoidCallback? onTap,
  BuildContext context, {
  Color? color,
  double size = 24,
  String? tooltip,
}) {
  final p = pal(context);
  final btn = TapArea(
    onTap: onTap,
    child: Icon(icon, size: size, color: color ?? p.ink),
  );
  if (tooltip == null) return btn;
  return Tooltip(message: tooltip, child: btn);
}

/// 顶部栏（分册 07 §7.4）：高 64，品牌模式字号 22，标题 19 w800。
class AetherTopBar extends StatelessWidget {
  final String title;
  final bool brand;
  final bool back;
  final VoidCallback? onBack;
  final List<Widget> actions;

  const AetherTopBar({
    super.key,
    required this.title,
    this.brand = false,
    this.back = false,
    this.onBack,
    this.actions = const [],
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return SizedBox(
      height: AetherDimens.topBarHeight,
      child: Padding(
        padding: const EdgeInsets.only(left: 12, right: 8),
        child: Row(
          children: [
            if (back)
              iconTap(
                Icons.arrow_back_rounded,
                onBack ?? () => Navigator.maybePop(context),
                context,
              ),
            Expanded(
              child: Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: brand ? 22 : 19,
                  fontWeight: FontWeight.w800,
                  color: p.ink,
                ),
              ),
            ),
            ...actions,
          ],
        ),
      ),
    );
  }
}

/// 内容卡片（分册 07 §7.1）：圆角 20、轻投影 blur12 offset(0,4) 约 8% 黑，不描边。
class CardBox extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? color;
  final VoidCallback? onTap;

  const CardBox({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.color,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    final box = Container(
      padding: padding,
      decoration: BoxDecoration(
        color: color ?? p.card,
        borderRadius: BorderRadius.circular(AetherDimens.cardRadius),
        boxShadow: const [
          BoxShadow(
            color: Color(0x14000000),
            blurRadius: 12,
            offset: Offset(0, 4),
          ),
        ],
      ),
      child: child,
    );
    if (onTap == null) return box;
    return PressScale(scale: 0.985, onTap: onTap, child: box);
  }
}

/// 分段控件（分册 07 §7.5）：高 38、圆角 16，滑块 280ms `AnimatedPositioned`。
class AetherSegmented extends StatelessWidget {
  final List<String> labels;
  final int index;
  final ValueChanged<int> onChanged;

  const AetherSegmented({
    super.key,
    required this.labels,
    required this.index,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth / labels.length;
        return Container(
          height: AetherDimens.segmentedHeight,
          decoration: BoxDecoration(
            color: p.soft.withValues(alpha: 0.65),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Stack(
            children: [
              AnimatedPositioned(
                duration: AetherMotion.mid,
                curve: AetherMotion.enterCurve,
                left: w * index + 3,
                top: 3,
                bottom: 3,
                width: w - 6,
                child: Container(
                  decoration: BoxDecoration(
                    color: p.card,
                    borderRadius: BorderRadius.circular(13),
                    boxShadow: const [
                      BoxShadow(
                        color: Color(0x14000000),
                        blurRadius: 8,
                        offset: Offset(0, 2),
                      ),
                    ],
                  ),
                ),
              ),
              Row(
                children: [
                  for (var i = 0; i < labels.length; i++)
                    Expanded(
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () => onChanged(i),
                        child: Center(
                          child: AnimatedDefaultTextStyle(
                            duration: AetherMotion.fast,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: i == index
                                  ? FontWeight.w700
                                  : FontWeight.w400,
                              color: i == index ? p.deep : p.muted,
                            ),
                            child: Text(
                              labels[i],
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}

/// 小标签（分册 07 §7.7）。
class SoftPill extends StatelessWidget {
  final String label;
  final Color? bg;
  final Color? fg;
  final IconData? icon;

  const SoftPill(this.label, {super.key, this.bg, this.fg, this.icon});

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg ?? p.soft,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 12, color: fg ?? p.muted),
            const SizedBox(width: 3),
          ],
          Text(label, style: TextStyle(fontSize: 11, color: fg ?? p.muted)),
        ],
      ),
    );
  }
}

/// 选项胶囊（分册 07 §7.6）。
class AetherChoiceChip extends StatelessWidget {
  final String label;
  final bool active;
  final VoidCallback onTap;
  final IconData? icon;

  const AetherChoiceChip({
    super.key,
    required this.label,
    required this.active,
    required this.onTap,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return PressScale(
      scale: 0.96,
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: AetherDimens.minTap),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: BoxDecoration(
          color: active ? p.primary : p.soft,
          borderRadius: BorderRadius.circular(999),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 16, color: active ? p.onPrimary : p.deep),
              const SizedBox(width: 6),
            ],
            Text(
              label,
              style: TextStyle(
                fontSize: 14,
                fontWeight: active ? FontWeight.w700 : FontWeight.w400,
                color: active ? p.onPrimary : p.ink,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 主按钮（分册 07 §7.9）：ghost 幽灵 / danger 危险（危险必须配确认框）。
class AetherButton extends StatelessWidget {
  final String label;
  final VoidCallback? onTap;
  final bool ghost;
  final bool danger;
  final IconData? icon;

  const AetherButton({
    super.key,
    required this.label,
    this.onTap,
    this.ghost = false,
    this.danger = false,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    final Color bg = danger
        ? p.error
        : (ghost ? Colors.transparent : p.primary);
    final Color fg = danger
        ? (p.error.computeLuminance() > 0.42
              ? const Color(0xFF111111)
              : Colors.white)
        : ghost
        ? p.deep
        : p.onPrimary;
    return PressScale(
      scale: 0.96,
      onTap: onTap,
      child: Opacity(
        opacity: onTap == null ? 0.5 : 1,
        child: Container(
          height: 48,
          padding: const EdgeInsets.symmetric(horizontal: 18),
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(AetherDimens.buttonRadius),
            border: ghost ? Border.all(color: p.outline) : null,
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 18, color: fg),
                const SizedBox(width: 6),
              ],
              Text(
                label,
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: fg,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 输入框（分册 07 §7.10）：圆角 14，支持回车确认（密码类不另设规则）。
class AetherField extends StatelessWidget {
  final TextEditingController? controller;
  final String hint;
  final bool obscure;
  final bool autofocus;
  final VoidCallback? onSubmitted;
  final IconData? prefixIcon;
  final TextInputAction? textInputAction;

  const AetherField({
    super.key,
    this.controller,
    required this.hint,
    this.obscure = false,
    this.autofocus = false,
    this.onSubmitted,
    this.prefixIcon,
    this.textInputAction,
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return TextField(
      controller: controller,
      obscureText: obscure,
      autofocus: autofocus,
      onSubmitted: (_) => onSubmitted?.call(),
      textInputAction:
          textInputAction ??
          (onSubmitted != null ? TextInputAction.done : null),
      style: TextStyle(fontSize: 15, color: p.ink),
      decoration: InputDecoration(
        hintText: hint,
        prefixIcon: prefixIcon != null
            ? Icon(prefixIcon, color: p.muted, size: 20)
            : null,
      ),
    );
  }
}

/// 对话框（分册 07 §7.11）：圆角 26，进入 260ms（0.92→1 淡入）、退出 180ms。
Future<T?> showAetherDialog<T>({
  required BuildContext context,
  required String title,
  String? message,
  required List<Widget> actions,
}) {
  return Navigator.of(context).push<T>(
    PageRouteBuilder<T>(
      transitionDuration: AetherMotion.dialogIn,
      reverseTransitionDuration: AetherMotion.dialogOut,
      pageBuilder: (context, animation, secondaryAnimation) {
        return Dialog(
          insetPadding: const EdgeInsets.symmetric(horizontal: 32),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(22, 22, 22, 14),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: Theme.of(context).textTheme.titleMedium),
                if (message != null) ...[
                  const SizedBox(height: 10),
                  Text(
                    message,
                    style: Theme.of(context).textTheme.bodyMedium
                        ?.copyWith(height: 1.5),
                  ),
                ],
                const SizedBox(height: 18),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: actions,
                ),
              ],
            ),
          ),
        );
      },
      transitionsBuilder: (context, animation, secondaryAnimation, child) {
        final curved = CurvedAnimation(
          parent: animation,
          curve: AetherMotion.backCurve,
        );
        return FadeTransition(
          opacity: CurvedAnimation(parent: animation, curve: Curves.easeOut),
          child: ScaleTransition(
            scale: Tween<double>(begin: 0.92, end: 1).animate(curved),
            child: child,
          ),
        );
      },
    ),
  );
}

/// 确认框（分册 11 §11.3）：返回 `Future<bool>`。
/// 分册 V18 的核定：默认焦点落在「取消」，回车不会误删。
Future<bool> confirmDialog(
  BuildContext context,
  String title,
  String message, {
  String confirmLabel = '确定',
  bool danger = false,
}) async {
  final p = pal(context);
  final result = await showAetherDialog<bool>(
    context: context,
    title: title,
    message: message,
    actions: [
      TextButton(
        autofocus: true,
        onPressed: () => Navigator.of(context).pop(false),
        child: const Text('取消'),
      ),
      const SizedBox(width: 8),
      TextButton(
        style: TextButton.styleFrom(foregroundColor: danger ? p.error : p.deep),
        onPressed: () => Navigator.of(context).pop(true),
        child: Text(
          confirmLabel,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
      ),
    ],
  );
  return result ?? false;
}

/// 底部面板（分册 07 §7.12）：顶圆角 26，点击遮罩关闭。
Future<T?> showAetherSheet<T>({
  required BuildContext context,
  String? title,
  required Widget child,
}) {
  final p = pal(context);
  return showModalBottomSheet<T>(
    context: context,
    backgroundColor: Colors.transparent,
    isScrollControlled: true,
    builder: (context) {
      return Container(
        decoration: BoxDecoration(
          color: p.card,
          borderRadius: const BorderRadius.vertical(
            top: Radius.circular(AetherDimens.dialogRadius),
          ),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: p.soft,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                if (title != null) ...[
                  const SizedBox(height: 14),
                  Text(title, style: Theme.of(context).textTheme.titleMedium),
                ],
                const SizedBox(height: 12),
                child,
              ],
            ),
          ),
        ),
      );
    },
  );
}

/// 轻提示（分册 07 §7.13）：底部浮层，1900ms 后淡出、2200ms 移除，不阻塞操作。
void toast(BuildContext context, String message) {
  final overlay = Overlay.of(context, rootOverlay: true);
  final p = pal(context);
  late OverlayEntry entry;
  entry = OverlayEntry(
    builder: (context) =>
        _ToastView(message: message, palette: p, onDone: () => entry.remove()),
  );
  overlay.insert(entry);
}

class _ToastView extends StatefulWidget {
  final String message;
  final AetherPalette palette;
  final VoidCallback onDone;

  const _ToastView({
    required this.message,
    required this.palette,
    required this.onDone,
  });

  @override
  State<_ToastView> createState() => _ToastViewState();
}

class _ToastViewState extends State<_ToastView> {
  bool _visible = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) setState(() => _visible = true);
    });
    Timer(AetherMotion.toastFadeAt, () {
      if (mounted) setState(() => _visible = false);
    });
    Timer(AetherMotion.toastRemoveAt, widget.onDone);
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.palette;
    return Positioned(
      left: 24,
      right: 24,
      bottom: MediaQuery.paddingOf(context).bottom + 112,
      child: IgnorePointer(
        child: Center(
          child: AnimatedOpacity(
            opacity: _visible ? 1 : 0,
            duration: AetherMotion.fast,
            curve: AetherMotion.enterCurve,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: p.dark ? p.card : p.ink,
                borderRadius: BorderRadius.circular(999),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x26000000),
                    blurRadius: 12,
                    offset: Offset(0, 4),
                  ),
                ],
              ),
              child: Text(
                widget.message,
                style: TextStyle(fontSize: 13.5, color: p.dark ? p.ink : p.bg),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 空状态（分册 11 §11.1）：图标上浮淡入 520ms；文案温和不指责。
class EmptyState extends StatefulWidget {
  final IconData icon;
  final String title;
  final String desc;
  final String? actionLabel;
  final VoidCallback? onAction;

  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.desc,
    this.actionLabel,
    this.onAction,
  });

  @override
  State<EmptyState> createState() => _EmptyStateState();
}

class _EmptyStateState extends State<EmptyState>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: AetherMotion.listIn,
  );

  @override
  void initState() {
    super.initState();
    _c.forward();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return AnimatedBuilder(
      animation: _c,
      builder: (context, child) {
        final t = AetherMotion.enterCurve.transform(_c.value);
        return Opacity(
          opacity: t,
          child: Transform.translate(
            offset: Offset(0, 8 * (1 - t)),
            child: child,
          ),
        );
      },
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 76,
              height: 76,
              decoration: BoxDecoration(color: p.soft, shape: BoxShape.circle),
              child: Icon(widget.icon, size: 36, color: p.muted),
            ),
            const SizedBox(height: 16),
            Text(
              widget.title,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            Text(
              widget.desc,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall
                  ?.copyWith(fontSize: 13, height: 1.5),
            ),
            if (widget.actionLabel != null) ...[
              const SizedBox(height: 18),
              AetherButton(label: widget.actionLabel!, onTap: widget.onAction),
            ],
          ],
        ),
      ),
    );
  }
}

/// 开关（分册 07 §7.14；V17 已核定色值）：开=primary 轨 + onPrimary 拇指，
/// 关=soft 轨 + muted 拇指，无描边。桌面悬停手型由 PressScale 提供。
class AetherSwitch extends StatelessWidget {
  final bool value;
  final ValueChanged<bool> onChanged;

  const AetherSwitch({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Semantics(
      toggled: value,
      button: true,
      child: PressScale(
        scale: 0.94,
        onTap: () => onChanged(!value),
        child: SizedBox(
          width: 52,
          height: 44,
          child: Center(
            child: AnimatedContainer(
              duration: AetherMotion.fast,
              curve: AetherMotion.enterCurve,
              width: 52,
              height: 32,
              decoration: BoxDecoration(
                color: value ? p.primary : p.soft,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Stack(
                children: [
                  AnimatedPositioned(
                    duration: AetherMotion.fast,
                    curve: AetherMotion.enterCurve,
                    left: value ? 24 : 4,
                    top: 4,
                    child: Container(
                      width: 24,
                      height: 24,
                      decoration: BoxDecoration(
                        color: value ? p.onPrimary : p.muted,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 章节/区块标题行。
class SectionHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;

  const SectionHeader(this.title, {super.key, this.actionLabel, this.onAction});

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Row(
      children: [
        Expanded(
          child: Text(title, style: Theme.of(context).textTheme.titleMedium),
        ),
        if (actionLabel != null)
          PressScale(
            scale: 0.94,
            onTap: onAction,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
              child: Text(
                actionLabel!,
                style: TextStyle(
                  fontSize: 13,
                  color: p.deep,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
      ],
    );
  }
}

const List<(Color, Color)> _coverPairs = [
  (Color(0xFF3C6090), Color(0xFF6E5676)),
  (Color(0xFF904A40), Color(0xFF705C2E)),
  (Color(0xFF00696D), Color(0xFF3B693A)),
  (Color(0xFF68548D), Color(0xFF8C4A60)),
  (Color(0xFF465D91), Color(0xFF00696D)),
  (Color(0xFF974800), Color(0xFF904A40)),
];

/// 演示封面：正式版替换为真实封面图（走缓存图片组件），此处保证离线可预览。
class CoverArt extends StatelessWidget {
  final int seed;
  final String title;
  final double? width;
  final double? height;
  final bool showTitle;

  const CoverArt({
    super.key,
    required this.seed,
    required this.title,
    this.width,
    this.height,
    this.showTitle = true,
  });

  @override
  Widget build(BuildContext context) {
    final pair = _coverPairs[seed.abs() % _coverPairs.length];
    final initial = title.isEmpty ? '?' : title.characters.first;
    return ClipRRect(
      borderRadius: BorderRadius.circular(AetherDimens.coverRadius),
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [pair.$1, pair.$2],
          ),
        ),
        child: Stack(
          children: [
            Positioned(
              right: -14,
              top: -14,
              child: Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.14),
                  shape: BoxShape.circle,
                ),
              ),
            ),
            Positioned(
              left: -10,
              bottom: -18,
              child: Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.10),
                  shape: BoxShape.circle,
                ),
              ),
            ),
            Center(
              child: Text(
                initial,
                style: const TextStyle(
                  fontSize: 30,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
            ),
            if (showTitle)
              Positioned(
                left: 8,
                right: 8,
                bottom: 8,
                child: Text(
                  title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                    height: 1.3,
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// 未读徽标。
class UnreadBadge extends StatelessWidget {
  final int count;
  const UnreadBadge(this.count, {super.key});

  @override
  Widget build(BuildContext context) {
    if (count <= 0) return const SizedBox.shrink();
    final p = pal(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: p.primary,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        '$count',
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: p.onPrimary,
        ),
      ),
    );
  }
}

/// 网格封面卡（书库网格视图）。
class MangaGridCard extends StatelessWidget {
  final MangaItem manga;
  final VoidCallback onTap;

  const MangaGridCard({super.key, required this.manga, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return PressScale(
      scale: 0.97,
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Stack(
              children: [
                Positioned.fill(
                  child: CoverArt(seed: manga.coverSeed, title: manga.title),
                ),
                if (manga.unreadChapters > 0)
                  Positioned(
                    top: 6,
                    right: 6,
                    child: UnreadBadge(manga.unreadChapters),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Text(
            manga.title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: p.ink,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            manga.author,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 12, color: p.muted),
          ),
        ],
      ),
    );
  }
}

/// 列表行（分册高度沿用 Android manga_list_details_item_height=120）。
class MangaListRow extends StatelessWidget {
  final MangaItem manga;
  final VoidCallback onTap;
  final Widget? trailing;
  final String? subtitle;

  const MangaListRow({
    super.key,
    required this.manga,
    required this.onTap,
    this.trailing,
    this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return PressScale(
      scale: 0.99,
      onTap: onTap,
      child: SizedBox(
        height: AetherDimens.listRowHeight,
        child: Row(
          children: [
            CoverArt(
              seed: manga.coverSeed,
              title: manga.title,
              width: 84,
              height: 112,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    manga.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: p.ink,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    subtitle ?? manga.author,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5, color: p.muted),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      SoftPill(manga.sourceName),
                      SoftPill(manga.status),
                      if (manga.unreadChapters > 0)
                        SoftPill(
                          '未读 ${manga.unreadChapters}',
                          bg: p.primary.withValues(alpha: 0.16),
                          fg: p.deep,
                        ),
                    ],
                  ),
                ],
              ),
            ),
            ?trailing,
          ],
        ),
      ),
    );
  }
}

/// 方向性切换器（分册 09/12）：
/// - 手机：淡入 + 14% 位移，280ms；
/// - 电脑：整宽轮播（ClipRect 裁剪、旧内容整宽滑出），220ms，无淡入，避免双影。
class AetherSlideSwitcher extends StatefulWidget {
  final int index;
  final List<Widget> children;

  const AetherSlideSwitcher({
    super.key,
    required this.index,
    required this.children,
  });

  @override
  State<AetherSlideSwitcher> createState() => _AetherSlideSwitcherState();
}

class _AetherSlideSwitcherState extends State<AetherSlideSwitcher> {
  int _dir = 1;

  @override
  void didUpdateWidget(AetherSlideSwitcher oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.index != oldWidget.index) {
      _dir = widget.index > oldWidget.index ? 1 : -1;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (kDesktopUi) {
      return _DesktopCarousel(
        index: widget.index,
        dir: _dir,
        children: widget.children,
      );
    }
    return AnimatedSwitcher(
      duration: AetherMotion.mid,
      reverseDuration: AetherMotion.mid,
      switchInCurve: AetherMotion.enterCurve,
      switchOutCurve: AetherMotion.exitCurve,
      transitionBuilder: (child, animation) {
        final slide =
            Tween<Offset>(
              begin: Offset(0.14 * _dir, 0),
              end: Offset.zero,
            ).animate(
              CurvedAnimation(
                parent: animation,
                curve: AetherMotion.enterCurve,
              ),
            );
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(position: slide, child: child),
        );
      },
      child: KeyedSubtree(
        key: ValueKey<int>(widget.index),
        child: widget.children[widget.index],
      ),
    );
  }
}

class _DesktopCarousel extends StatefulWidget {
  final int index;
  final int dir;
  final List<Widget> children;

  const _DesktopCarousel({
    required this.index,
    required this.dir,
    required this.children,
  });

  @override
  State<_DesktopCarousel> createState() => _DesktopCarouselState();
}

class _DesktopCarouselState extends State<_DesktopCarousel>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: AetherMotion.desktopMid,
  );
  int _current = 0;
  int _previous = 0;
  int _dir = 1;

  @override
  void initState() {
    super.initState();
    _current = widget.index;
    _previous = widget.index;
  }

  @override
  void didUpdateWidget(_DesktopCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.index != _current) {
      _previous = _current;
      _current = widget.index;
      _dir = widget.dir;
      _c.forward(from: 0);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth;
        return ClipRect(
          child: AnimatedBuilder(
            animation: _c,
            builder: (context, child) {
              final t = _c.value;
              final animating = _c.isAnimating || t < 1;
              return Stack(
                children: [
                  if (animating && _previous != _current)
                    Positioned.fill(
                      child: Transform.translate(
                        offset: Offset(-w * _dir * t, 0),
                        child: widget.children[_previous],
                      ),
                    ),
                  Positioned.fill(
                    child: Transform.translate(
                      offset: animating && _previous != _current
                          ? Offset(w * _dir * (1 - t), 0)
                          : Offset.zero,
                      child: widget.children[_current],
                    ),
                  ),
                ],
              );
            },
          ),
        );
      },
    );
  }
}

/// 列表入场（分册 07 §7.16 WaterfallIn）：520ms，逐项延迟封顶。
class WaterfallIn extends StatelessWidget {
  final Widget child;
  final int index;

  const WaterfallIn({super.key, required this.child, required this.index});

  @override
  Widget build(BuildContext context) {
    final delay = (index * 40).clamp(0, 240);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: AetherMotion.listIn + Duration(milliseconds: delay),
      curve: AetherMotion.enterCurve,
      builder: (context, t, child) {
        return Opacity(
          opacity: t.clamp(0, 1),
          child: Transform.translate(
            offset: Offset(0, 12 * (1 - t)),
            child: child,
          ),
        );
      },
      child: child,
    );
  }
}

/// 长任务进度浮层（分册 11 §11.4）：操作开始立刻出现，步骤文案随时更新。
class ProgressOverlay extends StatelessWidget {
  final bool visible;
  final String message;

  const ProgressOverlay({
    super.key,
    required this.visible,
    required this.message,
  });

  @override
  Widget build(BuildContext context) {
    if (!visible) return const SizedBox.shrink();
    final p = pal(context);
    return Positioned.fill(
      child: ColoredBox(
        color: p.bg.withValues(alpha: 0.72),
        child: Center(
          child: CardBox(
            padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 18),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.6,
                    color: p.primary,
                  ),
                ),
                const SizedBox(width: 14),
                Text(message, style: Theme.of(context).textTheme.bodyMedium),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 导航项配置（主壳层与侧栏/底栏共用）。
class NavTab {
  final IconData icon;
  final IconData activeIcon;
  final String label;
  final int badge;

  const NavTab({
    required this.icon,
    required this.activeIcon,
    required this.label,
    this.badge = 0,
  });
}

/// 底部模糊令牌：手机 sigma16 + 卡片 0.78；电脑无模糊、0.96（分册 12 §12.2）。
Widget blurOrSolid({required Widget child, required AetherPalette palette}) {
  if (kDesktopUi) return child;
  return ClipRRect(
    borderRadius: BorderRadius.circular(999),
    child: BackdropFilter(
      filter: ui.ImageFilter.blur(sigmaX: 16, sigmaY: 16),
      child: child,
    ),
  );
}
