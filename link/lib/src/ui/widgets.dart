import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';

import '../model.dart';
import '../platform_open.dart';
import '../theme.dart';

/// 动效令牌（与书忆设计说明 09 章一致）：全应用共用，不为单个页面另起时长。
/// 规则：时长不超过 320 毫秒（横竖屏切换 420、列表入场 520 为一次性例外）；位移优先于淡入（大窗口）。
const Duration kFast = Duration(milliseconds: 180); // 颜色、小尺寸、图标切换
const Duration kMid = Duration(milliseconds: 280); // 滑块、分段控件、标签淡入
const Duration kDesktopMid = Duration(milliseconds: 220); // 电脑版整宽轮播
const Duration kSlow = Duration(milliseconds: 420); // 横竖屏切换
const Duration kPress = Duration(milliseconds: 120); // 按压反馈
const Duration kDialogIn = Duration(milliseconds: 260);
const Duration kDialogOut = Duration(milliseconds: 180);
const Duration kSheetOut = Duration(milliseconds: 200);
const Duration kRouteIn = Duration(milliseconds: 320);
const Duration kRouteOut = Duration(milliseconds: 260);
const Duration kListIn = Duration(milliseconds: 520);

/// 电脑端（Windows / macOS / Linux）：切换类动效只用位移，不做整层淡入，不做背景模糊。
final bool kDesktopUi = Platform.isWindows || Platform.isMacOS || Platform.isLinux;

/// 当前主色（随配色切换更新，见 setActivePalette）。
Color kBrand = palTeal.primary;

/// 当前配色（供需要读取背景、卡片等颜色的自绘组件使用）。
AppPalette kPal = palTeal;

/// 切换全局配色：更新 kBrand 与 kPal。在 MaterialApp 重建前调用。
void setActivePalette(AppPalette p) {
  kPal = p;
  kBrand = p.primary;
}

/// 按下时轻微缩放的点击反馈，用于卡片、按钮与导航项。
class PressScale extends StatefulWidget {
  const PressScale({super.key, required this.child, required this.onTap, this.scale = 0.96});

  final Widget child;
  final VoidCallback onTap;
  final double scale;

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _down = false;

  void _set(bool v) {
    if (_down != v) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (_) => _set(true),
      onTapCancel: () => _set(false),
      onTapUp: (_) => _set(false),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _down ? widget.scale : 1,
        duration: kPress,
        curve: Curves.easeOut,
        child: widget.child,
      ),
    );
  }
}

IconData deviceIcon(String type) {
  switch (type) {
    case 'phone':
      return Icons.smartphone_rounded;
    case 'tablet':
      return Icons.tablet_mac_rounded;
    default:
      return Icons.computer_rounded;
  }
}

String formatBytes(int bytes) {
  if (bytes < 1024) return '$bytes B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  var value = bytes / 1024;
  var i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return '${value.toStringAsFixed(value >= 100 ? 0 : 1)} ${units[i]}';
}

String formatTime(DateTime t) {
  final now = DateTime.now();
  String two(int v) => v.toString().padLeft(2, '0');
  final hm = '${two(t.hour)}:${two(t.minute)}';
  if (now.year == t.year && now.month == t.month && now.day == t.day) return hm;
  return '${two(t.month)}/${two(t.day)} $hm';
}

String transferStateLabel(TransferRecord r) {
  switch (r.state) {
    case TransferState.waiting:
      return r.direction == TransferDirection.send ? '等待对方确认' : '待确认或等待对方传输';
    case TransferState.running:
      final speed = r.speedBps > 0 ? ' · ${formatBytes(r.speedBps.round())}/s' : '';
      return '传输中 ${(r.progress * 100).toStringAsFixed(0)}%$speed';
    case TransferState.done:
      return r.direction == TransferDirection.send ? '已发送' : '已接收';
    case TransferState.failed:
      return '失败：${r.error ?? '未知错误'}';
    case TransferState.rejected:
      return r.error ?? '已拒绝';
  }
}

/// 设备头像：圆形底色 + 设备类型图标 + 在线小点。
class DeviceAvatar extends StatelessWidget {
  const DeviceAvatar({
    super.key,
    required this.type,
    this.online = true,
    this.size = 44,
    this.icon,
    this.color,
  });

  final String type;
  final bool online;
  final double size;
  final IconData? icon;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final base = color ?? kBrand;
    return Stack(
      clipBehavior: Clip.none,
      children: [
        Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            color: online ? base.withValues(alpha: 0.14) : scheme.surfaceContainerHighest,
            shape: BoxShape.circle,
          ),
          child: Icon(
            icon ?? deviceIcon(type),
            size: size * 0.5,
            color: online ? base : scheme.outline,
          ),
        ),
        if (online)
          Positioned(
            right: 0,
            bottom: 0,
            child: Container(
              width: size * 0.26,
              height: size * 0.26,
              decoration: BoxDecoration(
                color: const Color(0xFF22C55E),
                shape: BoxShape.circle,
                border: Border.all(color: scheme.surface, width: 2),
              ),
            ),
          ),
      ],
    );
  }
}

class ProtocolChip extends StatelessWidget {
  const ProtocolChip({super.key, required this.protocol});

  final String protocol;

  @override
  Widget build(BuildContext context) {
    final isLink = protocol == kProtoLink;
    final color = isLink ? kBrand : const Color(0xFF6366F1);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        protocolBadge(protocol),
        style: TextStyle(fontSize: 11, color: color, fontWeight: FontWeight.w600),
      ),
    );
  }
}

/// 通用浮层路由：进入与退出时长分开设置（showGeneralDialog 不支持单独的退出时长）。
PageRouteBuilder<T> _overlayRoute<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  required Duration inDuration,
  required Duration outDuration,
  required bool barrierDismissible,
  required Color barrierColor,
  required Widget Function(Animation<double> anim, Widget child) transition,
}) {
  return PageRouteBuilder<T>(
    opaque: false,
    barrierDismissible: barrierDismissible,
    barrierColor: barrierColor,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    transitionDuration: inDuration,
    reverseTransitionDuration: outDuration,
    pageBuilder: (ctx, _, _) => builder(ctx),
    transitionsBuilder: (ctx, anim, _, child) => transition(anim, child),
  );
}

/// 底部面板：淡入加从 0.12 位移到 0，进入 260 毫秒、退出 200 毫秒。
Future<T?> showAppSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
}) {
  final scheme = Theme.of(context).colorScheme;
  return Navigator.of(context, rootNavigator: true).push<T>(
    _overlayRoute<T>(
      context: context,
      inDuration: kDialogIn,
      outDuration: kSheetOut,
      barrierDismissible: true,
      barrierColor: Colors.black38,
      builder: (ctx) => Align(
        alignment: Alignment.bottomCenter,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.86),
          child: Material(
            color: scheme.surface,
            clipBehavior: Clip.antiAlias,
            shape: const RoundedRectangleBorder(
              borderRadius: BorderRadius.vertical(top: Radius.circular(26)),
            ),
            child: SingleChildScrollView(child: builder(ctx)),
          ),
        ),
      ),
      transition: (anim, child) {
        final curved = CurvedAnimation(
          parent: anim,
          curve: Curves.easeOutCubic,
          reverseCurve: Curves.easeInCubic,
        );
        return FadeTransition(
          opacity: curved,
          child: SlideTransition(
            position: Tween<Offset>(begin: const Offset(0, 0.12), end: Offset.zero).animate(curved),
            child: child,
          ),
        );
      },
    ),
  );
}

/// 页面切换：进入 320 毫秒、退出 260 毫秒。手机：淡入加 0.06 水平位移；电脑：只用位移。
class LinkRoute<T> extends PageRouteBuilder<T> {
  LinkRoute({required WidgetBuilder builder})
      : super(
          transitionDuration: kRouteIn,
          reverseTransitionDuration: kRouteOut,
          pageBuilder: (ctx, _, _) => builder(ctx),
          transitionsBuilder: (ctx, anim, _, child) {
            final curved = CurvedAnimation(
              parent: anim,
              curve: Curves.easeOutCubic,
              reverseCurve: Curves.easeInCubic,
            );
            final slide = SlideTransition(
              position: Tween<Offset>(begin: const Offset(0.06, 0), end: Offset.zero).animate(curved),
              child: child,
            );
            if (kDesktopUi) return slide;
            return FadeTransition(opacity: curved, child: slide);
          },
        );
}

/// 等待对方确认的最长时间（秒）。LanChat 为 120 秒，Link / LocalSend 为 90 秒。
int acceptWaitSeconds(TransferRecord r) => r.protocol == kProtoLanChat ? 120 : 90;

/// 传输记录卡片（发送 / 接收共用）。
class TransferTile extends StatefulWidget {
  const TransferTile({super.key, required this.record, this.onCancel});

  final TransferRecord record;

  /// 非空时显示取消按钮（仅用于进行中的发送，包括等待确认阶段）。
  final VoidCallback? onCancel;

  @override
  State<TransferTile> createState() => _TransferTileState();
}

class _TransferTileState extends State<TransferTile> {
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    _syncTicker();
  }

  @override
  void didUpdateWidget(covariant TransferTile oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncTicker();
  }

  /// 只有“等待确认”阶段需要每秒刷新倒计时。
  void _syncTicker() {
    final waiting = widget.record.state == TransferState.waiting;
    if (waiting && _ticker == null) {
      _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() {});
      });
    } else if (!waiting && _ticker != null) {
      _ticker!.cancel();
      _ticker = null;
    }
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final r = widget.record;
    final scheme = Theme.of(context).colorScheme;
    final isSend = r.direction == TransferDirection.send;
    final failed = r.state == TransferState.failed || r.state == TransferState.rejected;
    final waiting = r.state == TransferState.waiting;
    final total = acceptWaitSeconds(r);
    final left = (total - DateTime.now().difference(r.startedAt).inSeconds).clamp(0, total).toInt();

    final label = waiting
        ? (isSend ? '等待对方确认 · 剩余 ${left}s' : '等待确认')
        : transferStateLabel(r);

    // 已完成的接收记录可点击，用系统默认应用打开文件（与 LocalSend 一致）。
    final openable = !isSend && r.state == TransferState.done && r.savedPath != null;
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
       onTap: openable ? () => openReceivedFile(context, r.savedPath!) : null,
       child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Icon(
              isSend ? Icons.upload_rounded : Icons.download_rounded,
              color: failed ? scheme.error : kBrand,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(r.fileName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 2),
                  Text(
                    '${isSend ? '发给' : '来自'} ${r.peerName} · ${formatBytes(r.totalBytes)} · $label',
                    style: TextStyle(fontSize: 12, color: failed ? scheme.error : scheme.outline),
                  ),
                  if (r.active) ...[
                    const SizedBox(height: 6),
                    // 等待确认时没有传输进度，用不确定态条，避免把倒计时当作进度。
                    LinearProgressIndicator(
                      value: waiting ? null : r.progress,
                    ),
                  ],
                ],
              ),
            ),
            if (widget.onCancel != null && r.active)
              IconButton(
                tooltip: waiting ? '取消发送' : '取消',
                visualDensity: VisualDensity.compact,
                onPressed: widget.onCancel,
                icon: const Icon(Icons.close_rounded),
              ),
          ],
        ),
       ),
      ),
    );
  }
}

/// 用系统默认应用打开已接收的文件；文件被移走时给出提示。
Future<void> openReceivedFile(BuildContext context, String path) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (!File(path).existsSync()) {
    showAppToastVia(messenger, '文件已不存在，可能被移动或删除');
    return;
  }
  final error = await openFileExternally(path);
  if (error != null) {
    showAppToastVia(messenger, '无法打开文件：$error');
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 20, 4, 8),
      child: Text(
        text,
        style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: kPal.deep),
      ),
    );
  }
}

/// 对话框：淡入加缩放 0.92→1（进入 easeOutBack），进入 260 毫秒、退出 180 毫秒。
Future<T?> showAppDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool barrierDismissible = true,
}) {
  return Navigator.of(context, rootNavigator: true).push<T>(
    _overlayRoute<T>(
      context: context,
      inDuration: kDialogIn,
      outDuration: kDialogOut,
      barrierDismissible: barrierDismissible,
      barrierColor: Colors.black54,
      builder: builder,
      transition: (anim, child) {
        final curved = CurvedAnimation(
          parent: anim,
          curve: Curves.easeOutBack,
          reverseCurve: Curves.easeInCubic,
        );
        return FadeTransition(
          opacity: anim,
          child: ScaleTransition(
            scale: Tween<double>(begin: 0.92, end: 1).animate(curved),
            child: child,
          ),
        );
      },
    ),
  );
}

/// 列表项入场：淡入加轻微上移，总时长 520 毫秒，按序号错峰（每项延迟约 80 毫秒，最多到 60% 处开始）。
class StaggerIn extends StatefulWidget {
  const StaggerIn({super.key, required this.index, required this.child});

  final int index;
  final Widget child;

  @override
  State<StaggerIn> createState() => _StaggerInState();
}

class _StaggerInState extends State<StaggerIn> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: kListIn,
  );
  late final Animation<double> _anim;

  @override
  void initState() {
    super.initState();
    final start = (widget.index * 0.08).clamp(0.0, 0.6).toDouble();
    _anim = CurvedAnimation(
      parent: _controller,
      curve: Interval(start, 1, curve: Curves.easeOutCubic),
    );
    _controller.forward();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: _anim,
      child: SlideTransition(
        position: Tween<Offset>(begin: const Offset(0, 0.04), end: Offset.zero).animate(_anim),
        child: widget.child,
      ),
    );
  }
}

/// 同一台设备的协议选择器：显示当前协议徽标；有多个可用协议时点开切换。
/// [current] 为当前使用的入口，[options] 为同一设备的所有入口（每个协议一个）。
class ProtocolPicker extends StatelessWidget {
  const ProtocolPicker({
    super.key,
    required this.current,
    required this.options,
    required this.onSelected,
  });

  final Device current;
  final List<Device> options;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final label = Text(
      current.protocolLabel,
      style: TextStyle(fontSize: 11, color: scheme.primary, fontWeight: FontWeight.w600),
    );
    if (options.length <= 1) {
      return Padding(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), child: label);
    }
    return PopupMenuButton<String>(
      tooltip: '选择协议',
      onSelected: onSelected,
      itemBuilder: (_) => [
        for (final d in options)
          PopupMenuItem<String>(
            value: d.protocol,
            child: Row(
              children: [
                Expanded(child: Text(d.protocolLabel)),
                if (d.protocol == current.protocol)
                  Icon(Icons.check, size: 18, color: scheme.primary),
              ],
            ),
          ),
      ],
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [label, Icon(Icons.arrow_drop_down, size: 16, color: scheme.primary)],
        ),
      ),
    );
  }
}

/// 轻提示（仿书忆 shuyiToast）：底部居中，180 毫秒淡入；1900 毫秒后开始 300 毫秒淡出；2200 毫秒后从浮层移除。
void showAppToast(BuildContext context, String message) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  late final OverlayEntry entry;
  var removed = false;
  void remove() {
    if (removed) return;
    removed = true;
    entry.remove();
  }

  entry = OverlayEntry(
    builder: (ctx) => Positioned(
      left: 0,
      right: 0,
      bottom: MediaQuery.paddingOf(ctx).bottom + (kDesktopUi ? 32 : 112),
      child: IgnorePointer(
        child: Center(child: _ToastBubble(message: message, onRemove: remove)),
      ),
    ),
  );
  overlay.insert(entry);
}

/// 用 messenger 弹出轻提示；messenger 为空或页面已关闭时静默忽略。
void showAppToastVia(ScaffoldMessengerState? messenger, String message) {
  if (messenger == null || !messenger.mounted) return;
  showAppToast(messenger.context, message);
}

class _ToastBubble extends StatefulWidget {
  const _ToastBubble({required this.message, required this.onRemove});

  final String message;
  final VoidCallback onRemove;

  @override
  State<_ToastBubble> createState() => _ToastBubbleState();
}

class _ToastBubbleState extends State<_ToastBubble> {
  bool _shown = false;
  bool _fading = false;
  final List<Timer> _timers = [];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) setState(() => _shown = true);
    });
    _timers.add(Timer(const Duration(milliseconds: 1900), () {
      if (mounted) setState(() => _fading = true);
    }));
    _timers.add(Timer(const Duration(milliseconds: 2200), () {
      if (mounted) widget.onRemove();
    }));
  }

  @override
  void dispose() {
    for (final t in _timers) {
      t.cancel();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final visible = _shown && !_fading;
    final d = _fading ? const Duration(milliseconds: 300) : kFast;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 480),
      child: AnimatedOpacity(
        opacity: visible ? 1 : 0,
        duration: d,
        curve: Curves.easeOutCubic,
        child: AnimatedSlide(
          offset: visible ? Offset.zero : const Offset(0, 0.3),
          duration: d,
          curve: Curves.easeOutCubic,
          child: Material(
            color: scheme.inverseSurface,
            borderRadius: BorderRadius.circular(14),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              child: Text(
                widget.message,
                style: TextStyle(color: scheme.onInverseSurface, fontSize: 14),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 空状态内容上浮淡入：520 毫秒，上浮 12 像素（书忆“空状态”动效）。
class RiseIn extends StatefulWidget {
  const RiseIn({super.key, required this.child});

  final Widget child;

  @override
  State<RiseIn> createState() => _RiseInState();
}

class _RiseInState extends State<RiseIn> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: kListIn)..forward();
  late final Animation<double> _t = CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _t,
      builder: (context, child) => Opacity(
        opacity: _t.value,
        child: Transform.translate(offset: Offset(0, (1 - _t.value) * 12), child: child),
      ),
      child: widget.child,
    );
  }
}
