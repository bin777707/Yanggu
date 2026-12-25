import 'dart:async';

import 'package:flutter/foundation.dart';

import 'engine.dart';
import 'lanchat_engine.dart';
import 'model.dart';
import 'native_engine.dart';
import 'net_utils.dart';
import 'probe.dart';
import 'settings.dart';

class _PendingOffer {
  _PendingOffer(this.offer, this.completer);

  final IncomingOffer offer;
  final Completer<bool> completer;
}

/// 应用的中枢：管理引擎生命周期、设备列表、会话消息与文件传输。
class LinkController extends ChangeNotifier implements LinkHost {
  LinkController({required this.store, required LinkSettings settings}) : _settings = settings;

  final LinkSettingsStore store;
  LinkSettings _settings;
  LinkSettings get settings => _settings;

  final NativeEngine _native = NativeEngine();
  final LanChatEngine _lanchat = LanChatEngine();
  List<LinkEngine> get engines => [_native, _lanchat];

  final Map<String, Device> _devices = {};
  final List<ChatMessage> _messages = [];
  final Set<String> _seenMessageIds = {};
  final Map<String, int> _unread = {};
  final List<TransferRecord> _transfers = [];
  final List<_PendingOffer> _offers = [];
  List<String> _localIps = [];

  String selectedConversation = kGroupId;
  String scanStatus = '';
  bool _scanning = false;

  Timer? _tickTimer;
  Timer? _scanTimer;

  List<String> get localIps => List.unmodifiable(_localIps);

  List<TransferRecord> get transfers => List.unmodifiable(_transfers);

  @override
  LinkIdentity get identity => LinkIdentity(
        id: _settings.deviceId,
        alias: _settings.alias,
        deviceType: LinkSettingsStore.deviceTypeLabel,
      );

  @override
  String get saveDir => _settings.saveDir;

  /// 队列中第一个待确认的接收请求。
  IncomingOffer? get currentOffer => _offers.isEmpty ? null : _offers.first.offer;

  // ---------------------------------------------------------------- 生命周期

  Future<void> start() async {
    _localIps = await localIPv4Addresses();
    try {
      await Directory(_settings.saveDir).create(recursive: true);
    } catch (_) {}
    await _applyEngines();
    _tickTimer = Timer.periodic(const Duration(seconds: 10), (_) => notifyListeners());
    _scanTimer = Timer.periodic(const Duration(seconds: 30), (_) => unawaited(rescan()));
    unawaited(rescan());
    notifyListeners();
  }

  Future<void> _applyEngines() async {
    await _native.stop();
    await _lanchat.stop();
    if (_settings.nativeEnabled) await _native.start(this);
    if (_settings.lanchatEnabled) await _lanchat.start(this);
    notifyListeners();
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _scanTimer?.cancel();
    unawaited(_native.stop());
    unawaited(_lanchat.stop());
    super.dispose();
  }

  Future<void> updateSettings({
    String? alias,
    String? saveDir,
    bool? nativeEnabled,
    bool? lanchatEnabled,
    bool? scanEnabled,
  }) async {
    var engineChanged = false;
    if (alias != null && alias.trim().isNotEmpty) _settings.alias = alias.trim();
    if (saveDir != null && saveDir.trim().isNotEmpty) {
      _settings.saveDir = saveDir.trim();
      try {
        await Directory(_settings.saveDir).create(recursive: true);
      } catch (_) {}
    }
    if (nativeEnabled != null && nativeEnabled != _settings.nativeEnabled) {
      _settings.nativeEnabled = nativeEnabled;
      engineChanged = true;
    }
    if (lanchatEnabled != null && lanchatEnabled != _settings.lanchatEnabled) {
      _settings.lanchatEnabled = lanchatEnabled;
      engineChanged = true;
    }
    if (scanEnabled != null) {
      _settings.scanEnabled = scanEnabled;
      if (scanEnabled) unawaited(rescan());
    }
    await store.save(_settings);
    if (engineChanged || alias != null) {
      await _applyEngines();
    } else {
      notifyListeners();
    }
  }

  // ---------------------------------------------------------------- 引擎 C：探测

  Future<void> rescan() async {
    if (!_settings.scanEnabled || _scanning) return;
    final prefixes = <String>{};
    for (final ip in _localIps) {
      final p = subnetPrefix(ip);
      if (p != null) prefixes.add(p);
    }
    if (prefixes.isEmpty) {
      scanStatus = '未检测到局域网地址';
      notifyListeners();
      return;
    }
    _scanning = true;
    notifyListeners();
    try {
      final selfIps = _localIps.toSet();
      for (final prefix in prefixes) {
        scanStatus = '正在探测 $prefix.0/24 …';
        notifyListeners();
        await ProbeTools.scanSubnet(prefix, selfIps: selfIps, onFound: onDeviceSeen);
      }
      final t = DateTime.now();
      scanStatus = '上次探测 ${_two(t.hour)}:${_two(t.minute)}';
    } catch (e) {
      scanStatus = '探测失败：$e';
    } finally {
      _scanning = false;
      notifyListeners();
    }
  }

  /// 手动输入 IP（或 IP:端口）添加设备。返回给用户看的结果文本。
  Future<String> addManual(String input) async {
    final parsed = parseHostPort(input);
    if (parsed == null) return '地址格式不正确，请输入 IP 或 IP:端口';
    final (ip, port) = parsed;
    if (_localIps.contains(ip)) return '这是本机地址';
    final device = await ProbeTools.probeAny(
      ip,
      linkPort: port ?? kLinkPort,
      timeout: const Duration(seconds: 2),
    );
    if (device == null) return '无法连接 $ip（Link 与 LanChat 端口都不可达）';
    onDeviceSeen(device);
    _devices[device.key]?.pinned = true;
    notifyListeners();
    return '已添加 ${device.alias}';
  }

  // ---------------------------------------------------------------- LinkHost

  @override
  void onDeviceSeen(Device device) {
    if (device.id == identity.id) return;
    if (_localIps.contains(device.ip)) return;

    final existing = _devices[device.key];
    if (existing != null) {
      final changed = existing.alias != device.alias || existing.ip != device.ip || existing.port != device.port;
      existing.alias = device.alias;
      existing.ip = device.ip;
      existing.port = device.port;
      existing.lastSeen = DateTime.now();
      if (changed) notifyListeners();
      return;
    }

    if (device.isPlaceholder) {
      final hasReal = _devices.values.any(
        (d) => d.protocol == device.protocol && d.ip == device.ip && !d.isPlaceholder,
      );
      if (hasReal) return;
    } else {
      // 之前只通过 IP 找到的 LanChat 设备，现在拿到了真实身份：合并过去。
      final placeholders = _devices.values
          .where((d) => d.isPlaceholder && d.protocol == device.protocol && d.ip == device.ip)
          .toList();
      for (final p in placeholders) {
        _devices.remove(p.key);
        if (p.pinned) device.pinned = true;
        _migrateConversation(p.key, device.key);
      }
    }
    _devices[device.key] = device;
    notifyListeners();
  }

  void _migrateConversation(String from, String to) {
    for (final m in _messages) {
      if (m.conv == from) m.conv = to;
    }
    final count = _unread.remove(from);
    if (count != null) _unread[to] = (_unread[to] ?? 0) + count;
    if (selectedConversation == from) selectedConversation = to;
  }

  @override
  void onDeviceGone(String protocol, String id) {
    final d = _devices['$protocol:$id'];
    if (d == null || d.pinned) return;
    d.lastSeen = DateTime.fromMillisecondsSinceEpoch(0);
    notifyListeners();
  }

  @override
  void onChatMessage(ChatMessage message, Device from) {
    if (!_seenMessageIds.add(message.id)) return;
    _addMessage(message, notify: false);
    if (message.conv != selectedConversation) {
      _unread[message.conv] = (_unread[message.conv] ?? 0) + 1;
    }
    notifyListeners();
  }

  @override
  Future<bool> askAccept(IncomingOffer offer) async {
    _transfers.insertAll(0, offer.records);
    for (final r in offer.records) {
      _addMessage(
        ChatMessage(
          id: randomId(8),
          conv: offer.from.key,
          senderId: offer.from.id,
          senderName: offer.from.alias,
          targetId: identity.id,
          type: 'file',
          createdAt: DateTime.now(),
          fileName: r.fileName,
          fileSize: r.totalBytes,
          transferId: r.id,
        ),
        notify: false,
      );
      if (offer.from.key != selectedConversation) {
        _unread[offer.from.key] = (_unread[offer.from.key] ?? 0) + 1;
      }
    }
    final completer = Completer<bool>();
    final pending = _PendingOffer(offer, completer);
    _offers.add(pending);
    notifyListeners();

    final accepted = await completer.future.timeout(
      const Duration(seconds: 60),
      onTimeout: () => false,
    );
    _offers.remove(pending);
    for (final r in offer.records) {
      if (!accepted && r.state == TransferState.waiting) {
        r.state = TransferState.rejected;
        r.error = '已拒绝或超时未确认';
      }
    }
    notifyListeners();
    return accepted;
  }

  /// UI 调用：对队列中的请求作出决定。
  void resolveOffer(IncomingOffer offer, bool accept) {
    for (final p in _offers) {
      if (identical(p.offer, offer) && !p.completer.isCompleted) {
        p.completer.complete(accept);
      }
    }
  }

  @override
  void onTransferChanged(TransferRecord record) => notifyListeners();

  // ---------------------------------------------------------------- 发送

  LinkEngine? _engineFor(String protocol) => protocol == kProtoLink ? _native : _lanchat;

  void _addMessage(ChatMessage message, {bool notify = true}) {
    _seenMessageIds.add(message.id);
    _messages.add(message);
    if (_messages.length > 2000) {
      _messages.removeRange(0, _messages.length - 2000);
    }
    if (notify) notifyListeners();
  }

  /// 发送文字。conv 为 kGroupId（群聊，广播给所有在线设备）或设备 key（私聊）。
  Future<void> sendText(String conv, String text) async {
    final body = text.trim();
    if (body.isEmpty) return;
    final now = DateTime.now();

    if (conv == kGroupId) {
      final targets = _devices.values.where((d) => d.isOnline(now)).toList();
      final msg = ChatMessage(
        id: randomId(8),
        conv: kGroupId,
        senderId: identity.id,
        senderName: identity.alias,
        targetId: kGroupId,
        type: 'text',
        createdAt: now,
        text: body,
        outgoing: true,
        delivery: targets.isEmpty ? 'failed' : 'sending',
      );
      _addMessage(msg);
      var ok = 0;
      await Future.wait(targets.map((d) async {
        final engine = _engineFor(d.protocol);
        if (engine == null || !engine.running) return;
        try {
          await engine.sendChat(d, msg);
          ok++;
        } catch (_) {}
      }));
      msg.delivery = ok > 0 ? 'sent' : 'failed';
      notifyListeners();
      return;
    }

    final d = _devices[conv];
    if (d == null) return;
    final msg = ChatMessage(
      id: randomId(8),
      conv: conv,
      senderId: identity.id,
      senderName: identity.alias,
      targetId: d.id,
      type: 'text',
      createdAt: now,
      text: body,
      outgoing: true,
      delivery: 'sending',
    );
    _addMessage(msg);
    try {
      final engine = _engineFor(d.protocol);
      if (engine == null || !engine.running) throw StateError('引擎未运行');
      await engine.sendChat(d, msg);
      msg.delivery = 'sent';
    } catch (_) {
      msg.delivery = 'failed';
    }
    notifyListeners();
  }

  /// 向某个设备发送文件。发送结果通过 transfers 与聊天气泡展示。
  Future<void> sendFiles(Device d, List<OutgoingFile> files) async {
    final engine = _engineFor(d.protocol);
    if (engine == null || !engine.running) {
      throw StateError('${d.protocolLabel} 引擎未运行，请在设置中开启');
    }
    final records = [
      for (final f in files)
        TransferRecord(
          id: randomId(8),
          direction: TransferDirection.send,
          peerKey: d.key,
          peerName: d.alias,
          fileName: f.name,
          totalBytes: f.size,
          localPath: f.path,
        ),
    ];
    for (final r in records) {
      _transfers.insert(0, r);
      _addMessage(
        ChatMessage(
          id: randomId(8),
          conv: d.key,
          senderId: identity.id,
          senderName: identity.alias,
          targetId: d.id,
          type: 'file',
          createdAt: DateTime.now(),
          fileName: r.fileName,
          fileSize: r.totalBytes,
          transferId: r.id,
          outgoing: true,
        ),
        notify: false,
      );
    }
    notifyListeners();
    unawaited(engine.sendFiles(d, records));
  }

  // ---------------------------------------------------------------- 查询

  /// 在线设备优先，其次按名称排序。
  List<Device> get devices {
    final now = DateTime.now();
    final list = _devices.values.toList();
    list.sort((a, b) {
      final oa = a.isOnline(now) ? 0 : 1;
      final ob = b.isOnline(now) ? 0 : 1;
      if (oa != ob) return oa.compareTo(ob);
      return a.alias.compareTo(b.alias);
    });
    return list;
  }

  Device? deviceByKey(String key) => _devices[key];

  List<ChatMessage> messagesFor(String conv) => _messages.where((m) => m.conv == conv).toList();

  ChatMessage? lastMessageFor(String conv) {
    for (var i = _messages.length - 1; i >= 0; i--) {
      if (_messages[i].conv == conv) return _messages[i];
    }
    return null;
  }

  int unreadFor(String conv) => _unread[conv] ?? 0;

  TransferRecord? transferById(String id) {
    for (final r in _transfers) {
      if (r.id == id) return r;
    }
    return null;
  }

  void selectConversation(String conv) {
    selectedConversation = conv;
    _unread.remove(conv);
    notifyListeners();
  }

  static String _two(int v) => v.toString().padLeft(2, '0');
}
