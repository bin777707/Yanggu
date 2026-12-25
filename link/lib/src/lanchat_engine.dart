import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'engine.dart';
import 'model.dart';
import 'net_utils.dart';

/// 引擎 B：LanChat 线路兼容引擎。
///
/// 线路格式按 LanChat 源码实现：
/// - 发现：UDP 255.255.255.255:45678 广播 {kind:'announce', id, name, deviceType, port}，离线为 {kind:'bye', id}。
/// - 文字：TCP 45679，一次连接发送一个 JSON 对象后关闭。群聊 targetId = 'group:lan'。
/// - 文件：先在 45679 发 file_request，对方回 file_accept / file_reject；
///   接受后发送方连接 45681，先写一行 JSON 头（以 \n 结尾），随后直接写原始字节。
///
/// 注意：与 LanChat 共用端口，同一台机器不能同时运行两者。
class LanChatEngine extends LinkEngine {
  @override
  String get protocol => kProtoLanChat;

  @override
  String get label => 'LanChat 兼容引擎（广播 + TCP）';

  final List<String> _status = [];
  bool _running = false;

  @override
  List<String> get status => List.unmodifiable(_status);

  @override
  bool get running => _running;

  LinkHost? _host;
  RawDatagramSocket? _udp;
  ServerSocket? _msgServer;
  ServerSocket? _fileServer;
  Timer? _announceTimer;

  /// 发送方：等待对方 file_accept / file_reject 的 transferId -> completer。
  final Map<String, Completer<bool>> _pendingAccept = {};

  /// 接收方：已同意、等待文件流到达的 transferId -> record。
  final Map<String, TransferRecord> _awaitingFile = {};

  final Throttle _throttle = Throttle();

  void _log(String line) {
    final t = DateTime.now();
    String two(int v) => v.toString().padLeft(2, '0');
    _status.add('${two(t.hour)}:${two(t.minute)}:${two(t.second)} $line');
    if (_status.length > 60) _status.removeAt(0);
  }

  @override
  Future<void> start(LinkHost host) async {
    await stop();
    _host = host;
    _status.clear();

    try {
      final udp = await RawDatagramSocket.bind(
        InternetAddress.anyIPv4,
        kLanChatDiscoveryPort,
        reuseAddress: true,
      );
      udp.broadcastEnabled = true;
      udp.listen((event) {
        if (event != RawSocketEvent.read) return;
        Datagram? dg;
        while ((dg = udp.receive()) != null) {
          _onDatagram(dg!);
        }
      });
      _udp = udp;
      _log('UDP 广播监听 $kLanChatDiscoveryPort');
    } catch (e) {
      _log('UDP 广播启动失败：$e');
    }

    try {
      final server = await ServerSocket.bind(InternetAddress.anyIPv4, kLanChatMessagePort, shared: true);
      server.listen((socket) => _handleMessageSocket(socket));
      _msgServer = server;
      _log('消息端口监听 $kLanChatMessagePort');
    } catch (e) {
      _log('消息端口启动失败：$e');
    }

    try {
      final server = await ServerSocket.bind(InternetAddress.anyIPv4, kLanChatFilePort, shared: true);
      server.listen((socket) => _handleFileSocket(socket));
      _fileServer = server;
      _log('文件端口监听 $kLanChatFilePort');
    } catch (e) {
      _log('文件端口启动失败：$e');
    }

    _running = _udp != null || _msgServer != null;
    _announceTimer = Timer.periodic(const Duration(seconds: 3), (_) => _announce());
    _announce();
  }

  @override
  Future<void> stop() async {
    _announceTimer?.cancel();
    _announceTimer = null;
    final udp = _udp;
    _udp = null;
    if (udp != null) {
      final host = _host;
      if (host != null) {
        final bye = utf8.encode(jsonEncode({'kind': 'bye', 'id': host.identity.id}));
        for (var i = 0; i < 2; i++) {
          try {
            udp.send(bye, InternetAddress('255.255.255.255'), kLanChatDiscoveryPort);
          } catch (_) {}
        }
      }
      udp.close();
    }
    _msgServer?.close();
    _msgServer = null;
    _fileServer?.close();
    _fileServer = null;
    _awaitingFile.clear();
    _running = false;
  }

  // ---------------------------------------------------------------- 发现

  /// 广播目标：全局广播 + 每个本机 /24 网段的定向广播（很多路由器只转发定向广播）。
  Future<List<String>> _broadcastTargets() async {
    final targets = <String>{'255.255.255.255'};
    for (final ip in await localIPv4Addresses()) {
      final prefix = subnetPrefix(ip);
      if (prefix != null) targets.add('$prefix.255');
    }
    return targets.toList();
  }

  void _announce() {
    final udp = _udp;
    final host = _host;
    if (udp == null || host == null) return;
    final payload = utf8.encode(jsonEncode({
      'kind': 'announce',
      'id': host.identity.id,
      'name': host.identity.alias,
      'deviceType': host.identity.deviceType,
      'port': kLanChatMessagePort,
    }));
    unawaited(_broadcastTargets().then((targets) {
      for (final t in targets) {
        try {
          udp.send(payload, InternetAddress(t), kLanChatDiscoveryPort);
        } catch (_) {}
      }
    }));
  }

  void _onDatagram(Datagram dg) {
    final host = _host;
    if (host == null) return;
    try {
      final data = jsonDecode(utf8.decode(dg.data)) as Map<String, dynamic>;
      final id = data['id'] as String?;
      if (id == null || id == host.identity.id) return;
      if (data['kind'] == 'bye') {
        host.onDeviceGone(kProtoLanChat, id);
        return;
      }
      if (data['kind'] != 'announce') return;
      host.onDeviceSeen(Device(
        id: id,
        protocol: kProtoLanChat,
        alias: data['name'] as String? ?? 'LanChat 设备',
        ip: dg.address.address,
        port: data['port'] as int? ?? kLanChatMessagePort,
        deviceType: data['deviceType'] as String? ?? 'phone',
      ));
    } catch (_) {}
  }

  // ---------------------------------------------------------------- 消息

  Future<void> _handleMessageSocket(Socket socket) async {
    try {
      final buffer = BytesBuilder(copy: false);
      await for (final chunk in socket) {
        buffer.add(chunk);
        if (buffer.length > 4 * 1024 * 1024) break;
      }
      final json = jsonDecode(utf8.decode(buffer.takeBytes())) as Map<String, dynamic>;
      _dispatch(json, socket.remoteAddress.address);
    } catch (_) {
      // 非法报文忽略。
    } finally {
      socket.destroy();
    }
  }

  void _dispatch(Map<String, dynamic> m, String remoteIp) {
    final host = _host;
    if (host == null || m['kind'] != 'message') return;
    final senderId = m['senderId'] as String?;
    if (senderId == null || senderId == host.identity.id) return;
    final target = m['targetId'] as String?;
    if (target != kGroupId && target != host.identity.id) return;

    final sender = Device(
      id: senderId,
      protocol: kProtoLanChat,
      alias: m['senderName'] as String? ?? 'LanChat 设备',
      ip: remoteIp,
      port: kLanChatMessagePort,
      deviceType: 'phone',
    );
    host.onDeviceSeen(sender);

    final type = m['type'] as String? ?? '';
    final transferId = m['transferId'] as String?;
    switch (type) {
      case 'text':
        final conv = target == kGroupId ? kGroupId : sender.key;
        host.onChatMessage(ChatMessage.fromWire(m, conv: conv), sender);
        break;
      case 'file_request':
        if (transferId != null) {
          unawaited(_onFileRequest(m, sender, transferId));
        }
        break;
      case 'file_accept':
        if (transferId != null) _pendingAccept.remove(transferId)?.complete(true);
        break;
      case 'file_reject':
        if (transferId != null) _pendingAccept.remove(transferId)?.complete(false);
        break;
      default:
        break;
    }
  }

  Future<void> _onFileRequest(Map<String, dynamic> m, Device sender, String transferId) async {
    final host = _host;
    if (host == null) return;
    final record = TransferRecord(
      id: transferId,
      direction: TransferDirection.receive,
      peerKey: sender.key,
      peerName: sender.alias,
      fileName: sanitizeFileName(m['fileName'] as String? ?? 'file'),
      totalBytes: m['fileSize'] as int? ?? 0,
    );
    final accepted = await host.askAccept(IncomingOffer(
      from: sender,
      records: [record],
      sessionId: transferId,
    ));
    final me = host.identity;
    if (accepted) {
      _awaitingFile[transferId] = record;
      // 2 分钟内没有文件流则放弃。
      Timer(const Duration(minutes: 2), () {
        if (_awaitingFile.remove(transferId) != null) {
          record.state = TransferState.failed;
          record.error = '等待文件超时';
          host.onTransferChanged(record);
        }
      });
    }
    try {
      await _sendControl(
        sender.ip,
        accepted ? 'file_accept' : 'file_reject',
        targetId: sender.id,
        transferId: transferId,
        me: me,
      );
    } catch (e) {
      _log('回复文件请求失败：$e');
    }
  }

  Map<String, dynamic> _control(
    String type, {
    required String targetId,
    required LinkIdentity me,
    String? transferId,
    String? fileName,
    int? fileSize,
  }) {
    return {
      'kind': 'message',
      'id': randomId(8),
      'senderId': me.id,
      'senderName': me.alias,
      'targetId': targetId,
      'type': type,
      'createdAt': DateTime.now().toIso8601String(),
      'transferId': transferId,
      'fileName': fileName,
      'fileSize': fileSize,
    };
  }

  Future<void> _sendControl(
    String ip,
    String type, {
    required String targetId,
    required LinkIdentity me,
    String? transferId,
  }) async {
    final payload = _control(type, targetId: targetId, me: me, transferId: transferId);
    await _writeOnce(ip, kLanChatMessagePort, utf8.encode(jsonEncode(payload)));
  }

  Future<void> _writeOnce(String ip, int port, List<int> bytes) async {
    final socket = await Socket.connect(ip, port, timeout: const Duration(seconds: 3));
    try {
      socket.add(bytes);
      await socket.flush();
      await socket.close();
    } catch (e) {
      socket.destroy();
      rethrow;
    }
  }

  @override
  Future<void> sendChat(Device to, ChatMessage message) async {
    final bytes = utf8.encode(jsonEncode(message.toWire()));
    await _writeOnce(to.ip, to.port, bytes);
  }

  // ---------------------------------------------------------------- 文件

  @override
  @override
  void cancelTransfer(TransferRecord r) {
    super.cancelTransfer(r);
    // 等待对方确认时：直接结束等待，不必等满 2 分钟。
    _pendingAccept.remove(r.id)?.complete(false);
  }

  @override
  Future<void> sendFiles(Device to, List<TransferRecord> records) async {
    final host = _host;
    if (host == null) return;
    final me = host.identity;
    for (final r in records) {
      if (r.cancelRequested) {
        r.state = TransferState.failed;
        r.error = '已取消';
        host.onTransferChanged(r);
        continue;
      }
      final completer = Completer<bool>();
      _pendingAccept[r.id] = completer;
      if (r.cancelRequested) completer.complete(false); // 注册前已取消
      try {
        await _writeOnce(
          to.ip,
          kLanChatMessagePort,
          utf8.encode(jsonEncode(_control(
            'file_request',
            targetId: to.id,
            me: me,
            transferId: r.id,
            fileName: r.fileName,
            fileSize: r.totalBytes,
          ))),
        );
        final accepted = await completer.future.timeout(
          const Duration(minutes: 2),
          onTimeout: () {
            _pendingAccept.remove(r.id);
            return false;
          },
        );
        if (!accepted) {
          if (r.cancelRequested) {
            r.state = TransferState.failed;
            r.error = '已取消';
          } else {
            r.state = TransferState.rejected;
            r.error = '对方拒绝或未在时限内确认';
          }
          host.onTransferChanged(r);
          continue;
        }
        r.state = TransferState.running;
        host.onTransferChanged(r);
        await _streamFile(to, r, me, host);
        r.state = TransferState.done;
        r.doneBytes = r.totalBytes;
      } catch (e) {
        _pendingAccept.remove(r.id);
        r.state = TransferState.failed;
        r.error = r.cancelRequested ? '已取消' : '$e';
      }
      host.onTransferChanged(r);
    }
  }

  Future<void> _streamFile(Device to, TransferRecord r, LinkIdentity me, LinkHost host) async {
    final file = File(r.localPath ?? '');
    final length = await file.length();
    if (length != r.totalBytes) {
      throw StateError('文件在发送前发生了变化');
    }
    final socket = await Socket.connect(to.ip, kLanChatFilePort, timeout: const Duration(seconds: 5));
    try {
      final header = _control(
        'file_stream',
        targetId: to.id,
        me: me,
        transferId: r.id,
        fileName: r.fileName,
        fileSize: r.totalBytes,
      );
      socket.add(utf8.encode('${jsonEncode(header)}\n'));
      var sent = 0;
      await socket.addStream(file.openRead().map((chunk) {
        if (r.cancelRequested) throw StateError('已取消');
        sent += chunk.length;
        r.doneBytes = sent;
        if (_throttle.allow()) host.onTransferChanged(r);
        return chunk;
      }));
      await socket.flush();
      await socket.close();
    } catch (e) {
      socket.destroy();
      rethrow;
    }
  }

  /// 文件流端口：读取一行 JSON 头，之后的字节直接写入文件。
  Future<void> _handleFileSocket(Socket socket) async {
    final host = _host;
    final headerBuf = BytesBuilder(copy: false);
    var headerDone = false;
    TransferRecord? record;
    IOSink? sink;
    var received = 0;
    try {
      if (host == null) return;
      await for (final chunk in socket) {
        var data = chunk;
        if (!headerDone) {
          final idx = data.indexOf(10);
          if (idx < 0) {
            headerBuf.add(data);
            if (headerBuf.length > 64 * 1024) throw StateError('文件头过长');
            continue;
          }
          headerBuf.add(data.sublist(0, idx));
          final header = jsonDecode(utf8.decode(headerBuf.takeBytes())) as Map<String, dynamic>;
          final tid = header['transferId'] as String?;
          final me = host.identity;
          if (header['type'] != 'file_stream' || header['targetId'] != me.id || tid == null) {
            throw const FormatException('无效的文件流头');
          }
          final candidate = _awaitingFile.remove(tid);
          if (candidate == null) throw StateError('未请求的文件流');
          record = candidate;
          headerDone = true;
          data = data.sublist(idx + 1);
          final path = await uniquePath(host.saveDir, candidate.fileName);
          candidate.savedPath = path;
          candidate.state = TransferState.running;
          sink = File(path).openWrite();
          host.onTransferChanged(candidate);
        }
        if (data.isNotEmpty) {
          final r = record!;
          final s = sink!;
          s.add(data);
          received += data.length;
          r.doneBytes = received;
          if (_throttle.allow()) host.onTransferChanged(r);
          if (received >= r.totalBytes) break;
        }
      }
      final r = record;
      final s = sink;
      if (r == null || s == null) return;
      await s.flush();
      await s.close();
      if (received != r.totalBytes) {
        throw StateError('文件不完整（$received/${r.totalBytes}）');
      }
      r.state = TransferState.done;
      r.doneBytes = received;
      host.onTransferChanged(r);
      _log('已接收 ${r.fileName}');
    } catch (e) {
      final r = record;
      final s = sink;
      if (s != null) {
        try {
          await s.close();
        } catch (_) {}
      }
      if (r != null) {
        final p = r.savedPath;
        if (p != null) {
          try {
            await File(p).delete();
          } catch (_) {}
        }
        r.state = TransferState.failed;
        r.error = '$e';
        host?.onTransferChanged(r);
      }
      _log('文件接收失败：$e');
    } finally {
      socket.destroy();
    }
  }
}
