import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../controller.dart';
import '../nearby.dart';
import '../theme.dart';
import 'widgets.dart';

/// 近场连接面板：二维码配对、热点直连、蓝牙近场发现。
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

  Future<void> _scan() async {
    final nav = Navigator.of(context);
    final messenger = widget.messenger;
    final c = widget.controller;
    if (!await NearbyBridge.requestCameraPermission()) {
      _toast('需要相机权限才能扫码');
      return;
    }
    if (!mounted) return;
    final raw = await nav.push<String>(
      MaterialPageRoute(builder: (_) => const _ScanPage()),
    );
    if (raw == null || raw.isEmpty) return;
    final String result;
    if (raw.startsWith('link://')) {
      result = await c.pairWithPayload(raw);
    } else if (raw.startsWith('WIFI:')) {
      result = await c.joinHotspotFromPayload(raw);
    } else {
      result = '无法识别这个二维码';
    }
    if (!mounted) return;
    nav.pop();
    showAppToastVia(messenger, result);
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final scheme = Theme.of(context).colorScheme;
    final android = NearbyBridge.supported;
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        final hotspotQr = c.hotspotPayload;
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
                const SizedBox(height: 16),
                const Text('二维码配对', style: TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text(
                  '让对方扫这个码，即可获得本机地址与配对码。',
                  style: TextStyle(fontSize: 12, color: scheme.outline),
                ),
                const SizedBox(height: 12),
                Center(
                  child: Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(kRadiusControl),
                    ),
                    child: _DeferredQr(data: c.pairingPayload(), size: 180),
                  ),
                ),
                const SizedBox(height: 12),
                if (android)
                  Center(
                    child: FilledButton.tonalIcon(
                      onPressed: _busy ? null : _scan,
                      icon: const Icon(Icons.qr_code_scanner_rounded, size: 18),
                      label: const Text('扫描对方的二维码'),
                    ),
                  )
                else
                  Text(
                    '当前平台暂不支持扫码，可在对方设备上查看二维码后用手机扫描。',
                    style: TextStyle(fontSize: 12, color: scheme.outline),
                  ),
                const Divider(height: 32),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Wi-Fi 热点直连'),
                  subtitle: Text(
                    android
                        ? '开启本机热点，对方扫码即可连入；可绕开 AP 隔离。'
                        : '仅 Android 支持。Windows 无法开启或加入热点。',
                    style: TextStyle(fontSize: 12, color: scheme.outline),
                  ),
                  value: hotspotQr != null,
                  onChanged: (!android || _busy) ? null : _toggleHotspot,
                ),
                if (hotspotQr != null) ...[
                  const SizedBox(height: 8),
                  Center(
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(kRadiusControl),
                      ),
                      child: QrImageView(data: hotspotQr, size: 160, backgroundColor: Colors.white),
                    ),
                  ),
                ],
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

class _ScanPage extends StatefulWidget {
  const _ScanPage();

  @override
  State<_ScanPage> createState() => _ScanPageState();
}

class _ScanPageState extends State<_ScanPage> {
  // 只识别二维码，减少 ML Kit 负担；相机等路由动画结束后再启动，避免转场卡顿。
  final MobileScannerController _scanner = MobileScannerController(
    autoStart: false,
    formats: const [BarcodeFormat.qrCode],
  );
  bool _done = false;

  @override
  void initState() {
    super.initState();
    Future<void>.delayed(kRouteIn + const Duration(milliseconds: 60), () {
      if (mounted && !_done) _scanner.start();
    });
  }

  @override
  void dispose() {
    _scanner.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture capture) {
    if (_done) return;
    for (final b in capture.barcodes) {
      final v = b.rawValue;
      if (v == null) continue;
      if (v.startsWith('link://') || v.startsWith('WIFI:')) {
        _done = true;
        Navigator.of(context).pop(v);
        return;
      }
    }
  }

  String _errorText(MobileScannerException e) {
    switch (e.errorCode) {
      case MobileScannerErrorCode.permissionDenied:
        return '没有相机权限，请在系统设置中允许“涟”使用相机';
      case MobileScannerErrorCode.unsupported:
        return '这台设备不支持扫码';
      default:
        return '相机启动失败，可能被其他应用占用';
    }
  }

  Widget _errorView(MobileScannerException e) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.no_photography_rounded, size: 48, color: Colors.white70),
            const SizedBox(height: 16),
            Text(
              _errorText(e),
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white, height: 1.5),
            ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: () => _scanner.start(),
              child: const Text('重试'),
            ),
            if (e.errorCode == MobileScannerErrorCode.permissionDenied) ...[
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => openAppSettings(),
                child: const Text('打开系统设置'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(title: const Text('扫描二维码')),
      body: Stack(
        alignment: Alignment.center,
        children: [
          MobileScanner(
            controller: _scanner,
            onDetect: _onDetect,
            placeholderBuilder: (context, _) =>
                const ColoredBox(color: Colors.black),
            errorBuilder: (context, error, _) => _errorView(error),
          ),
          const Positioned(
            bottom: 40,
            child: Text(
              '对准对方的配对码或热点码',
              style: TextStyle(color: Colors.white, shadows: [Shadow(blurRadius: 6)]),
            ),
          ),
        ],
      ),
    );
  }
}

/// 二维码等路由转场结束后再绘制，避免打开页面时掉帧。
class _DeferredQr extends StatefulWidget {
  const _DeferredQr({required this.data, required this.size});

  final String data;
  final double size;

  @override
  State<_DeferredQr> createState() => _DeferredQrState();
}

class _DeferredQrState extends State<_DeferredQr> {
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    Future<void>.delayed(kRouteIn + const Duration(milliseconds: 40), () {
      if (mounted) setState(() => _ready = true);
    });
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready) return SizedBox(width: widget.size, height: widget.size);
    return QrImageView(data: widget.data, size: widget.size, backgroundColor: Colors.white);
  }
}
