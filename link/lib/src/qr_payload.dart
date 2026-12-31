import 'model.dart';

/// 配对二维码的内容：link://pair?c=配对码&a=本机物理地址（逗号分隔）&p=端口。
class LinkPairPayload {
  const LinkPairPayload({required this.code, required this.addrs, required this.port});

  final String code;
  final List<String> addrs;
  final int port;
}

String linkPairPayload({required String code, required List<String> addrs, required int port}) {
  return Uri(
    scheme: 'link',
    host: 'pair',
    queryParameters: {'c': code, 'a': addrs.join(','), 'p': '$port'},
  ).toString();
}

/// 解析配对二维码；不是涟 Link 的配对码时返回 null。
LinkPairPayload? parseLinkPairPayload(String raw) {
  final u = Uri.tryParse(raw.trim());
  if (u == null || u.scheme != 'link' || u.host != 'pair') return null;
  final code = u.queryParameters['c'] ?? '';
  if (!RegExp(r'^\d{6}$').hasMatch(code)) return null;
  final addrs = (u.queryParameters['a'] ?? '').split(',').where((s) => s.isNotEmpty).toList();
  final port = int.tryParse(u.queryParameters['p'] ?? '') ?? kLinkPort;
  return LinkPairPayload(code: code, addrs: addrs, port: port);
}

/// Wi-Fi 二维码（WIFI:T:WPA;S:...;P:...;;），系统相机也能识别。
String wifiPayload({required String ssid, required String password}) {
  return 'WIFI:T:WPA;S:${_escape(ssid)};P:${_escape(password)};;';
}

String _escape(String v) => v.replaceAllMapped(RegExp(r'[\\;,:"]'), (m) => '\\${m[0]}');

/// 解析 Wi-Fi 二维码，返回 SSID 与密码；格式不对返回 null。
({String ssid, String password})? parseWifiPayload(String raw) {
  final text = raw.trim();
  if (!text.startsWith('WIFI:')) return null;
  final body = text.substring(5);
  final fields = <String, String>{};
  var i = 0;
  while (i < body.length) {
    final key = StringBuffer();
    while (i < body.length && body[i] != ':' && body[i] != ';') {
      key.write(body[i]);
      i++;
    }
    if (i >= body.length) break;
    if (body[i] == ';') {
      i++;
      continue;
    }
    i++; // 跳过 ':'
    final value = StringBuffer();
    while (i < body.length && body[i] != ';') {
      if (body[i] == '\\' && i + 1 < body.length) i++;
      value.write(body[i]);
      i++;
    }
    fields[key.toString()] = value.toString();
    i++; // 跳过 ';'
  }
  final ssid = fields['S'];
  final password = fields['P'] ?? '';
  if (ssid == null || ssid.isEmpty) return null;
  return (ssid: ssid, password: password);
}
