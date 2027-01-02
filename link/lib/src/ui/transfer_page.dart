import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../controller.dart';
import '../model.dart';
import '../nearby.dart';
import '../theme.dart';
import 'nearby_sheet.dart';
import 'widgets.dart';

/// 传输模式（文件对接）：接收状态、附近设备、传输记录合并在同一页，交互参考 LocalSend。
class TransferPage extends StatefulWidget {
  const TransferPage({super.key, required this.controller});

  final LinkController controller;

  @override
  State<TransferPage> createState() => _TransferPageState();
}

class _TransferPageState extends State<TransferPage> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 2),
  )..repeat();

  LinkController get _c => widget.controller;

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  void _snack(String text) {
    if (!mounted) return;
    showAppToast(context, text);
  }

  /// 先选内容：加入待发送列表，不立即发送。
  Future<void> _addFiles() async {
    final result = await FilePicker.platform.pickFiles(allowMultiple: true);
    if (result == null) return;
    final paths = [for (final f in result.files) if (f.path != null) f.path!];
    final n = await _c.stagePaths(paths);
    _snack(n == 0 ? '没有可添加的文件' : '已加入 $n 个文件');
  }

  Future<void> _addFolder() async {
    final dir = await FilePicker.platform.getDirectoryPath();
    if (dir == null) return;
    final n = await _c.stagePaths([dir]);
    _snack(n == 0 ? '文件夹内没有文件' : '已加入 $n 个文件');
  }

  /// 再选目标：把待发送列表发给该设备。
  Future<void> _sendTo(Device d) async {
    if (_c.stagedFiles.isEmpty) {
      _snack('请先添加要发送的文件或文件夹');
      return;
    }
    final count = _c.stagedFiles.length;
    try {
      await _c.sendStagedTo(d);
      _snack('已向 ${d.alias} 发送 $count 个文件，等待对方确认');
    } catch (e) {
      _snack('$e');
    }
  }

  Widget _stagedCard(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final staged = _c.stagedFiles;
    final total = staged.fold<int>(0, (s, f) => s + f.size);
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    staged.isEmpty ? '待发送' : '待发送 · ${staged.length} 个文件 · ${formatBytes(total)}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ),
                IconButton(
                  tooltip: '添加文件',
                  onPressed: _addFiles,
                  icon: const Icon(Icons.note_add_outlined),
                ),
                IconButton(
                  tooltip: '添加文件夹',
                  onPressed: _addFolder,
                  icon: const Icon(Icons.create_new_folder_outlined),
                ),
                if (staged.isNotEmpty)
                  IconButton(
                    tooltip: '清空',
                    onPressed: _c.clearStaged,
                    icon: const Icon(Icons.delete_sweep_outlined),
                  ),
              ],
            ),
            if (staged.isEmpty)
              Padding(
                padding: const EdgeInsets.only(right: 8, bottom: 4),
                child: Text(
                  '先选内容，再点下方设备发送；也可以把文件拖进窗口（Windows）。',
                  style: TextStyle(color: scheme.outline, fontSize: 12.5, height: 1.5),
                ),
              )
            else
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 180),
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: staged.length,
                  itemBuilder: (context, i) {
                    final f = staged[i];
                    return ListTile(
                      dense: true,
                      contentPadding: const EdgeInsets.only(right: 4),
                      leading: const Icon(Icons.insert_drive_file_outlined, size: 20),
                      title: Text(f.name, maxLines: 1, overflow: TextOverflow.ellipsis),
                      subtitle: Text(formatBytes(f.size), style: TextStyle(color: scheme.outline)),
                      trailing: IconButton(
                        tooltip: '移除',
                        icon: const Icon(Icons.close_rounded, size: 18),
                        onPressed: () => _c.unstageAt(i),
                      ),
                    );
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _c,
      builder: (context, _) {
        final now = DateTime.now();
        final devices = _c.devices;
        final records = [..._c.transfers]..sort((a, b) => b.startedAt.compareTo(a.startedAt));
        final hasFinished = records.any((r) => !r.active);
        final scheme = Theme.of(context).colorScheme;

        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          children: [
            _receiveCard(context),
            const SizedBox(height: 12),
            _stagedCard(context),
            const SizedBox(height: 12),
            if (_c.scanning) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(value: _c.scanProgress, minHeight: 4),
              ),
              const SizedBox(height: 6),
            ],
            Row(
              children: [
                Expanded(
                  child: Text(
                    _c.scanStatus.isEmpty ? '附近设备' : '附近设备 · ${_c.scanStatus}',
                    style: TextStyle(color: scheme.outline, fontSize: 12.5, height: 1.5),
                  ),
                ),
                IconButton(
                  tooltip: _c.scanning ? '正在探测' : '重新探测',
                  onPressed: () async {
                    final msg = await _c.rescan();
                    if (!context.mounted) return;
                    showAppToast(context, msg);
                  },
                  icon: _c.scanning
                      ? SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            value: _c.scanProgress,
                          ),
                        )
                      : const Icon(Icons.refresh_rounded),
                ),
                IconButton(
                  tooltip: '数字辅助码',
                  onPressed: () => showPairSheet(context, _c),
                  icon: const Icon(Icons.pin_rounded),
                ),
                IconButton(
                  tooltip: '手动连接',
                  onPressed: () => showManualConnectDialog(context, _c),
                  icon: const Icon(Icons.add_link_rounded),
                ),
              ],
            ),
            if (devices.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 32),
                child: Column(
                  children: [
                    Icon(Icons.radar_rounded, size: 56, color: scheme.outline),
                    const SizedBox(height: 12),
                    Text('正在搜索附近设备…', style: TextStyle(color: scheme.outline)),
                    const SizedBox(height: 4),
                    Text('找不到对方？试试右上角的“手动连接”',
                        style: TextStyle(color: scheme.outline, fontSize: 12)),
                    const SizedBox(height: 8),
                    TextButton.icon(
                      onPressed: () => showPairSheet(context, _c),
                      icon: const Icon(Icons.pin_rounded, size: 18),
                      label: const Text('仍然搜不到？用数字辅助搜索'),
                    ),
                    if (NearbyBridge.supported)
                      TextButton.icon(
                        onPressed: () => showNearbySheet(context, _c),
                        icon: const Icon(Icons.wifi_tethering_rounded, size: 18),
                        label: const Text('热点直连与蓝牙'),
                      ),
                  ],
                ),
              )
            else
              Wrap(
                spacing: 12,
                runSpacing: 12,
                children: [
                  for (var i = 0; i < devices.length; i++)
                    StaggerIn(
                      index: i,
                      child: _DeviceCard(
                        device: devices[i],
                        online: devices[i].isOnline(now),
                        onTap: devices[i].isOnline(now) ? () => _sendTo(devices[i]) : null,
                        staged: _c.stagedFiles.isNotEmpty,
                      ),
                    ),
                ],
              ),
            Row(
              children: [
                const Expanded(child: SectionTitle('传输记录')),
                if (hasFinished)
                  TextButton(
                    onPressed: _c.clearFinishedTransfers,
                    child: const Text('清除已结束'),
                  ),
              ],
            ),
            if (records.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: RiseIn(child: Text('还没有传输记录', style: TextStyle(color: scheme.outline))),
              )
            else
              for (final r in records)
                TransferTile(
                  record: r,
                  onCancel: r.direction == TransferDirection.send
                      ? () => _c.cancelTransfer(r.id)
                      : null,
                  onDelete: () => _c.deleteTransfer(r),
                  onDeleteWithFile: r.direction == TransferDirection.receive && r.savedPath != null
                      ? () => _c.deleteTransfer(r, withFile: true)
                      : null,
                ),
          ],
        );
      },
    );
  }

  /// 接收状态：本机名称、保存位置与地址只显示一次。
  Widget _receiveCard(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final ips = _c.localIps;
    final addresses = ips.isEmpty
        ? '未检测到局域网地址'
        : ips.map((ip) => '$ip:$kLinkPort').join('  ·  ');

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                SizedBox(
                  width: 52,
                  height: 52,
                  child: AnimatedBuilder(
                    animation: _pulse,
                    builder: (context, _) {
                      final t = _pulse.value;
                      return Stack(
                        alignment: Alignment.center,
                        children: [
                          Container(
                            width: 52 * (0.7 + 0.3 * t),
                            height: 52 * (0.7 + 0.3 * t),
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: context.brand.withValues(alpha: 0.18 * (1 - t)),
                            ),
                          ),
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(color: context.brand, shape: BoxShape.circle),
                            child: const Icon(Icons.wifi_tethering_rounded, color: Colors.white, size: 22),
                          ),
                        ],
                      );
                    },
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_c.identity.alias,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 2),
                      Text('可接收文件 · 等待附近设备发送',
                          style: TextStyle(color: scheme.outline, fontSize: 12.5, height: 1.5)),
                    ],
                  ),
                ),
              ],
            ),
            const Divider(height: 24),
            _kvLine(context, Icons.lan_outlined, '本机地址', addresses),
            const SizedBox(height: 6),
            _kvLine(context, Icons.folder_outlined, '保存位置', _c.saveDir),
          ],
        ),
      ),
    );
  }

  Widget _kvLine(BuildContext context, IconData icon, String label, String value) {
    final scheme = Theme.of(context).colorScheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 18, color: scheme.outline),
        const SizedBox(width: 8),
        Text('$label  ', style: TextStyle(fontSize: 12, color: scheme.outline)),
        Expanded(
          child: Text(value,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 12)),
        ),
      ],
    );
  }
}

/// 手动连接对话框：输入对方 IP（可选端口），用引擎 C 直接探测。
Future<void> showManualConnectDialog(BuildContext context, LinkController c) async {
  final input = TextEditingController();
  final text = await showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('手动连接'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('输入对方设备屏幕上显示的 IP（可附加 :端口）。\n适用于组播 / 广播被路由器拦截的网络。'),
          const SizedBox(height: 12),
          TextField(
            controller: input,
            autofocus: true,
            keyboardType: TextInputType.url,
            decoration: const InputDecoration(hintText: '例如 192.168.1.23'),
            onSubmitted: (v) => Navigator.of(ctx).pop(v),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('取消')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(input.text), child: const Text('连接')),
      ],
    ),
  );
  // 不手动 dispose：对话框退场动画期间 TextField 仍可能引用它。
  if (text == null || text.trim().isEmpty) return;
  final msg = await c.addManual(text);
  if (!context.mounted) return;
  showAppToast(context, msg);
}

class _DeviceCard extends StatelessWidget {
  const _DeviceCard({
    required this.device,
    required this.online,
    this.onTap,
    this.staged = false,
  });

  final Device device;
  final bool online;
  final VoidCallback? onTap;
  final bool staged;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return SizedBox(
      width: 160,
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              children: [
                DeviceAvatar(type: device.deviceType, online: online, size: 56),
                const SizedBox(height: 10),
                Text(
                  device.alias,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 6),
                ProtocolChip(protocol: device.protocol),
                if (staged && online)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('点击发送', style: TextStyle(fontSize: 11, color: scheme.primary)),
                  ),
                if (!online)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('离线', style: TextStyle(fontSize: 11, color: scheme.error)),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 自动搜索搜不到设备时的辅助：显示本机数字，或输入对方显示的数字去查找。
Future<void> showPairSheet(BuildContext context, LinkController c) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  return showAppSheet<void>(
    context: context,
    builder: (ctx) => _PairSheet(controller: c, messenger: messenger),
  );
}

class _PairSheet extends StatefulWidget {
  const _PairSheet({required this.controller, required this.messenger});

  final LinkController controller;
  final ScaffoldMessengerState? messenger;

  @override
  State<_PairSheet> createState() => _PairSheetState();
}

class _PairSheetState extends State<_PairSheet> {
  final _input = TextEditingController();

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    final text = _input.text;
    if (text.trim().isEmpty) return;
    final nav = Navigator.of(context);
    final result = await widget.controller.pairByCode(text);
    if (!mounted) return;
    nav.pop();
    showAppToastVia(widget.messenger, result);
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final scheme = Theme.of(context).colorScheme;
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        final code = c.currentPairingCode;
        final spaced = '${code.substring(0, 3)} ${code.substring(3)}';
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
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
                const Text('用数字辅助搜索', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                const SizedBox(height: 4),
                Text(
                  '仅在自动搜索找不到设备时使用。两台设备需处于同一网络（同一 Wi-Fi 或同一虚拟局域网）。',
                  style: TextStyle(fontSize: 12, color: scheme.outline),
                ),
                const SizedBox(height: 18),
                Text('让对方输入这组数字', style: TextStyle(color: scheme.outline, fontSize: 12)),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        spaced,
                        style: const TextStyle(
                            fontSize: 32, fontWeight: FontWeight.w700, letterSpacing: 4),
                      ),
                    ),
                    Text('${c.pairingSecondsLeft}s 后更换',
                        style: TextStyle(fontSize: 12, color: scheme.outline)),
                    IconButton(
                      tooltip: '更换',
                      visualDensity: VisualDensity.compact,
                      onPressed: c.regeneratePairingCode,
                      icon: const Icon(Icons.refresh_rounded),
                    ),
                  ],
                ),
                const Divider(height: 28),
                Text('输入对方显示的数字', style: TextStyle(color: scheme.outline, fontSize: 12)),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _input,
                        enabled: !c.pairing,
                        keyboardType: TextInputType.number,
                        maxLength: 6,
                        decoration: const InputDecoration(
                          hintText: '6 位数字',
                          counterText: '',
                        ),
                        onSubmitted: (_) => _search(),
                      ),
                    ),
                    const SizedBox(width: 12),
                    FilledButton(
                      onPressed: c.pairing ? null : _search,
                      child: const Text('查找'),
                    ),
                  ],
                ),
                if (c.pairing) ...[
                  const SizedBox(height: 12),
                  Text('${c.pairStatus} ${(c.pairProgress * 100).round()}%',
                      style: TextStyle(fontSize: 12, color: scheme.outline)),
                  const SizedBox(height: 6),
                  LinearProgressIndicator(value: c.pairProgress),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}
