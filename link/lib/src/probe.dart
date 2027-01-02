import 'dart:convert';
import 'dart:io';

import 'model.dart';

/// 引擎 C：不依赖组播 / 广播的兜底发现。
///
/// 适用场景：路由器或交换机过滤了组播与广播（常见于企业 / 酒店 Wi-Fi 或部分“智能”路由器），
/// 但单播 TCP 仍然可达。做法是直接对 /24 网段逐个 IP 做探测（与 LocalSend 的 legacy 模式思路一致）。
class ProbeTools {
  ProbeTools._();

  /// 先试 Link HTTP 接口，再试 LanChat 的消息端口。
  static Future<Device?> probeAny(String ip, {int linkPort = kLinkPort, Duration timeout = const Duration(milliseconds: 700)}) async {
    // 三种协议并行探测，按优先级取第一个命中的结果，避免死主机上耗时叠加。
    final results = await Future.wait([
      probeLink(ip, port: linkPort, timeout: timeout),
      probeLocalSend(ip, timeout: timeout),
      probeLanChat(ip, timeout: timeout),
    ]);
    for (final d in results) {
      if (d != null) return d;
    }
    return null;
  }

  /// 文件互传（LocalSend v2）的 info 接口。官方默认使用 https（自签证书），本机提供 http，
  /// 所以同时尝试两种协议，哪个先成功就用哪个；返回的 body 附带实际使用的 scheme。
  static Future<Map<String, dynamic>?> fetchLocalSendInfo(
    String ip, {
    Duration timeout = const Duration(milliseconds: 900),
  }) async {
    final results = await Future.wait([
      for (final scheme in const ['http', 'https'])
        fetchJson(ip, kLocalSendPort, '$kLocalSendApi/info', timeout: timeout, scheme: scheme)
            .then<Map<String, dynamic>?>((b) {
          if (b == null || b['fingerprint'] is! String) return null;
          return <String, dynamic>{...b, '_scheme': scheme};
        }),
    ]);
    // 同时发起，优先取 http（与之前的行为一致），否则取 https。
    return results[0] ?? results[1];
  }

  /// 文件互传：返回可用的设备信息（含实际协议）。
  static Future<Device?> probeLocalSend(String ip, {Duration timeout = const Duration(milliseconds: 700)}) async {
    final body = await fetchLocalSendInfo(ip, timeout: timeout);
    if (body == null) return null;
    final fp = body['fingerprint'] as String;
    final t = body['deviceType'] as String?;
    return Device(
      id: fp,
      protocol: kProtoLocalSend,
      alias: body['alias'] as String? ?? ip,
      ip: ip,
      port: kLocalSendPort,
      deviceType: (t == 'mobile' || t == 'tablet') ? 'phone' : 'desktop',
      scheme: body['_scheme'] as String? ?? 'http',
    );
  }

  static Future<Device?> probeLink(String ip, {int port = kLinkPort, Duration timeout = const Duration(milliseconds: 700)}) async {
    final client = HttpClient()..connectionTimeout = timeout;
    try {
      final req = await client.getUrl(Uri.parse('http://$ip:$port$kLinkApi/info')).timeout(timeout);
      final resp = await req.close().timeout(timeout);
      if (resp.statusCode != 200) {
        await resp.drain<void>();
        return null;
      }
      final body = jsonDecode(await utf8.decoder.bind(resp).join()) as Map<String, dynamic>;
      final id = body['id'] as String?;
      if (id == null || body['protocol'] != kProtoLink) return null;
      return Device(
        id: id,
        protocol: kProtoLink,
        alias: body['alias'] as String? ?? ip,
        ip: ip,
        port: port,
        deviceType: body['deviceType'] as String? ?? 'desktop',
      );
    } catch (_) {
      return null;
    } finally {
      client.close(force: true);
    }
  }

  /// 取一个 HTTP 接口的 JSON 响应；失败返回 null。用于自我识别等场景。
  static Future<Map<String, dynamic>?> fetchJson(
    String ip,
    int port,
    String path, {
    Duration timeout = const Duration(milliseconds: 700),
    String scheme = 'http',
  }) async {
    final client = HttpClient()..connectionTimeout = timeout;
    client.badCertificateCallback = (cert, host, port) => true;
    try {
      final req = await client.getUrl(Uri.parse('$scheme://$ip:$port$path')).timeout(timeout);
      final resp = await req.close().timeout(timeout);
      if (resp.statusCode != 200) {
        await resp.drain<void>();
        return null;
      }
      final body = jsonDecode(await utf8.decoder.bind(resp).join());
      return body is Map<String, dynamic> ? body : null;
    } catch (_) {
      return null;
    } finally {
      client.close(force: true);
    }
  }

  /// LanChat 没有 HTTP 接口，只能确认 45679 端口开放；身份在对方发来消息后再补全。
  static Future<Device?> probeLanChat(String ip, {Duration timeout = const Duration(milliseconds: 700)}) async {
    try {
      final socket = await Socket.connect(ip, kLanChatMessagePort, timeout: timeout);
      socket.destroy();
      return Device(
        id: 'ip:$ip',
        protocol: kProtoLanChat,
        alias: '$ip（待识别）',
        ip: ip,
        port: kLanChatMessagePort,
        deviceType: 'phone',
      );
    } catch (_) {
      return null;
    }
  }


  /// 扫描给定的地址列表（跳过本机地址），分批并发探测。
  static Future<void> scanHosts(
    List<String> hosts, {
    required Set<String> selfIps,
    required void Function(Device device) onFound,
    void Function(int done, int total)? onProgress,
  }) async {
    const batch = 64;
    final targets = hosts.where((ip) => !selfIps.contains(ip)).toList();
    var done = 0;
    for (var start = 0; start < targets.length; start += batch) {
      final slice = targets.skip(start).take(batch).toList();
      await Future.wait(slice.map((ip) async {
        final device = await probeAny(ip);
        done++;
        if (device != null) onFound(device);
      }));
      onProgress?.call(done, targets.length);
    }
  }

  /// 扫描一个 /24 网段（跳过 .0 / .255 与本机地址），分批并发探测。
  static Future<void> scanSubnet(
    String prefix, {
    required Set<String> selfIps,
    required void Function(Device device) onFound,
    void Function(int done, int total)? onProgress,
  }) async {
    const batch = 64;
    final hosts = [for (var i = 1; i <= 254; i++) '$prefix.$i'].where((ip) => !selfIps.contains(ip)).toList();
    var done = 0;
    for (var start = 0; start < hosts.length; start += batch) {
      final slice = hosts.skip(start).take(batch).toList();
      await Future.wait(slice.map((ip) async {
        final device = await probeAny(ip);
        done++;
        if (device != null) onFound(device);
      }));
      onProgress?.call(done, hosts.length);
    }
  }
}
