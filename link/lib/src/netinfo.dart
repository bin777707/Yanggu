import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';

/// 一张本机网卡上的 IPv4 地址。
class LocalNic {
  const LocalNic({
    required this.name,
    required this.ip,
    required this.prefix,
    required this.physical,
  });

  final String name;
  final String ip;

  /// 子网掩码长度，例如 24。平台拿不到时按 24 处理。
  final int prefix;

  /// 是否为真实的 Wi-Fi / 以太网卡。VPN、TUN、代理、虚拟机网卡都不是。
  final bool physical;

  /// 该网段的定向广播地址，例如 192.168.1.23/24 -> 192.168.1.255。
  String get broadcast => ipFromInt(ipToInt(ip)! | (~_mask(prefix) & 0xFFFFFFFF));

  /// 网络地址，例如 192.168.1.0。
  String get network => ipFromInt(ipToInt(ip)! & _mask(prefix));
}

const _kLinkNicChannel = MethodChannel('link/netinfo');

/// 虚拟网卡与代理网卡的名称特征（Linux / macOS / Windows 通用）。
final RegExp _virtualName = RegExp(
  r'(tun|tap|utun|wg|wireguard|wintun|ppp|vpn|tailscale|zerotier|zt|sing|clash|meta|v2ray|'
  r'docker|veth|br-|vmnet|virbr|vethernet|hyper-v|wsl|loopback|virtual|vmware|virtualbox|bluetooth)',
  caseSensitive: false,
);

/// 代理工具常用的“假 IP”网段，以及 Tailscale 的 CGNAT 段。这些地址不是局域网地址。
bool _isProxyOrOverlayAddress(String ip) {
  final v = ipToInt(ip);
  if (v == null) return false;
  bool inCidr(String net, int prefix) => (v & _mask(prefix)) == ipToInt(net)!;
  return inCidr('198.18.0.0', 15) || inCidr('100.64.0.0', 10);
}

/// 把 IPv4 字符串转为整数，失败返回 null。
int? ipToInt(String ip) {
  final parts = ip.split('.');
  if (parts.length != 4) return null;
  var v = 0;
  for (final p in parts) {
    final n = int.tryParse(p);
    if (n == null || n < 0 || n > 255) return null;
    v = (v << 8) | n;
  }
  return v;
}

String ipFromInt(int v) =>
    '${(v >> 24) & 0xFF}.${(v >> 16) & 0xFF}.${(v >> 8) & 0xFF}.${v & 0xFF}';

int _mask(int prefix) => prefix <= 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) & 0xFFFFFFFF;

/// 两个地址是否处于同一个网段（按给定的掩码长度）。
bool sameSubnet(String a, String b, int prefix) {
  final x = ipToInt(a);
  final y = ipToInt(b);
  if (x == null || y == null) return false;
  return (x & _mask(prefix)) == (y & _mask(prefix));
}

/// 列出本机所有 IPv4 网卡，并标注是否为物理网卡。
Future<List<LocalNic>> listLocalNics() async {
  if (Platform.isAndroid) {
    final fromNative = await _listAndroid();
    if (fromNative != null) return fromNative;
  }
  if (Platform.isWindows) {
    final fromPs = await _listWindows();
    if (fromPs != null) return fromPs;
  }
  return _listGeneric();
}

Future<List<LocalNic>?> _listAndroid() async {
  try {
    final raw = await _kLinkNicChannel.invokeMethod<List<dynamic>>('listNetworks');
    if (raw == null) return null;
    final out = <LocalNic>[];
    for (final e in raw.cast<Map<dynamic, dynamic>>()) {
      final ip = e['ip'] as String?;
      if (ip == null || ip.startsWith('127.') || ip.startsWith('169.254.')) continue;
      final vpn = e['vpn'] == true;
      final physical = e['physical'] == true && !vpn && !_isProxyOrOverlayAddress(ip);
      out.add(LocalNic(
        name: e['name'] as String? ?? '',
        ip: ip,
        prefix: (e['prefix'] as int?) ?? 24,
        physical: physical,
      ));
    }
    return out;
  } catch (_) {
    return null;
  }
}

Future<List<LocalNic>?> _listWindows() async {
  try {
    final result = await Process.run(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        'Get-NetIPAddress -AddressFamily IPv4 | '
            'Select-Object IPAddress,PrefixLength,InterfaceAlias | ConvertTo-Json -Compress',
      ],
    ).timeout(const Duration(seconds: 8));
    if (result.exitCode != 0) return null;
    final text = (result.stdout as String).trim();
    if (text.isEmpty) return null;
    final decoded = jsonDecode(text);
    final items = decoded is List ? decoded : [decoded];
    final out = <LocalNic>[];
    for (final e in items.cast<Map<String, dynamic>>()) {
      final ip = e['IPAddress'] as String?;
      if (ip == null || ip.startsWith('127.') || ip.startsWith('169.254.')) continue;
      final alias = e['InterfaceAlias'] as String? ?? '';
      final physical = !_virtualName.hasMatch(alias) && !_isProxyOrOverlayAddress(ip);
      out.add(LocalNic(
        name: alias,
        ip: ip,
        prefix: (e['PrefixLength'] as int?) ?? 24,
        physical: physical,
      ));
    }
    return out;
  } catch (_) {
    return null;
  }
}

Future<List<LocalNic>> _listGeneric() async {
  final out = <LocalNic>[];
  try {
    final interfaces = await NetworkInterface.list(
      type: InternetAddressType.IPv4,
      includeLoopback: false,
      includeLinkLocal: false,
    );
    for (final iface in interfaces) {
      final virtual = _virtualName.hasMatch(iface.name);
      for (final addr in iface.addresses) {
        final ip = addr.address;
        if (ip.startsWith('169.254.')) continue;
        // 无法从 Dart 读取掩码，默认按 /24 处理。
        out.add(LocalNic(
          name: iface.name,
          ip: ip,
          prefix: 24,
          physical: !virtual && !_isProxyOrOverlayAddress(ip),
        ));
      }
    }
  } catch (_) {}
  return out;
}

/// 解析 a.b.c.d/nn（16 到 30）。无效输入返回 null。范围太大时拒绝，避免一次扫描过多地址。
LocalNic? parseCidr(String raw) {
  final m = RegExp(r'^\s*(\d{1,3}(?:\.\d{1,3}){3})/(\d{1,2})\s*$').firstMatch(raw);
  if (m == null) return null;
  final ip = m.group(1)!;
  final prefix = int.parse(m.group(2)!);
  if (ipToInt(ip) == null || prefix < 16 || prefix > 30) return null;
  return LocalNic(name: '自定义', ip: ip, prefix: prefix, physical: true);
}

/// ZeroTier / Tailscale / WireGuard 等虚拟局域网网卡。它们不是物理网卡，但地址段可以扫描，
/// 适合把两台不在同一 Wi-Fi、却在同一虚拟网络里的设备连起来。
bool isOverlayNic(LocalNic nic) =>
    RegExp(r'(zerotier|tailscale|wireguard|^zt|^wg)', caseSensitive: false).hasMatch(nic.name);

/// 需要探测的主机地址。以本机 IP 为中心，最多取 1024 个（约 4 个 /24）。
List<String> hostsToScan(LocalNic nic, {int maxHosts = 1024}) {
  final self = ipToInt(nic.ip);
  if (self == null) return const [];
  final mask = _mask(nic.prefix);
  final net = self & mask;
  final bcast = net | (~mask & 0xFFFFFFFF);
  // 把范围按 /24 块切开，优先扫描本机所在的块。
  final blockStart = self & 0xFFFFFF00;
  final blocks = <int>[blockStart];
  for (var b = blockStart + 256; blocks.length * 254 < maxHosts; b += 256) {
    if (b + 255 > bcast) break;
    blocks.add(b);
  }
  for (var b = blockStart - 256; b >= net && blocks.length * 254 < maxHosts; b -= 256) {
    blocks.add(b);
  }
  final out = <String>[];
  for (final base in blocks) {
    for (var i = 1; i <= 254; i++) {
      final v = base + i;
      if (v <= net || v >= bcast || v == self) continue;
      out.add(ipFromInt(v));
    }
  }
  return out;
}
