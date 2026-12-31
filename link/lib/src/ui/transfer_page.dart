import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../controller.dart';
import '../model.dart';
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
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _sendTo(Device d) async {
    final result = await FilePicker.platform.pickFiles(allowMultiple: true);
    if (result == null) return;
    final files = [
      for (final f in result.files)
        if (f.path != null) OutgoingFile(path: f.path!, name: f.name, size: f.size),
    ];
    if (files.isEmpty) return;
    try {
      await _c.sendFiles(d, files);
      _snack('已向 ${d.alias} 发送 ${files.length} 个文件，等待对方确认');
    } catch (e) {
      _snack('$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _c,
      builder: (context, _) {
        final now = DateTime.now();
        final devices = _c.devices;
        final records = _c.transfers.reversed.toList();
        final hasFinished = records.any((r) => !r.active);
        final scheme = Theme.of(context).colorScheme;

        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          children: [
            _receiveCard(context),
            const SizedBox(height: 12),
            _pairCard(context),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: Text(
                    _c.scanStatus.isEmpty ? '附近设备' : '附近设备 · ${_c.scanStatus}',
                    style: TextStyle(color: scheme.outline, fontSize: 13),
                  ),
                ),
                IconButton(
                  tooltip: '重新探测',
                  onPressed: _c.settings.scanEnabled ? () => _c.rescan() : null,
                  icon: const Icon(Icons.refresh_rounded),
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
                        options: _c.protocolOptionsFor(devices[i]),
                        onSelected: (p) => _c.setPreferredProtocol(devices[i].ip, p),
                        onTap: devices[i].isOnline(now) ? () => _sendTo(devices[i]) : null,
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
                child: Text('还没有传输记录', style: TextStyle(color: scheme.outline)),
              )
            else
              for (final r in records)
                TransferTile(
                  record: r,
                  onCancel: r.direction == TransferDirection.send
                      ? () => _c.cancelTransfer(r.id)
                      : null,
                ),
          ],
        );
      },
    );
  }

  /// 接收状态：本机名称、保存位置与地址只显示一次。
  Widget _pairCard(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final code = _c.currentPairingCode;
    final spaced = '${code.substring(0, 3)} ${code.substring(3)}';
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text('配对码', style: TextStyle(fontWeight: FontWeight.w700)),
                ),
                Text('${_c.pairingSecondsLeft}s 后更换',
                    style: TextStyle(fontSize: 12, color: scheme.outline)),
                IconButton(
                  tooltip: '更换配对码',
                  visualDensity: VisualDensity.compact,
                  onPressed: _c.regeneratePairingCode,
                  icon: const Icon(Icons.refresh_rounded),
                ),
              ],
            ),
            Text(
              spaced,
              style: const TextStyle(fontSize: 34, fontWeight: FontWeight.w700, letterSpacing: 4),
            ),
            const SizedBox(height: 4),
            Text(
              '在另一台设备上点击“输入配对码”，输入上面的数字即可自动找到并配对。',
              style: TextStyle(fontSize: 12, color: scheme.outline),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: Text(
                    _c.pairing ? '${_c.pairStatus} ${(_c.pairProgress * 100).round()}%' : '',
                    style: TextStyle(fontSize: 12, color: scheme.outline),
                  ),
                ),
                FilledButton.tonal(
                  onPressed: _c.pairing ? null : () => showPairDialog(context, _c),
                  child: const Text('输入配对码'),
                ),
              ],
            ),
            if (_c.pairing) ...[
              const SizedBox(height: 6),
              LinearProgressIndicator(value: _c.pairProgress),
            ],
          ],
        ),
      ),
    );
  }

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
                              color: kBrand.withValues(alpha: 0.18 * (1 - t)),
                            ),
                          ),
                          Container(
                            width: 40,
                            height: 40,
                            decoration: BoxDecoration(color: kBrand, shape: BoxShape.circle),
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
                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 2),
                      Text('可接收文件 · 等待附近设备发送',
                          style: TextStyle(color: scheme.outline, fontSize: 13)),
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
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
}

class _DeviceCard extends StatelessWidget {
  const _DeviceCard({
    required this.device,
    required this.online,
    required this.options,
    required this.onSelected,
    this.onTap,
  });

  final Device device;
  final bool online;
  final List<Device> options;
  final ValueChanged<String> onSelected;
  final VoidCallback? onTap;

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
                ProtocolPicker(current: device, options: options, onSelected: onSelected),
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

/// 输入对方显示的 6 位配对码，并在同一网络内查找、配对。结果通过 SnackBar 提示。
Future<void> showPairDialog(BuildContext context, LinkController c) async {
  final messenger = ScaffoldMessenger.maybeOf(context);
  final input = TextEditingController();
  final text = await showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: const Text('输入配对码'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('输入对方屏幕上显示的 6 位数字。两台设备需要在同一网络（同一 Wi-Fi 或同一虚拟局域网）。'),
          const SizedBox(height: 12),
          TextField(
            controller: input,
            autofocus: true,
            keyboardType: TextInputType.number,
            maxLength: 6,
            decoration: const InputDecoration(hintText: '例如 123456'),
            onSubmitted: (v) => Navigator.of(ctx).pop(v),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('取消')),
        FilledButton(onPressed: () => Navigator.of(ctx).pop(input.text), child: const Text('配对')),
      ],
    ),
  );
  // 同 showManualConnectDialog：不手动 dispose，避免退场动画期间引用失效。
  if (text == null || text.trim().isEmpty) return;
  final result = await c.pairByCode(text);
  messenger?.showSnackBar(SnackBar(content: Text(result)));
}
