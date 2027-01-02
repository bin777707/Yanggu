import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'engine.dart';
import 'model.dart';
import 'net_utils.dart';
import 'netinfo.dart';
import 'pairing.dart';
import 'platform_bridge.dart';

/// 引擎 A：Link 原生协议（参考 LocalSend 的思路）。
///
/// - 发现：UDP 组播 224.0.0.167:53320 + 子网广播，周期性 announce。
/// - 消息：POST /api/link/v1/message，请求体为 LanChat 同款 JSON。
/// - 文件：POST /offer 先征求接收方同意（返回会话 ID），再对每个文件 POST /upload 流式上传。
class NativeEngine extends LinkEngine {
  @override
  String get protocol => kProtoLink;

  @override
  String get label => 'Link 原生引擎（组播 + HTTP）';

  final List<String> _status = [];
  bool _running = false;

  @override
  List<String> get status => List.unmodifiable(_status);

  @override
  bool get running => _running;

  LinkHost? _host;
  List<LocalNic> _nics = const [];
  RawDatagramSocket? _udp;
  HttpServer? _http;
  Timer? _announceTimer;
  final Map<String, _OfferSession> _sessions = {};
  final Throttle _throttle = Throttle();
  final Map<String, DateTime> _lastUnicastReply = {};

  void _log(String line) {
    final t = DateTime.now();
    String two(int v) => v.toString().padLeft(2, '0');
    _status.add('${two(t.hour)}:${two(t.minute)}:${two(t.second)} $line');
    if (_status.length > 60) _status.removeAt(0);
  }

  Map<String, dynamic> _selfJson(LinkIdentity me) => {
        'id': me.id,
        'alias': me.alias,
        'deviceType': me.deviceType,
        'protocol': kProtoLink,
        'version': '1.0',
      };

  @override
  Future<void> start(LinkHost host) async {
    await stop();
    _host = host;
    _status.clear();
    await PlatformBridge.acquireMulticastLock();
    _nics = await listLocalNics();

    try {
      final http = await HttpServer.bind(
        InternetAddress.anyIPv4,
        kLinkPort,
        shared: true,
      );
      http.listen((req) => _handleHttp(req));
      _http = http;
      _log('HTTP 接口已监听 $kLinkPort');
    } catch (e) {
      _log('HTTP 接口启动失败：$e');
    }

    try {
      final udp = await RawDatagramSocket.bind(
        InternetAddress.anyIPv4,
        kLinkPort,
        reuseAddress: true,
      );
      udp.broadcastEnabled = true;
      try {
        udp.joinMulticast(InternetAddress(kLinkMulticast));
        _log('已加入组播 $kLinkMulticast');
      } catch (e) {
        _log('加入组播失败（将依赖广播）：$e');
      }
      udp.listen((event) {
        if (event == RawSocketEvent.read) _drainUdp(udp);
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
    final udp = _udp;
    _udp = null;
    if (udp != null) {
      _sendBye(udp);
      udp.close();
    }
    final http = _http;
    _http = null;
    await http?.close(force: true);
    _sessions.clear();
    _running = false;
  }

  /// 发现报文的目标：组播、受限广播，以及每张物理网卡的定向广播。
  /// 定向广播走的是该网卡自己的路由，VPN / 代理的默认路由接管不了它。
  List<InternetAddress> _discoveryTargets() {
    final out = <String>{kLinkMulticast, '255.255.255.255'};
    for (final nic in _nics) {
      if (nic.physical) out.add(nic.broadcast);
    }
    return [for (final a in out) InternetAddress(a)];
  }

  /// 报文里带上本机所有物理网卡地址，对方据此选出正确的局域网 IP。
  Map<String, dynamic> _announceBody(LinkIdentity me, String kind) => {
        'kind': kind,
        'id': me.id,
        'alias': me.alias,
        'deviceType': me.deviceType,
        'port': kLinkPort,
        'protocol': kProtoLink,
        'version': '1.0',
        'addrs': [for (final n in _nics) if (n.physical) n.ip],
      };

  void _sendBye(RawDatagramSocket udp) {
    final host = _host;
    if (host == null) return;
    final payload = utf8.encode(jsonEncode({'kind': 'bye', 'id': host.identity.id}));
    for (final t in _discoveryTargets()) {
      try {
        udp.send(payload, t, kLinkPort);
      } catch (_) {}
    }
  }

  void _announce() {
    final udp = _udp;
    final host = _host;
    if (udp == null || host == null) return;
    final payload = utf8.encode(jsonEncode(_announceBody(host.identity, 'announce')));
    for (final t in _discoveryTargets()) {
      try {
        udp.send(payload, t, kLinkPort);
      } catch (e) {
        _log('发送发现报文失败：$e');
      }
    }
  }

  /// 主动向指定地址发送一次公告，让对方立即认识本机（手动添加 IP 时使用，单向网络也能双向建立）。
  void announceTo(String ip, {int port = kLinkPort}) => _unicastAnnounce(InternetAddress(ip), port);

  void _unicastAnnounce(InternetAddress to, int port) {
    final udp = _udp;
    final host = _host;
    if (udp == null || host == null) return;
    final payload = utf8.encode(jsonEncode(_announceBody(host.identity, 'announce')));
    try {
      udp.send(payload, to, port);
    } catch (_) {}
  }

  /// 选出对方可用于单播的地址：优先与本机某个物理网卡同网段的地址。
  /// 对方若走了 VPN / TUN，报文源地址可能是虚拟网卡的 IP，这时用它自己上报的物理地址。
  String _pickPeerIp(String source, Object? addrs) {
    bool onPhysical(String ip) => _nics.any((n) => n.physical && sameSubnet(ip, n.ip, n.prefix));
    if (onPhysical(source)) return source;
    if (addrs is List) {
      for (final a in addrs.whereType<String>()) {
        if (onPhysical(a)) return a;
      }
    }
    return source;
  }

  void _drainUdp(RawDatagramSocket udp) {
    Datagram? dg;
    while ((dg = udp.receive()) != null) {
      _onDatagram(dg!);
    }
  }

  void _onDatagram(Datagram dg) {
    final host = _host;
    if (host == null) return;
    try {
      final data = jsonDecode(utf8.decode(dg.data)) as Map<String, dynamic>;
      final id = data['id'] as String?;
      if (id == null || id == host.identity.id) return;
      if (data['kind'] == 'bye') {
        host.onDeviceGone(kProtoLink, id);
        return;
      }
      if (data['kind'] != 'announce') return;
      final port = data['port'] as int? ?? kLinkPort;
      host.onDeviceSeen(Device(
        id: id,
        protocol: kProtoLink,
        alias: data['alias'] as String? ?? 'Link 设备',
        ip: _pickPeerIp(dg.address.address, data['addrs']),
        port: port,
        deviceType: data['deviceType'] as String? ?? 'desktop',
      ));
      // 组播单向不通时，对方收不到我们的公告。这里直接单播回一份，双方更快互认。
      final last = _lastUnicastReply[id];
      if (last == null || DateTime.now().difference(last) > const Duration(seconds: 10)) {
        _lastUnicastReply[id] = DateTime.now();
        _unicastAnnounce(dg.address, port);
      }
    } catch (_) {
      // 非 Link 报文直接忽略。
    }
  }

  // ---------------------------------------------------------------- 服务端

  Future<void> _handleHttp(HttpRequest req) async {
    final host = _host;
    try {
      if (host == null) {
        await _json(req, 503, {'error': 'not ready'});
        return;
      }
      final path = req.uri.path;
      if (req.method == 'GET' && path == '$kLinkApi/info') {
        await _json(req, 200, _selfJson(host.identity));
      } else if (req.method == 'POST' && path == '$kLinkApi/message') {
        await _onMessage(req, host);
      } else if (req.method == 'POST' && path == '$kLinkApi/offer') {
        await _onOffer(req, host);
      } else if (req.method == 'POST' && path == '$kLinkApi/upload') {
        await _onUpload(req, host);
      } else if (req.method == 'POST' && path == '$kLinkApi/pair') {
        await _onPair(req, host);
      } else if (req.method == 'POST' && path == '$kLinkApi/sync') {
        await _onSync(req, host);
      } else if (req.method == 'POST' && path == '$kLinkApi/sync/push') {
        await _onSyncPush(req, host);
      } else if (req.method == 'POST' && path == '$kLinkApi/cancel') {
        await _onCancel(req, host);
      } else {
        await _json(req, 404, {'error': 'not found'});
      }
    } catch (e) {
      _log('请求处理失败：$e');
      try {
        await _json(req, 500, {'error': '$e'});
      } catch (_) {}
    }
  }

  /// 配对：对方提交 HMAC(code, nonce+id)。校验通过后返回自己的 ack，并消耗这个配对码。
  Future<void> _onPair(HttpRequest req, LinkHost host) async {
    final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map<String, dynamic>;
    final guard = host.pairingGuard;
    if (guard.locked) {
      await _json(req, 429, {'error': 'too many attempts'});
      return;
    }
    final code = host.pairingCode;
    final nonce = body['nonce'] as String?;
    final peerId = body['id'] as String?;
    final mac = body['mac'] as String?;
    if (code == null || nonce == null || peerId == null || mac == null ||
        peerId == host.identity.id) {
      await _json(req, 403, {'error': 'pairing unavailable'});
      return;
    }
    if (!constantTimeEquals(mac, pairMac(code, 'pair:$nonce:$peerId'))) {
      guard.recordFailure();
      await _json(req, 403, {'error': 'bad code'});
      return;
    }
    guard.recordSuccess();
    final remote = req.connectionInfo?.remoteAddress.address ?? '';
    final device = Device(
      id: peerId,
      protocol: kProtoLink,
      alias: body['alias'] as String? ?? 'Link 设备',
      ip: _pickPeerIp(remote, body['addrs']),
      port: kLinkPort,
      deviceType: body['deviceType'] as String? ?? 'desktop',
    );
    final ack = pairMac(code, 'ack:$nonce:${host.identity.id}');
    host.onPaired(device);
    _log('已通过配对码与 ${device.alias} 配对');
    await _json(req, 200, {
      'id': host.identity.id,
      'alias': host.identity.alias,
      'deviceType': host.identity.deviceType,
      'protocol': kProtoLink,
      'ack': ack,
    });
  }

  /// 核对：对方给出它已有的 id；我返回它缺的消息，以及它有而我缺的 id。
  Future<void> _onSync(HttpRequest req, LinkHost host) async {
    final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map<String, dynamic>;
    final peerId = body['from'] as String?;
    if (peerId == null || peerId == host.identity.id) {
      await _json(req, 400, {'error': 'bad peer'});
      return;
    }
    final have = ((body['ids'] as List<dynamic>?) ?? const <dynamic>[]).cast<String>().toSet();
    final mine = host.syncSnapshot().where((m) => isChatWithPeer(m, peerId)).toList();
    final mineIds = {for (final m in mine) m.id};
    await _json(req, 200, {
      'messages': [for (final m in mine) if (!have.contains(m.id)) m.toWire()],
      'want': [for (final id in have) if (!mineIds.contains(id)) id],
    });
  }

  /// 推送：接收对方自己发出的私聊消息，以及群聊消息；其余忽略。
  Future<void> _onSyncPush(HttpRequest req, LinkHost host) async {
    final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map<String, dynamic>;
    final peerId = body['from'] as String?;
    if (peerId == null || peerId == host.identity.id) {
      await _json(req, 400, {'error': 'bad peer'});
      return;
    }
    final sender = Device(
      id: peerId,
      protocol: kProtoLink,
      alias: body['alias'] as String? ?? 'Link 设备',
      ip: req.connectionInfo?.remoteAddress.address ?? '',
      port: kLinkPort,
      deviceType: 'desktop',
    );
    final msgs = <ChatMessage>[];
    for (final raw in ((body['messages'] as List<dynamic>?) ?? const <dynamic>[])) {
      final w = raw as Map<String, dynamic>;
      if (w['senderId'] != peerId && w['targetId'] != kGroupId) continue;
      msgs.add(ChatMessage.fromWire(w, conv: ''));
    }
    host.onDeviceSeen(sender);
    host.onSyncedMessages(msgs, sender);
    await _json(req, 200, {'ok': true, 'count': msgs.length});
  }

  Future<void> _onMessage(HttpRequest req, LinkHost host) async {
    final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map<String, dynamic>;
    final senderId = body['senderId'] as String?;
    if (senderId == null || senderId == host.identity.id) {
      await _json(req, 400, {'error': 'bad sender'});
      return;
    }
    final target = body['targetId'] as String?;
    if (target != kGroupId && target != host.identity.id) {
      await _json(req, 403, {'error': 'not for me'});
      return;
    }
    final sender = Device(
      id: senderId,
      protocol: kProtoLink,
      alias: body['senderName'] as String? ?? 'Link 设备',
      ip: req.connectionInfo?.remoteAddress.address ?? '',
      port: kLinkPort,
      deviceType: 'desktop',
    );
    host.onDeviceSeen(sender);
    final conv = target == kGroupId ? kGroupId : sender.key;
    host.onChatMessage(ChatMessage.fromWire(body, conv: conv), sender);
    await _json(req, 200, {'ok': true});
  }

  Future<void> _onOffer(HttpRequest req, LinkHost host) async {
    final body = jsonDecode(await utf8.decoder.bind(req).join()) as Map<String, dynamic>;
    final from = (body['from'] as Map<String, dynamic>?) ?? const <String, dynamic>{};
    final senderId = from['id'] as String?;
    if (senderId == null || senderId == host.identity.id) {
      await _json(req, 400, {'error': 'bad sender'});
      return;
    }
    final items = ((body['files'] as List<dynamic>?) ?? const <dynamic>[])
        .cast<Map<String, dynamic>>();
    if (items.isEmpty) {
      await _json(req, 400, {'error': 'no files'});
      return;
    }
    final device = Device(
      id: senderId,
      protocol: kProtoLink,
      alias: from['alias'] as String? ?? 'Link 设备',
      ip: req.connectionInfo?.remoteAddress.address ?? '',
      port: kLinkPort,
      deviceType: from['deviceType'] as String? ?? 'desktop',
    );

    final files = <String, _IncomingFile>{};
    final records = <TransferRecord>[];
    for (final item in items) {
      final fileId = item['id'] as String?;
      if (fileId == null) continue;
      final record = TransferRecord(
        id: randomId(8),
        direction: TransferDirection.receive,
        peerKey: device.key,
        peerName: device.alias,
        fileName: sanitizeFileName(item['name'] as String? ?? 'file'),
        totalBytes: item['size'] as int? ?? 0,
      );
      records.add(record);
      files[fileId] = _IncomingFile(record);
    }

    host.onDeviceSeen(device);
    final sessionId = randomId(12);
    final accepted = await host.askAccept(
      IncomingOffer(from: device, records: records, sessionId: sessionId),
    );
    if (!accepted) {
      await _json(req, 403, {'error': 'rejected'});
      return;
    }
    _pruneSessions();
    _sessions[sessionId] = _OfferSession(files);
    await _json(req, 200, {'session': sessionId});
  }

  Future<void> _onUpload(HttpRequest req, LinkHost host) async {
    final query = req.uri.queryParameters;
    final session = _sessions[query['session']];
    final incoming = session?.files[query['file']];
    if (session == null || incoming == null || incoming.started) {
      await _json(req, 404, {'error': 'no such file'});
      return;
    }
    incoming.started = true;
    final record = incoming.record;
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
        await _json(req, 500, {'error': '$e'});
      } catch (_) {}
    }
  }

  Future<void> _onCancel(HttpRequest req, LinkHost host) async {
    final session = _sessions.remove(req.uri.queryParameters['session']);
    if (session != null) {
      for (final f in session.files.values) {
        final r = f.record;
        if (r.active) {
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
    _sessions.removeWhere((_, s) => s.createdAt.isBefore(cutoff));
  }

  Future<void> _json(HttpRequest req, int status, Object body) async {
    req.response.statusCode = status;
    req.response.headers.contentType = ContentType.json;
    req.response.write(jsonEncode(body));
    await req.response.close();
  }

  // ---------------------------------------------------------------- 客户端

  HttpClient _client() => HttpClient()..connectionTimeout = const Duration(seconds: 5);

  @override
  Future<ChatSyncReply> syncChat(Device to, List<String> haveIds) async {
    final host = _host;
    if (host == null) throw StateError('引擎未启动');
    final body = await _postJson(to, '$kLinkApi/sync', {
      'from': host.identity.id,
      'alias': host.identity.alias,
      'ids': haveIds,
    });
    return ChatSyncReply(
      messages: ((body['messages'] as List<dynamic>?) ?? const <dynamic>[]).cast<Map<String, dynamic>>(),
      want: ((body['want'] as List<dynamic>?) ?? const <dynamic>[]).cast<String>(),
    );
  }

  @override
  Future<void> pushChat(Device to, List<ChatMessage> messages) async {
    final host = _host;
    if (host == null) throw StateError('引擎未启动');
    await _postJson(to, '$kLinkApi/sync/push', {
      'from': host.identity.id,
      'alias': host.identity.alias,
      'messages': [for (final m in messages) m.toWire()],
    });
  }

  Future<Map<String, dynamic>> _postJson(Device to, String path, Map<String, dynamic> payload) async {
    final client = _client();
    try {
      final req = await client.postUrl(Uri.parse('http://${to.ip}:${to.port}$path'));
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode(payload));
      final resp = await req.close().timeout(const Duration(seconds: 20));
      final text = await utf8.decoder.bind(resp).join();
      if (resp.statusCode != 200) throw StateError('对方返回 ${resp.statusCode}');
      return jsonDecode(text) as Map<String, dynamic>;
    } finally {
      client.close(force: true);
    }
  }

  /// 发送聊天消息。连接层错误（超时、断开、连接失败）自动重试；对方返回的错误状态不重试。
  /// 消息带有唯一 id，接收方会去重，因此重试不会产生重复消息。
  @override
  Future<void> sendChat(Device to, ChatMessage message) async {
    final payload = jsonEncode(message.toWire());
    Exception? last;
    for (var attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await Future<void>.delayed(Duration(milliseconds: 400 * attempt));
      final client = _client();
      try {
        final req = await client.postUrl(
          Uri.parse('http://${to.ip}:${to.port}$kLinkApi/message'),
        );
        req.headers.contentType = ContentType.json;
        req.write(payload);
        final resp = await req.close().timeout(const Duration(seconds: 8));
        await resp.drain<void>();
        if (resp.statusCode != 200) {
          throw StateError('对方返回 ${resp.statusCode}');
        }
        return;
      } on Exception catch (e) {
        last = e;
      } finally {
        client.close(force: true);
      }
    }
    throw last ?? StateError('发送失败');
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
    final base = 'http://${to.ip}:${to.port}$kLinkApi';
    try {
      final req = await client.postUrl(Uri.parse('$base/offer'));
      req.headers.contentType = ContentType.json;
      req.write(jsonEncode({
        'from': _selfJson(host.identity),
        'files': [
          for (final r in records) {'id': r.id, 'name': r.fileName, 'size': r.totalBytes},
        ],
      }));
      // 接收方最多等待 60 秒做决定，这里多给一点余量。
      final resp = await req.close().timeout(const Duration(seconds: 90));
      final text = await utf8.decoder.bind(resp).join();
      if (resp.statusCode == 403) {
        _finishWaiting(records, TransferState.rejected, '对方拒绝或未在时限内确认', host);
        return;
      }
      if (resp.statusCode != 200) {
        throw StateError('对方返回 ${resp.statusCode}');
      }
      final sessionId = (jsonDecode(text) as Map<String, dynamic>)['session'] as String;
      for (final r in records) {
        r.state = TransferState.running;
        host.onTransferChanged(r);
        try {
          await _upload(client, base, sessionId, r, host);
          r.state = TransferState.done;
          r.doneBytes = r.totalBytes;
        } catch (e) {
          r.state = TransferState.failed;
          r.error = r.cancelRequested ? '已取消' : '$e';
        }
        host.onTransferChanged(r);
      }
      if (records.any((r) => r.cancelRequested)) {
        // 通知接收方释放会话（尽力而为）。
        try {
          final cr = await client.postUrl(Uri.parse('$base/cancel?session=$sessionId'));
          final cresp = await cr.close().timeout(const Duration(seconds: 5));
          await cresp.drain<void>();
        } catch (_) {}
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
    TransferRecord r,
    LinkHost host,
  ) async {
    final file = File(r.localPath ?? '');
    final length = await file.length();
    if (length != r.totalBytes) {
      throw StateError('文件在发送前发生了变化');
    }
    var sent = 0;
    final req = await client.postUrl(
      Uri.parse('$base/upload?session=$sessionId&file=${r.id}'),
    );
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
    if (resp.statusCode != 200) {
      throw StateError('上传失败（${resp.statusCode}）');
    }
  }

  void _finishWaiting(
    List<TransferRecord> records,
    TransferState state,
    String error,
    LinkHost host,
  ) {
    for (final r in records) {
      if (r.state != TransferState.waiting) continue;
      r.state = state;
      r.error = error;
      host.onTransferChanged(r);
    }
  }
}

class _IncomingFile {
  _IncomingFile(this.record);

  final TransferRecord record;
  bool started = false;
}

class _OfferSession {
  _OfferSession(this.files) : createdAt = DateTime.now();

  final Map<String, _IncomingFile> files;
  final DateTime createdAt;
}
