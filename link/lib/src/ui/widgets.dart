import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:open_filex/open_filex.dart';

import '../model.dart';
import '../theme.dart';

/// 动效时长：全应用统一使用这三档，保证节奏一致。
const Duration kFast = Duration(milliseconds: 180);
const Duration kMid = Duration(milliseconds: 280);
const Duration kSlow = Duration(milliseconds: 420);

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
  const PressScale({super.key, required this.child, required this.onTap, this.scale = 0.97});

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
        duration: const Duration(milliseconds: 120),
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

/// 协议选择器：点击徽标，在底部弹出同一台机器的可用协议列表（Link 默认）。
class ProtocolPicker extends StatelessWidget {
  const ProtocolPicker({
    super.key,
    required this.current,
    required this.options,
    required this.onSelected,
  });

  /// 当前使用的协议条目。
  final Device current;

  /// 同一台机器的全部协议条目。
  final List<Device> options;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    final chip = ProtocolChip(protocol: current.protocol);
    if (options.length <= 1) return chip;
    return PressScale(
      scale: 0.94,
      onTap: () => showAppSheet<void>(
        context: context,
        builder: (ctx) => _ProtocolSheet(
          current: current,
          options: options,
          onSelected: (p) {
            Navigator.of(ctx).pop();
            onSelected(p);
          },
        ),
      ),
      child: chip,
    );
  }
}

class _ProtocolSheet extends StatelessWidget {
  const _ProtocolSheet({required this.current, required this.options, required this.onSelected});

  final Device current;
  final List<Device> options;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final now = DateTime.now();
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: scheme.outlineVariant,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(current.alias, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            Text('${current.ip} · 选择连接方式', style: TextStyle(fontSize: 12, color: scheme.outline)),
            const SizedBox(height: 8),
            for (final d in options)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(
                  d.protocol == current.protocol
                      ? Icons.radio_button_checked_rounded
                      : Icons.radio_button_off_rounded,
                  color: d.protocol == current.protocol ? kBrand : scheme.outline,
                ),
                title: Text(d.protocolLabel),
                subtitle: Text(
                  d.isOnline(now) ? '在线' : '离线',
                  style: TextStyle(color: d.isOnline(now) ? kBrand : scheme.outline),
                ),
                onTap: () => onSelected(d.protocol),
              ),
          ],
        ),
      ),
    );
  }
}

/// 底部弹出面板：淡入 + 自下而上 0.12 位移，进入 260ms，退出 200ms（与 书忆 一致）。
Future<T?> showAppSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
}) {
  final scheme = Theme.of(context).colorScheme;
  return showGeneralDialog<T>(
    context: context,
    barrierDismissible: true,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    barrierColor: Colors.black38,
    transitionDuration: const Duration(milliseconds: 260),
    pageBuilder: (ctx, _, _) => Align(
      alignment: Alignment.bottomCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * 0.86),
        child: Material(
          color: scheme.surface,
          clipBehavior: Clip.antiAlias,
          shape: const RoundedRectangleBorder(
            borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
          ),
          child: SingleChildScrollView(child: builder(ctx)),
        ),
      ),
    ),
    transitionBuilder: (ctx, anim, _, child) {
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
  );
}

/// 页面切换：320ms 进入、260ms 退出，淡入加右侧滑入。
class LinkRoute<T> extends PageRouteBuilder<T> {
  LinkRoute({required WidgetBuilder builder})
      : super(
          transitionDuration: const Duration(milliseconds: 320),
          reverseTransitionDuration: const Duration(milliseconds: 260),
          pageBuilder: (ctx, _, _) => builder(ctx),
          transitionsBuilder: (ctx, anim, _, child) {
            final curved = CurvedAnimation(parent: anim, curve: Curves.easeOutCubic);
            return FadeTransition(
              opacity: curved,
              child: SlideTransition(
                position: Tween<Offset>(begin: const Offset(0.04, 0), end: Offset.zero)
                    .animate(curved),
                child: child,
              ),
            );
          },
        );
}

/// 传输记录卡片（发送 / 接收共用）。
/// 等待对方确认的最长时间（秒）。LanChat 为 120 秒，Link / LocalSend 为 90 秒。
int acceptWaitSeconds(TransferRecord r) => r.protocol == kProtoLanChat ? 120 : 90;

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
                    LinearProgressIndicator(
                      value: waiting ? left / total : r.progress,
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
    messenger?.showSnackBar(const SnackBar(content: Text('文件已不存在，可能被移动或删除')));
    return;
  }
  final result = await OpenFilex.open(path);
  if (result.type != ResultType.done) {
    messenger?.showSnackBar(SnackBar(content: Text('无法打开文件：${result.message}')));
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 16, 4, 8),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w700,
          color: Theme.of(context).colorScheme.primary,
        ),
      ),
    );
  }
}

/// 对话框：淡入加缩放 0.92→1（easeOutBack），260 毫秒。
/// 与书忆的对话框动效参数一致（见 书忆 docs/09-动效系统）。
Future<T?> showAppDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool barrierDismissible = true,
}) {
  return showGeneralDialog<T>(
    context: context,
    barrierDismissible: barrierDismissible,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    barrierColor: Colors.black54,
    // showGeneralDialog 不支持单独的退出时长，退出与进入同为 260 毫秒。
    transitionDuration: const Duration(milliseconds: 260),
    pageBuilder: (ctx, _, _) => builder(ctx),
    transitionBuilder: (ctx, anim, _, child) {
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
    duration: const Duration(milliseconds: 520),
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
