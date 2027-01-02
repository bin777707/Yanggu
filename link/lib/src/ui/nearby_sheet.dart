import 'package:flutter/material.dart';

import '../controller.dart';
import '../nearby.dart';
import 'widgets.dart';

/// 近场连接面板：Wi-Fi 热点直连、蓝牙近场发现（仅 Android）。
/// 这些都是辅助手段，不是必经步骤；自动搜索能找到设备时用不到。
Future<void> showNearbySheet(BuildContext context, LinkController c) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  return showAppSheet<void>(
    context: context,
    builder: (ctx) => _NearbySheet(controller: c, messenger: messenger),
  );
}

class _NearbySheet extends StatefulWidget {
  const _NearbySheet({required this.controller, required this.messenger});

  final LinkController controller;
  final ScaffoldMessengerState? messenger;

  @override
  State<_NearbySheet> createState() => _NearbySheetState();
}

class _NearbySheetState extends State<_NearbySheet> {
  bool _busy = false;

  void _toast(String text) {
    showAppToastVia(widget.messenger, text);
  }

  Future<void> _toggleHotspot(bool on) async {
    final c = widget.controller;
    setState(() => _busy = true);
    try {
      if (on) {
        await c.startHotspot();
      } else {
        await c.stopHotspot();
      }
    } on StateError catch (e) {
      _toast(e.message);
    } catch (_) {
      _toast('热点操作失败');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _toggleBle(bool on) async {
    setState(() => _busy = true);
    final msg = await widget.controller.setBluetoothDiscovery(on);
    if (!mounted) return;
    setState(() => _busy = false);
    _toast(msg);
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final scheme = Theme.of(context).colorScheme;
    final android = NearbyBridge.supported;
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        final hotspot = c.hotspot;
        return SafeArea(
          child: SingleChildScrollView(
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
                const Text('近场连接', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                const SizedBox(height: 4),
                Text(
                  '自动搜索找不到对方时再用。以下方式都不经过服务器。',
                  style: TextStyle(fontSize: 12, color: scheme.outline),
                ),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Wi-Fi 热点直连'),
                  subtitle: Text(
                    android
                        ? '开启本机热点后，在对方设备上加入下方显示的 Wi-Fi；可绕开 AP 隔离。'
                        : '仅 Android 支持。Windows 无法开启或加入热点。',
                    style: TextStyle(fontSize: 12, color: scheme.outline),
                  ),
                  value: hotspot != null,
                  onChanged: (!android || _busy) ? null : _toggleHotspot,
                ),
                if (hotspot != null)
                  Padding(
                    padding: const EdgeInsets.only(left: 4, bottom: 8),
                    child: SelectableText(
                      '网络名称：${hotspot['ssid']}\n密码：${hotspot['password']}',
                      style: const TextStyle(fontSize: 13, height: 1.5),
                    ),
                  ),
                const Divider(height: 32),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('蓝牙近场发现'),
                  subtitle: Text(
                    android
                        ? '通过蓝牙交换地址线索，实际数据仍走 Wi-Fi 或热点。'
                        : '仅 Android 支持。Windows 不支持 BLE 广播。',
                    style: TextStyle(fontSize: 12, color: scheme.outline),
                  ),
                  value: c.bleEnabled,
                  onChanged: (!android || _busy) ? null : _toggleBle,
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
