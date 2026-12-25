import 'dart:io';

/// 本机的 IPv4 地址（排除回环与链路本地）。
Future<List<String>> localIPv4Addresses() async {
  final out = <String>[];
  try {
    final interfaces = await NetworkInterface.list(
      type: InternetAddressType.IPv4,
      includeLoopback: false,
      includeLinkLocal: false,
    );
    for (final iface in interfaces) {
      for (final addr in iface.addresses) {
        if (!out.contains(addr.address)) out.add(addr.address);
      }
    }
  } catch (_) {}
  return out;
}

/// 取前三段作为 /24 网段前缀，例如 192.168.1.23 -> 192.168.1。
String? subnetPrefix(String ip) {
  final parts = ip.split('.');
  if (parts.length != 4) return null;
  return parts.take(3).join('.');
}

/// 解析 "ip" 或 "ip:port"。
(String, int?)? parseHostPort(String raw) {
  final s = raw.trim();
  if (s.isEmpty) return null;
  final parts = s.split(':');
  if (parts.length > 2) return null;
  final ip = parts[0];
  if (!RegExp(r'^\d{1,3}(\.\d{1,3}){3}$').hasMatch(ip)) return null;
  final octets = ip.split('.').map(int.parse);
  if (octets.any((o) => o > 255)) return null;
  int? port;
  if (parts.length == 2) {
    port = int.tryParse(parts[1]);
    if (port == null || port <= 0 || port > 65535) return null;
  }
  return (ip, port);
}

/// 清理文件名，避免路径穿越与非法字符。
String sanitizeFileName(String raw) {
  final parts = raw.replaceAll('\\', '/').split('/').where((p) => p.isNotEmpty);
  var name = parts.isEmpty ? '' : parts.last;
  name = name.replaceAll(RegExp(r'[<>:"|?*\x00-\x1f]'), '_').trim();
  if (name.isEmpty || name == '.' || name == '..') name = 'file';
  if (name.length > 180) name = name.substring(0, 180);
  return name;
}

/// 在目录下找一个不冲突的文件路径：a.txt -> a (1).txt
Future<String> uniquePath(String dir, String name) async {
  await Directory(dir).create(recursive: true);
  final sep = Platform.pathSeparator;
  final dot = name.lastIndexOf('.');
  final stem = dot > 0 ? name.substring(0, dot) : name;
  final ext = dot > 0 ? name.substring(dot) : '';
  var candidate = '$dir$sep$name';
  var i = 1;
  while (await File(candidate).exists()) {
    candidate = '$dir$sep$stem ($i)$ext';
    i++;
  }
  return candidate;
}
