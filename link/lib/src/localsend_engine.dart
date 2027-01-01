import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'engine.dart';
import 'localsend_identity.dart';
import 'model.dart';
import 'net_utils.dart';
import 'platform_bridge.dart';

/// 引擎 D：LocalSend v2 协议兼容（只做文件，不做聊天）。
///
/// 按 LocalSend 官方协议实现（参考 localsend/localsend 仓库 packages/core）：
/// - 发现：UDP 组播 224.0.0.167:53317，消息体 {alias, version, deviceModel, deviceType,
///   fingerprint, port, protocol, download, announce}。收到 announce=true 时，
///   对方期望我们 POST /api/localsend/v2/register 回应（同样的 info 结构）。
/// - 发送：POST prepare-upload（带 info 与 files 元数据）→ 对方返回 sessionId 与每个文件的 token
///   → 逐个 POST upload?sessionId&fileId&token，请求体为原始字节。取消：POST cancel?sessionId。
/// - 接收：对外提供同样的 HTTP 接口，prepare-upload 时交给用户确认。
/// - HTTPS：LocalSend 默认使用自签证书。发送到 https 设备时我们跳过证书校验（不做指纹校验）。
///   我们自己只提供 http，并在公告中声明 protocol=http。
///
/// 限制：不支持 PIN 码保护（401）；不做 sha256 校验；一次只接收一个会话（与官方一致）。
class LocalSendEngine extends LinkEngine {
  @override
  String get protocol => kProtoLocalSend;

  @override
  String get label => 'LocalSend 兼容引擎（组播 + HTTP）';

  final List<String> _status = [];
  bool _running = false;

  @override
  List<String> get status => List.unmodifiable(_status);

  @override
  bool get running => _running;

  LinkHost? _host;
  RawDatagramSocket? _udp;
  List<NetworkInterface> _nics = const [];
  HttpServer? _http;
  Timer? _announceTimer;
  final Map<String, _LsSession> _sessions = {};
  final Map<String, DateTime> _lastRegister = {};
  final Throttle _throttle = Throttle();
  /// 本机的 LocalSend TLS 证书上下文（发送时作为客户端证书出示）与指纹。
  SecurityContext? _tls;
  String? _lsFp;

  void _log(String line) {
    final t = DateTime.now();
    String two(int v) => v.toString().padLeft(2, '0');
    _status.add('${two(t.hour)}:${two(t.minute)}:${two(t.second)} $line');
    if (_status.length > 60) _status.removeAt(0);
  }

  // ---------------------------------------------------------------- 生命周期

  @override
  Future<void> start(LinkHost host) async {
    await stop();
    _host = host;
    _status.clear();
    try {
      final id = await loadLsTlsIdentity();
      _tls = id.toContext();
      _lsFp = id.fingerprint;
    } catch (e) {
      _log('LocalSend 证书生成失败：$e');
    }
    // Android 默认丢弃组播报文，必须持有组播锁才能收到 LocalSend 的公告。
    await PlatformBridge.acquireMulticastLock();
    _nics = await _ipv4Nics();

    try {
      final http = await HttpServer.bind(InternetAddress.anyIPv4, kLocalSendPort, shared: true);
      http.listen((req) => _handleHttp(req));
      _http = http;
      _log('HTTP 接口已监听 $kLocalSendPort');
    } catch (e) {
      _log('HTTP 接口启动失败（端口可能被 LocalSend 占用）：$e');
    }

    try {
      final udp = await RawDatagramSocket.bind(InternetAddress.anyIPv4, kLocalSendPort, reuseAddress: true);
      udp.broadcastEnabled = true;
      // 在每个 IPv4 网卡上都加入组播。只靠系统默认网卡时，VPN 或虚拟网卡会让发现时有时无。
      var joined = 0;
      for (final nic in _nics) {
        try {
          udp.joinMulticast(InternetAddress(kLocalSendMulticast), nic);
          joined++;
        } catch (e) {
          _log('网卡 ${nic.name} 加入组播失败：$e');
        }
      }
      if (joined == 0) {
        try {
          udp.joinMulticast(InternetAddress(kLocalSendMulticast));
          joined++;
        } catch (e) {
          _log('加入组播失败：$e');
        }
      }
      _log('已在 $joined 个网卡上加入组播 $kLocalSendMulticast');
      udp.listen((event) {
        if (event != RawSocketEvent.read) return;
        Datagram? dg;
        while ((dg = udp.receive()) != null) {
          _onDatagram(dg!);
        }
      });
      _udp = udp;
    } catch (e) {
      _log('UDP 发现启动失败：$e');
    }

    _announceTimer = Timer.periodic(const Duration(seconds: 3), (_) => _announce());
    _announce();
    _running = _http != null || _udp != null;
  }

  @override
  Future<void> stop() async {
    _announceTimer?.cancel();
    _announceTimer = null;
    _udp?.close();
    _udp = null;
    final http = _http;
    _http = null;
    await http?.close(force: true);
    _sessions.clear();
    _running = false;
  }

  // ---------------------------------------------------------------- 身份与报文

  LinkIdentity get _me => _host!.identity;

  String get _deviceModel => Platform.isAndroid ? 'Android' : Platform.operatingSystem;

  /// 本机的 LocalSend 设备类型：手机用 mobile，其他用 desktop。
  String get _lsDeviceType => _me.deviceType == 'phone' ? 'mobile' : 'desktop';

  Map<String, dynamic> _info() => {
        'alias': _me.alias,
        'version': '2.1',
        'deviceModel': _deviceModel,
        'deviceType': _lsDeviceType,
        'fingerprint': _lsFp ?? _me.id,
        'port': kLocalSendPort,
        'protocol': 'http',
        'download': false,
      };

  /// LocalSend 设备类型 -> Link 设备类型。
  static String _toLinkType(String? lsType) => (lsType == 'mobile' || lsType == 'tablet') ? 'phone' : 'desktop';

  Future<List<NetworkInterface>> _ipv4Nics() async {
    try {
      return await NetworkInterface.list(includeLoopback: false, type: InternetAddressType.IPv4);
    } catch (_) {
      return const [];
    }
  }

  void _announce() {
    final udp = _udp;
    if (udp == null || _host == null) return;
    final payload = utf8.encode(jsonEncode({..._info(), 'announce': true}));
    _sendMulticast(udp, payload);
  }

  /// 在每个 IPv4 网卡上各发一份。默认路由走 VPN 或虚拟网卡时，组播会从错误的网卡发出，局域网内的对方收不到。
  void _sendMulticast(RawDatagramSocket udp, List<int> payload) {
    final group = InternetAddress(kLocalSendMulticast);
    if (_nics.isEmpty) {
      try {
        udp.send(payload, group, kLocalSendPort);
      } catch (e) {
        _log('发送公告失败：$e');
      }
      return;
    }
    for (final nic in _nics) {
      try {
        udp.multicastInterface = nic;
        udp.send(payload, group, kLocalSendPort);
      } catch (e) {
        _log('网卡 ${nic.name} 发送公告失败：$e');
      }
    }
  }

  void _onDatagram(Datagram dg) {
    final host = _host;
    if (host == null) return;
    try {
      final m = jsonDecode(utf8.decode(dg.data)) as Map<String, dynamic>;
      final fp = m['fingerprint'] as String?;
      if (fp == null || _isSelfFp(fp)) return;
      final port = m['port'] as int? ?? kLocalSendPort;
      final scheme = m['protocol'] == 'https' ? 'https' : 'http';
      final alias = m['alias'] as String? ?? 'LocalSend 设备';
      final ip = dg.address.address;
      host.onDeviceSeen(Device(
        id: fp,
        protocol: kProtoLocalSend,
        alias: alias,
        ip: ip,
        port: port,
        deviceType: _toLinkType(m['deviceType'] as String?),
        scheme: scheme,
      ));
      // 对方发来的是公告（announce=true）：回应一次 register，让对方也认识我们。
      if (m['announce'] == true) {
        final last = _lastRegister[fp];
        if (last == null || DateTime.now().difference(last) > const Duration(seconds: 10)) {
          _lastRegister[fp] = DateTime.now();
          unawaited(_register(ip, port, scheme));
          // 协议的回退方式：同时用 UDP 回一条 announce=false 的报文（对方无法 HTTP 回连时仍能认识我们）。
          final reply = utf8.encode(jsonEncode({..._info(), 'announce': false}));
          try {
            _udp?.send(reply, dg.address, dg.port);
          } catch (_) {}
        }
      }
    } catch (_) {
      // 非 LocalSend 报文忽略。
    }
  }

  /// 是否为本机的 LocalSend 指纹（旧的 Link 身份或证书指纹）。
  bool _isSelfFp(String fp) => fp == _me.id || fp == _lsFp;

  HttpClient _client({Duration timeout = const Duration(seconds: 5)}) {
    // 出示本机证书：LocalSend 的 https 端口会要求客户端证书。
    final c = HttpClient(context: _tls)..connectionTimeout = timeout;
    // LocalSend 的 https 使用自签证书，这里不做证书校验。
    c.badCertificateCallback = (cert, host, port) => true;
    return c;
  }

  Future<void> _register(String ip, int port, String scheme) async {
    final client = _client(timeout: const Duration(seconds: 3));
    try {
      final req = await client.postUrl(Uri.parse('$scheme://$ip:$port$kLocalSendApi/register'));
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode(_info()));
      final resp = await req.close().timeout(const Duration(seconds: 5));
      await resp.drain<void>();
    } catch (e) {
      // 对方未响应 register 不影响发现（以公告为准）。记录下来，便于排查。
      _log('回应 $ip:$port 失败：$e');
    } finally {
      client.close(force: true);
    }
  }

  // ---------------------------------------------------------------- 服务端

  Future<void> _handleHttp(HttpRequest req) async {
    final host = _host;
    try {
      if (host == null) {
        await _json(req, 503, {'message': 'not ready'});
        return;
      }
      final path = req.uri.path;
      if (req.method == 'GET' && (path == '$kLocalSendApi/info' || path == '/api/localsend/v1/info')) {
        await _json(req, 200, _info());
      } else if (req.method == 'POST' && path == '$kLocalSendApi/register') {
        await _onRegister(req, host);
      } else if (req.method == 'POST' && path == '$kLocalSendApi/prepare-upload') {
        await _onPrepareUpload(req, host);
      } else if (req.method == 'POST' && path == '$kLocalSendApi/upload') {
        await _onUpload(req, host);
      } else if (req.method == 'POST' && path == '$kLocalSendApi/cancel') {
        await _onCancel(req, host);
      } else {
        await _json(req, 404, {'message': 'not found'});
      }
    } catch (e) {
      _log('请求处理失败：$e');
      try {
        await _json(req, 500, {'message': '$e'});
      } catch (_) {}
    }
  }

  Future<void> _onRegister(HttpRequest req, LinkHost host) async {
    final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map<String, dynamic>;
    final fp = body['fingerprint'] as String?;
    if (fp == null || _isSelfFp(fp)) {
      await _json(req, 400, {'message': 'bad fingerprint'});
      return;
    }
    host.onDeviceSeen(Device(
      id: fp,
      protocol: kProtoLocalSend,
      alias: body['alias'] as String? ?? 'LocalSend 设备',
      ip: req.connectionInfo?.remoteAddress.address ?? '',
      port: body['port'] as int? ?? kLocalSendPort,
      deviceType: _toLinkType(body['deviceType'] as String?),
      scheme: body['protocol'] == 'https' ? 'https' : 'http',
    ));
    await _json(req, 200, _info());
  }

  Future<void> _onPrepareUpload(HttpRequest req, LinkHost host) async {
    final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map<String, dynamic>;
    final info = (body['info'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
    final fp = info['fingerprint'] as String?;
    final files = (body['files'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
    if (fp == null || _isSelfFp(fp) || files.isEmpty) {
      await _json(req, 400, {'message': 'No files provided'});
      return;
    }
    // 一次只接收一个会话，与官方 LocalSend 行为一致。
    _pruneSessions();
    if (_sessions.values.any((s) => s.active)) {
      await _json(req, 409, {'message': 'Blocked by another session'});
      return;
    }

    final sender = Device(
      id: fp,
      protocol: kProtoLocalSend,
      alias: info['alias'] as String? ?? 'LocalSend 设备',
      ip: req.connectionInfo?.remoteAddress.address ?? '',
      port: info['port'] as int? ?? kLocalSendPort,
      deviceType: _toLinkType(info['deviceType'] as String?),
      scheme: info['protocol'] == 'https' ? 'https' : 'http',
    );
    host.onDeviceSeen(sender);

    final records = <String, TransferRecord>{};
    for (final entry in files.entries) {
      final f = entry.value as Map<String, dynamic>;
      records[entry.key] = TransferRecord(
        id: randomId(8),
        direction: TransferDirection.receive,
        peerKey: sender.key,
        peerName: sender.alias,
        fileName: sanitizeFileName(f['fileName'] as String? ?? 'file'),
        totalBytes: f['size'] as int? ?? 0,
      );
    }
    final sessionId = randomId(16);
    final accepted = await host.askAccept(IncomingOffer(
      from: sender,
      records: records.values.toList(),
      sessionId: sessionId,
    ));
    if (!accepted) {
      await _json(req, 403, {'message': 'File request rejected'});
      return;
    }

    final tokens = <String, String>{};
    final session = _LsSession(sessionId, req.connectionInfo?.remoteAddress.address ?? '');
    for (final entry in records.entries) {
      final token = randomId(16);
      tokens[entry.key] = token;
      session.files[entry.key] = _LsFile(token, entry.value);
    }
    _sessions[sessionId] = session;
    await _json(req, 200, {'sessionId': sessionId, 'files': tokens});
  }

  Future<void> _onUpload(HttpRequest req, LinkHost host) async {
    final q = req.uri.queryParameters;
    final session = _sessions[q['sessionId']];
    if (session == null || session.senderIp != (req.connectionInfo?.remoteAddress.address ?? '')) {
      await _json(req, 403, {'message': 'Invalid token or IP address'});
      return;
    }
    final file = session.files[q['fileId']];
    if (file == null || file.token != q['token'] || file.started) {
      await _json(req, 403, {'message': 'Invalid token or IP address'});
      return;
    }
    file.started = true;
    final record = file.record;
    record.state = TransferState.running;
    host.onTransferChanged(record);

    final path = await uniquePath(host.saveDir, record.fileName);
    record.savedPath = path;
    final sink = File(path).openWrite();
    var received = 0;
    try {
      await sink.addStream(req.map((chunk) {
        received += chunk.length;
        record.doneBytes = received;
        if (_throttle.allow()) host.onTransferChanged(record);
        return chunk;
      }));
      await sink.close();
      if (received != record.totalBytes) {
        throw StateError('文件大小不一致（$received/${record.totalBytes}）');
      }
      record.state = TransferState.done;
      record.doneBytes = received;
      host.onTransferChanged(record);
      _log('已接收 ${record.fileName}');
      await _json(req, 200, {'ok': true});
    } catch (e) {
      try {
        await sink.close();
      } catch (_) {}
      try {
        await File(path).delete();
      } catch (_) {}
      record.state = TransferState.failed;
      record.error = '$e';
      host.onTransferChanged(record);
      try {
        await _json(req, 500, {'message': '$e'});
      } catch (_) {}
    }
  }

  Future<void> _onCancel(HttpRequest req, LinkHost host) async {
    final session = _sessions.remove(req.uri.queryParameters['sessionId']);
    if (session != null) {
      for (final f in session.files.values) {
        final r = f.record;
        if (r.state == TransferState.waiting || r.state == TransferState.running) {
          r.state = TransferState.failed;
          r.error = '对方已取消';
          host.onTransferChanged(r);
        }
      }
    }
    await _json(req, 200, {'ok': true});
  }

  void _pruneSessions() {
    final cutoff = DateTime.now().subtract(const Duration(minutes: 30));
    _sessions.removeWhere((_, s) => s.createdAt.isBefore(cutoff) || !s.active);
  }

  Future<void> _json(HttpRequest req, int status, Object body) async {
    req.response.statusCode = status;
    req.response.headers.contentType = ContentType.json;
    req.response.write(jsonEncode(body));
    await req.response.close();
  }

  // ---------------------------------------------------------------- 客户端

  @override
  Future<void> sendChat(Device to, ChatMessage message) async {
    throw UnsupportedError('LocalSend 协议不支持文字消息');
  }

  static String _mimeOf(String name) {
    final dot = name.lastIndexOf('.');
    final ext = dot < 0 ? '' : name.substring(dot + 1).toLowerCase();
    const map = {
      'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'gif': 'image/gif',
      'webp': 'image/webp', 'heic': 'image/heic', 'mp4': 'video/mp4', 'mov': 'video/quicktime',
      'mkv': 'video/x-matroska', 'mp3': 'audio/mpeg', 'm4a': 'audio/mp4', 'wav': 'audio/wav',
      'pdf': 'application/pdf', 'txt': 'text/plain', 'zip': 'application/zip',
      'apk': 'application/vnd.android.package-archive',
    };
    return map[ext] ?? 'application/octet-stream';
  }

  /// 正在进行中的发送请求（按记录 id 索引），用于取消时立即中断。
  final Map<String, HttpClient> _inflight = {};

  @override
  void cancelTransfer(TransferRecord r) {
    super.cancelTransfer(r);
    _inflight[r.id]?.close(force: true);
  }

  @override
  Future<void> sendFiles(Device to, List<TransferRecord> records) async {
    final host = _host;
    if (host == null) return;
    final client = _client();
    for (final r in records) {
      _inflight[r.id] = client;
    }
    final base = '${to.scheme}://${to.ip}:${to.port}$kLocalSendApi';
    try {
      final req = await client.postUrl(Uri.parse('$base/prepare-upload'));
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode({
        'info': _info(),
        'files': {
          for (final r in records)
            r.id: {
              'id': r.id,
              'fileName': r.fileName,
              'size': r.totalBytes,
              'fileType': _mimeOf(r.fileName),
            },
        },
      }));
      final resp = await req.close().timeout(const Duration(seconds: 90));
      final text = await utf8.decoder.bind(resp).join();
      switch (resp.statusCode) {
        case 200:
          break;
        case 204:
          _finishWaiting(records, TransferState.rejected, '对方没有接受任何文件', host);
          return;
        case 403:
          _finishWaiting(records, TransferState.rejected, '对方拒绝了本次发送', host);
          return;
        case 401:
          _finishWaiting(records, TransferState.failed, '对方设置了 PIN，暂不支持', host);
          return;
        case 409:
          _finishWaiting(records, TransferState.failed, '对方正在接收其他文件，请稍后再试', host);
          return;
        default:
          throw StateError('对方返回 ${resp.statusCode}');
      }
      final body = jsonDecode(text) as Map<String, dynamic>;
      final sessionId = body['sessionId'] as String;
      final tokens = (body['files'] as Map<String, dynamic>?)?.cast<String, dynamic>() ?? {};

      var cancelled = false;
      for (final r in records) {
        final token = tokens[r.id] as String?;
        if (token == null) {
          r.state = TransferState.rejected;
          r.error = '对方未接受此文件';
          host.onTransferChanged(r);
          continue;
        }
        r.state = TransferState.running;
        host.onTransferChanged(r);
        try {
          await _upload(client, base, sessionId, r.id, token, r, host);
          r.state = TransferState.done;
          r.doneBytes = r.totalBytes;
        } catch (e) {
          if (r.cancelRequested) cancelled = true;
          r.state = TransferState.failed;
          r.error = r.cancelRequested ? '已取消' : '$e';
        }
        host.onTransferChanged(r);
      }
      if (cancelled) {
        // 通知对方释放会话。
        final c = _client(timeout: const Duration(seconds: 3));
        try {
          final cr = await c.postUrl(Uri.parse('$base/cancel?sessionId=$sessionId'));
          final cresp = await cr.close();
          await cresp.drain<void>();
        } catch (_) {} finally {
          c.close(force: true);
        }
      }
    } catch (e) {
      final cancelled = records.any((r) => r.cancelRequested);
      _finishWaiting(records, TransferState.failed, cancelled ? '已取消' : '$e', host);
    } finally {
      for (final r in records) {
        _inflight.remove(r.id);
      }
      client.close(force: true);
    }
  }

  Future<void> _upload(
    HttpClient client,
    String base,
    String sessionId,
    String fileId,
    String token,
    TransferRecord r,
    LinkHost host,
  ) async {
    final file = File(r.localPath ?? '');
    final length = await file.length();
    if (length != r.totalBytes) throw StateError('文件在发送前发生了变化');

    var sent = 0;
    final req = await client.postUrl(Uri.parse(
      '$base/upload?sessionId=$sessionId&fileId=$fileId&token=$token',
    ));
    req.headers.contentType = ContentType.binary;
    req.contentLength = length;
    await req.addStream(file.openRead().map((chunk) {
      if (r.cancelRequested) throw StateError('已取消');
      sent += chunk.length;
      r.doneBytes = sent;
      if (_throttle.allow()) host.onTransferChanged(r);
      return chunk;
    }));
    final resp = await req.close().timeout(const Duration(minutes: 30));
    await resp.drain<void>();
    if (resp.statusCode != 200) throw StateError('上传失败（${resp.statusCode}）');
  }

  void _finishWaiting(List<TransferRecord> records, TransferState state, String error, LinkHost host) {
    for (final r in records) {
      if (r.state != TransferState.waiting) continue;
      r.state = state;
      r.error = error;
      host.onTransferChanged(r);
    }
  }
}

class _LsFile {
  _LsFile(this.token, this.record);

  final String token;
  final TransferRecord record;
  bool started = false;
}

class _LsSession {
  _LsSession(this.id, this.senderIp) : createdAt = DateTime.now();

  final String id;
  final String senderIp;
  final DateTime createdAt;
  final Map<String, _LsFile> files = {};

  /// 还有未完成的文件。
  bool get active => files.values.any((f) => f.record.active);
}
