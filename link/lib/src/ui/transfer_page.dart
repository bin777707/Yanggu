import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../controller.dart';
import '../model.dart';
import 'widgets.dart';

/// 传输模式（文件对接）：发送 / 接收两个视图，交互参考 LocalSend。
class TransferPage extends StatefulWidget {
  const TransferPage({super.key, required this.controller});

  final LinkController controller;

  @override
  State<TransferPage> createState() => _TransferPageState();
}

class _TransferPageState extends State<TransferPage> with SingleTickerProviderStateMixin {
  int _tab = 0; // 0 = 发送, 1 = 接收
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
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          children: [
            Row(
              children: [
                Expanded(
                  child: SegmentedButton<int>(
                    segments: const [
                      ButtonSegment(value: 0, icon: Icon(Icons.north_east_rounded), label: Text('发送')),
                      ButtonSegment(value: 1, icon: Icon(Icons.south_west_rounded), label: Text('接收')),
                    ],
                    selected: {_tab},
                    onSelectionChanged: (s) => setState(() => _tab = s.first),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (_tab == 0) _sendView(context) else _receiveView(context),
          ],
        );
      },
    );
  }

  Widget _sendView(BuildContext context) {
    final devices = _c.devices;
    final now = DateTime.now();
    final scheme = Theme.of(context).colorScheme;
    final sends = _c.transfers.where((t) => t.direction == TransferDirection.send).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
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
            padding: const EdgeInsets.symmetric(vertical: 40),
            child: Column(
              children: [
                Icon(Icons.radar_rounded, size: 56, color: scheme.outline),
                const SizedBox(height: 12),
                Text('正在搜索附近设备…', style: TextStyle(color: scheme.outline)),
                const SizedBox(height: 4),
                Text('找不到对方？试试右上角的“手动连接”', style: TextStyle(color: scheme.outline, fontSize: 12)),
              ],
            ),
          )
        else
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              for (final d in devices)
                _DeviceCard(
                  device: d,
                  online: d.isOnline(now),
                  onTap: d.isOnline(now) ? () => _sendTo(d) : null,
                ),
            ],
          ),
        if (sends.isNotEmpty) ...[
          const SectionTitle('发送记录'),
          for (final r in sends)
            TransferTile(record: r, onCancel: () => _c.cancelTransfer(r.id)),
        ],
      ],
    );
  }

  Widget _receiveView(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final receives = _c.transfers.where((t) => t.direction == TransferDirection.receive).toList();
    final ips = _c.localIps;
    final addresses = ips.isEmpty
        ? '未检测到局域网地址'
        : ips.map((ip) => '$ip:$kLinkPort').join('  ·  ');

    return Column(
      children: [
        const SizedBox(height: 16),
        SizedBox(
          height: 220,
          child: AnimatedBuilder(
            animation: _pulse,
            builder: (context, _) {
              return Stack(
                alignment: Alignment.center,
                children: [
                  for (final phase in const [0.0, 0.5])
                    Container(
                      width: 120 + 120 * ((_pulse.value + phase) % 1),
                      height: 120 + 120 * ((_pulse.value + phase) % 1),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: kBrand.withValues(alpha: 0.18 * (1 - (_pulse.value + phase) % 1)),
                      ),
                    ),
                  Container(
                    width: 110,
                    height: 110,
                    decoration: const BoxDecoration(color: kBrand, shape: BoxShape.circle),
                    child: const Icon(Icons.wifi_tethering_rounded, color: Colors.white, size: 48),
                  ),
                ],
              );
            },
          ),
        ),
        Text(_c.identity.alias, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
        const SizedBox(height: 6),
        Text('等待附近设备发送文件', style: TextStyle(color: scheme.outline)),
        const SizedBox(height: 12),
        Card(
          child: ListTile(
            leading: const Icon(Icons.lan_outlined),
            title: const Text('本机地址'),
            subtitle: Text(addresses),
          ),
        ),
        Card(
          child: ListTile(
            leading: const Icon(Icons.folder_outlined),
            title: const Text('保存位置'),
            subtitle: Text(_c.saveDir, maxLines: 2, overflow: TextOverflow.ellipsis),
          ),
        ),
        if (receives.isNotEmpty) ...[
          const SectionTitle('接收记录'),
          for (final r in receives) TransferTile(record: r),
        ],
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
  const _DeviceCard({required this.device, required this.online, this.onTap});

  final Device device;
  final bool online;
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
                const SizedBox(height: 2),
                Text(
                  device.ip,
                  style: TextStyle(fontSize: 12, color: scheme.outline),
                ),
                const SizedBox(height: 6),
                ProtocolChip(protocol: device.protocol),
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
