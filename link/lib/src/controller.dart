import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'engine.dart';
import 'history.dart';
import 'lanchat_engine.dart';
import 'localsend_engine.dart';
import 'model.dart';
import 'netinfo.dart';
import 'pairing.dart';
import 'native_engine.dart';
import 'net_utils.dart';
import 'platform_appearance.dart';
import 'probe.dart';
import 'settings.dart';

class _PendingOffer {
  _PendingOffer(this.offer, this.completer);

  final IncomingOffer offer;
  final Completer<bool> completer;
}

/// 应用的中枢：管理引擎生命周期、设备列表、会话消息、文件传输与本地历史。
class LinkController extends ChangeNotifier implements LinkHost {
  LinkController({
    required this.store,
    required LinkSettings settings,
    required this.historyDir,
  }) : _settings = settings;

  final LinkSettingsStore store;

  /// 历史记录目录（应用私有目录，不会被系统相册扫描）。
  final Directory historyDir;

  final LinkSettings _settings;
  LinkSettings get settings => _settings;

  final NativeEngine _native = NativeEngine();
  final LanChatEngine _lanchat = LanChatEngine();
  final LocalSendEngine _localSend = LocalSendEngine();
  List<LinkEngine> get engines => [_native, _lanchat, _localSend];

  final Map<String, Device> _devices = {};
  final List<ChatMessage> _messages = [];
  final Set<String> _seenMessageIds = {};
  final Map<String, int> _unread = {};
  final List<TransferRecord> _transfers = [];
  final List<_PendingOffer> _offers = [];
  List<String> _localIps = [];

  /// 本地历史存储；keepHistory 关闭时为 null。
  HistoryStore? _history;
  bool get historyEnabled => _history != null;

  static const int _maxMemoryMessages = 2000;
  static const int _maxMemoryTransfers = 300;

  String selectedConversation = kGroupId;
  String scanStatus = '';
  bool _scanning = false;

  List<LocalNic> _nics = const [];
  Timer? _heartbeatTimer;
  bool _heartbeating = false;

  // 配对码：本机显示的 6 位数字，单次有效，过期自动换新。
  String? _pairCode;
  DateTime _pairExpiresAt = DateTime.fromMillisecondsSinceEpoch(0);
  final PairingGuard _pairGuard = PairingGuard();
  bool pairing = false;
  String pairStatus = '';
  double pairProgress = 0;

  Timer? _tickTimer;

  /// 经接口核实为本机的地址（例如 VPN 隧道地址）。探测与列表都会忽略它们。
  final Set<String> _selfAddrs = {};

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
    _nics = await listLocalNics();
    _refreshPairingCode();
    try {
      await Directory(_settings.saveDir).create(recursive: true);
    } catch (_) {}
    if (_settings.keepHistory) await _openHistory();
    await _applyEngines();
    _tickTimer = Timer.periodic(const Duration(seconds: 10), (_) => notifyListeners());
    // 只在启动与手动刷新时探测，不做定时全网段扫描。
    unawaited(rescan());
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 8), (_) => unawaited(_heartbeat()));
    notifyListeners();
  }

  // ---------------------------------------------------------------- 心跳与配对

  /// 组播报文偶尔会丢。对超过一段时间没有报文的 Link 设备，直接用 HTTP 探测一次，
  /// 避免因为一两个丢包就把在线设备标成离线。
  Future<void> _heartbeat() async {
    if (_heartbeating) return;
    _heartbeating = true;
    try {
      final now = DateTime.now();
      for (final d in _devices.values.toList()) {
        if (d.protocol != kProtoLink || d.isPlaceholder) continue;
        if (now.difference(d.lastSeen) < const Duration(seconds: 8)) continue;
        final fresh = await ProbeTools.probeLink(d.ip, port: d.port);
        if (fresh != null && fresh.id == d.id) onDeviceSeen(fresh);
      }
    } finally {
      _heartbeating = false;
    }
  }

  void _refreshPairingCode() {
    _pairCode = newPairingCode();
    _pairExpiresAt = DateTime.now().add(kPairingCodeTtl);
  }

  /// 本机当前显示的配对码（过期后自动换新）。
  String get currentPairingCode {
    if (_pairCode == null || DateTime.now().isAfter(_pairExpiresAt)) {
      _refreshPairingCode();
    }
    return _pairCode!;
  }

  int get pairingSecondsLeft {
    final left = _pairExpiresAt.difference(DateTime.now()).inSeconds;
    return left < 0 ? 0 : left;
  }

  /// 手动换一个新的配对码。
  void regeneratePairingCode() {
    _refreshPairingCode();
    notifyListeners();
  }

  /// 输入对方屏幕上的 6 位配对码，在同一网络内查找对方并完成配对。返回给用户看的结果。
  Future<String> pairByCode(String input) async {
    final code = input.replaceAll(RegExp(r'\s'), '');
    if (!isValidPairingCode(code)) return '请输入 6 位数字配对码';
    if (pairing) return '正在配对，请稍候';
    final physical = _scanNics();
    if (physical.isEmpty) return '未检测到可用的局域网网卡';

    pairing = true;
    pairProgress = 0;
    pairStatus = '正在查找对方…';
    notifyListeners();
    try {
      final selfIps = {..._localIps, ..._selfAddrs};
      final hosts = <String>[];
      final seen = <String>{};
      // 已知设备的地址优先，其次按网段展开。
      for (final d in _devices.values) {
        if (!d.isPlaceholder && seen.add(d.ip) && !selfIps.contains(d.ip)) hosts.add(d.ip);
      }
      for (final n in physical) {
        for (final ip in hostsToScan(n)) {
          if (seen.add(ip) && !selfIps.contains(ip)) hosts.add(ip);
        }
      }
      final myAddrs = [for (final n in _nics) if (n.physical) n.ip];
      final found = await ProbeTools.pairScan(
        hosts,
        code: code,
        myId: identity.id,
        myAlias: identity.alias,
        myType: identity.deviceType,
        myAddrs: myAddrs,
        onProgress: (done, total) {
          pairProgress = total == 0 ? 0 : done / total;
          notifyListeners();
        },
      );
      if (found == null) {
        return '没有找到使用该配对码的设备。请确认两台设备在同一网络，且对方正在显示配对码。';
      }
      found.pinned = true;
      onDeviceSeen(found);
      _devices[found.key]?.pinned = true;
      notifyListeners();
      return '已与 ${found.alias} 配对';
    } catch (e) {
      return '配对失败：$e';
    } finally {
      pairing = false;
      pairStatus = '';
      notifyListeners();
    }
  }

  @override
  String? get pairingCode => currentPairingCode;

  @override
  PairingGuard get pairingGuard => _pairGuard;

  @override
  void onPaired(Device device) {
    onDeviceSeen(device);
    _devices[device.key]?.pinned = true;
    // 配对码单次有效：成功后立即换一个新的。
    _refreshPairingCode();
    notifyListeners();
  }


  /// 打开历史存储并把已保存的记录合并进内存（按 id 去重）。
  Future<void> _openHistory() async {
    final history = HistoryStore(
      historyDir,
      retentionDays: _settings.retentionDays,
      maxMessagesPerConv: _settings.maxMessagesPerConv,
    );
    _history = history;
    try {
      final loaded = await history.load();
      for (final m in loaded.messages) {
        if (_seenMessageIds.add(m.id)) _messages.add(m);
      }
      _messages.sort((a, b) => a.createdAt.compareTo(b.createdAt));
      if (_messages.length > _maxMemoryMessages) {
        _messages.removeRange(0, _messages.length - _maxMemoryMessages);
      }
      final known = _transfers.map((r) => r.id).toSet();
      for (final r in loaded.transfers) {
        if (!known.contains(r.id)) _transfers.add(r);
      }
      _transfers.sort((a, b) => b.startedAt.compareTo(a.startedAt));
      if (_transfers.length > _maxMemoryTransfers) {
        _transfers.removeRange(_maxMemoryTransfers, _transfers.length);
      }
    } catch (e) {
      // 历史文件损坏或无法读取时不影响主流程，只记录状态。
      scanStatus = '历史记录读取失败：$e';
    }
  }

  Future<void> _applyEngines() async {
    await _native.stop();
    await _lanchat.stop();
    await _localSend.stop();
    if (_settings.nativeEnabled) await _native.start(this);
    if (_settings.lanchatEnabled) await _lanchat.start(this);
    if (_settings.localSendEnabled) await _localSend.start(this);
    notifyListeners();
  }

  @override
  void dispose() {
    _tickTimer?.cancel();
    _heartbeatTimer?.cancel();
    unawaited(_native.stop());
    unawaited(_lanchat.stop());
    unawaited(_localSend.stop());
    unawaited(_history?.close());
    super.dispose();
  }

  /// 外观设置：配色、明暗、纯黑、屏幕方向、侧栏位置、桌面图标同步。
  /// 保存后立即同步屏幕方向与桌面图标（仅 Android）。
  Future<void> updateAppearance({
    String? theme,
    String? themeMode,
    bool? pureBlack,
    String? orientation,
    bool? sideBarOnRight,
    bool? iconSync,
  }) async {
    if (theme != null) _settings.theme = theme;
    if (themeMode != null) _settings.themeMode = themeMode;
    if (pureBlack != null) _settings.pureBlack = pureBlack;
    if (orientation != null) _settings.orientation = orientation;
    if (sideBarOnRight != null) _settings.sideBarOnRight = sideBarOnRight;
    if (iconSync != null) _settings.iconSync = iconSync;
    await store.save(_settings);
    notifyListeners();
    await applyPlatformAppearance(_settings);
  }

  Future<void> updateSettings({
    String? alias,
    String? saveDir,
    bool? nativeEnabled,
    bool? lanchatEnabled,
    bool? localSendEnabled,
    bool? scanEnabled,
    bool? keepHistory,
    int? retentionDays,
    int? maxMessagesPerConv,
    List<String>? protocolOrder,
    bool? vpnCompat,
    List<String>? extraSubnets,
    List<String>? savedPeers,
  }) async {
    var engineChanged = false;
    var rescanNeeded = false;
    if (protocolOrder != null) {
      _settings.protocolOrder = List<String>.from(protocolOrder);
    }
    if (vpnCompat != null && vpnCompat != _settings.vpnCompat) {
      _settings.vpnCompat = vpnCompat;
      rescanNeeded = true;
    }
    if (extraSubnets != null) {
      _settings.extraSubnets = List<String>.from(extraSubnets);
      rescanNeeded = true;
    }
    if (savedPeers != null) {
      _settings.savedPeers = List<String>.from(savedPeers);
      rescanNeeded = true;
    }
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
    if (localSendEnabled != null && localSendEnabled != _settings.localSendEnabled) {
      _settings.localSendEnabled = localSendEnabled;
      engineChanged = true;
    }
    if (scanEnabled != null) {
      _settings.scanEnabled = scanEnabled;
      if (scanEnabled) unawaited(rescan());
    }

    // 历史相关设置。
    if (keepHistory != null && keepHistory != _settings.keepHistory) {
      _settings.keepHistory = keepHistory;
      if (keepHistory) {
        await _openHistory();
      } else {
        // 关闭后不再写入新记录；已有文件保留，可用 clearHistory 删除。
        await _history?.close();
        _history = null;
      }
    }
    if (retentionDays != null && retentionDays != _settings.retentionDays) {
      _settings.retentionDays = retentionDays;
      await _history?.configure(retentionDays: retentionDays);
    }
    if (maxMessagesPerConv != null && maxMessagesPerConv != _settings.maxMessagesPerConv) {
      _settings.maxMessagesPerConv = maxMessagesPerConv;
      await _history?.configure(maxMessagesPerConv: maxMessagesPerConv);
    }

    await store.save(_settings);
    if (rescanNeeded) unawaited(rescan());
    if (engineChanged || alias != null) {
      await _applyEngines();
    } else {
      notifyListeners();
    }
  }

  // ---------------------------------------------------------------- 历史管理

  /// 历史文件占用字节数。
  Future<int> historyBytes() async => (await _history?.sizeBytes()) ?? 0;

  /// 已保存的消息条数。
  int get historyMessageCount => _history?.messageCount ?? 0;

  /// 清空历史：删除本地历史文件，并清掉内存中已结束的记录（进行中的传输保留）。
  Future<void> clearHistory() async {
    _messages.clear();
    _seenMessageIds.clear();
    _unread.clear();
    _transfers.removeWhere((r) => !r.active);
    await _history?.clearAll();
    notifyListeners();
  }

  // ---------------------------------------------------------------- 引擎 C：探测

  /// 参与扫描的网卡：物理网卡；开启 VPN 兼容后也包括虚拟局域网网卡。
  List<LocalNic> _scanNics() => [
        for (final n in _nics)
          if (n.physical || (_settings.vpnCompat && isOverlayNic(n))) n,
      ];

  /// 用户指定的额外网段。
  List<LocalNic> _extraNics() => [
        for (final c in _settings.extraSubnets)
          if (parseCidr(c) != null) parseCidr(c)!,
      ];

  Future<void> rescan() async {
    if (_scanning) return;
    _nics = await listLocalNics();
    final targets = [..._scanNics(), ..._extraNics()];
    final hasSaved = _settings.savedPeers.isNotEmpty;
    if (!_settings.scanEnabled && !hasSaved) {
      scanStatus = '子网扫描已关闭';
      notifyListeners();
      return;
    }
    _scanning = true;
    notifyListeners();
    try {
      final selfIps = {..._localIps, ..._selfAddrs};
      // 常用地址：不受“子网扫描”开关影响，直接探测。
      for (final entry in _settings.savedPeers) {
        final parsed = parseHostPort(entry);
        if (parsed == null) continue;
        final (ip, port) = parsed;
        final d = await ProbeTools.probeAny(ip, linkPort: port ?? kLinkPort);
        if (d != null) _onScanFound(d);
      }
      if (_settings.scanEnabled) {
        if (targets.isEmpty) {
          scanStatus = '未检测到局域网地址';
        }
        for (final nic in targets) {
          final hosts = hostsToScan(nic);
          scanStatus = '正在探测 ${nic.network}/${nic.prefix} …';
          notifyListeners();
          await ProbeTools.scanHosts(hosts, selfIps: selfIps, onFound: _onScanFound);
        }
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
    if (_localIps.contains(ip) || _selfAddrs.contains(ip)) return '这是本机地址';
    if (await _isSelfAddress(ip)) return '这是本机地址';
    final device = await ProbeTools.probeAny(
      ip,
      linkPort: port ?? kLinkPort,
      timeout: const Duration(seconds: 2),
    );
    if (device == null) return '无法连接 $ip（Link、LanChat、LocalSend 端口都不可达）';
    onDeviceSeen(device);
    _devices[device.key]?.pinned = true;
    notifyListeners();
    return '已添加 ${device.alias}';
  }

  /// 判断某个地址是不是本机：问它的 Link / LocalSend 接口返回的 ID 是否是我们自己。
  /// 这能识别 VPN 隧道地址等不在本机接口列表里的地址。
  Future<bool> _isSelfAddress(String ip) async {
    if (_selfAddrs.contains(ip)) return true;
    final link = await ProbeTools.fetchJson(ip, kLinkPort, '$kLinkApi/info');
    final ls = link == null ? await ProbeTools.fetchJson(ip, kLocalSendPort, '$kLocalSendApi/info') : null;
    final id = identity.id;
    final self = link?['id'] == id || ls?['fingerprint'] == id;
    if (self) _selfAddrs.add(ip);
    return self;
  }

  /// 扫描发现的设备：占位设备（只知道 IP）先做自我识别，避免把自己当成别人。
  void _onScanFound(Device device) {
    if (!device.isPlaceholder) {
      onDeviceSeen(device);
      return;
    }
    unawaited(() async {
      if (await _isSelfAddress(device.ip)) return;
      onDeviceSeen(device);
    }());
  }

  /// 同一 IP 的多个协议条目合并为一个“对等设备”；这里记录每个 IP 偏好的协议。
  Map<String, String> get _preferred => _settings.preferredProtocols;

  /// 偏好协议变化后立即写入设置文件，重启后保留。
  void _savePreferred() => unawaited(store.save(_settings));

  /// 会话 key：同一台机器（IP）只有一个会话。
  String peerKeyOf(Device d) => 'peer:${d.ip}';

  String _ipOfPeer(String conv) => conv.substring('peer:'.length);

  /// 把旧的 protocol:id 会话 key 统一转换为 peer:ip。
  String _normConv(String key) {
    if (key == kGroupId || key.startsWith('peer:')) return key;
    final d = _devices[key];
    return d == null ? key : peerKeyOf(d);
  }

  /// 同一 IP 下可用的协议条目，排序：在线优先，其次偏好协议，其次按设置里的协议优先级。
  List<Device> candidatesFor(String ip) {
    final now = DateTime.now();
    final pref = _preferred[ip];
    int rank(String p) {
      final i = _settings.protocolOrder.indexOf(p);
      return i < 0 ? 99 : i;
    }
    final list = _devices.values
        .where((d) => d.ip == ip && (!d.isPlaceholder || d.pinned))
        .toList()
      ..sort((a, b) {
        final oa = a.isOnline(now) ? 0 : 1;
        final ob = b.isOnline(now) ? 0 : 1;
        if (oa != ob) return oa.compareTo(ob);
        final pa = a.protocol == pref ? 0 : 1;
        final pb = b.protocol == pref ? 0 : 1;
        if (pa != pb) return pa.compareTo(pb);
        return rank(a.protocol).compareTo(rank(b.protocol));
      });
    return list;
  }

  /// 当前选中的协议（用于徽标显示与默认发送）。
  Device? primaryFor(String ip) {
    final list = candidatesFor(ip);
    return list.isEmpty ? null : list.first;
  }

  /// 用户手动选择某台设备使用的协议。
  void setPreferredProtocol(String ip, String protocol) {
    _preferred[ip] = protocol;
    _savePreferred();
    notifyListeners();
  }

  /// 同一台机器的所有可选协议（用于协议选择器）。
  List<Device> protocolOptionsFor(Device d) => candidatesFor(d.ip);

  // ---------------------------------------------------------------- LinkHost

  @override
  void onDeviceSeen(Device device) {
    if (device.id == identity.id) return;
    if (_localIps.contains(device.ip) || _selfAddrs.contains(device.ip)) return;

    final existing = _devices[device.key];
    if (existing != null) {
      final changed = existing.alias != device.alias ||
          existing.ip != device.ip ||
          existing.port != device.port ||
          existing.scheme != device.scheme;
      existing.alias = device.alias;
      existing.ip = device.ip;
      existing.port = device.port;
      existing.scheme = device.scheme;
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
        _migrateConversation(p.key, peerKeyOf(device));
      }
    }
    _devices[device.key] = device;
    if (_migrated.add(device.key)) {
      _migrateConversation(device.key, peerKeyOf(device));
    }
    notifyListeners();
  }

  final Set<String> _migrated = {};

  void _migrateConversation(String from, String to) {
    for (final m in _messages) {
      if (m.conv == from) {
        m.conv = to;
        _history?.updateMessage(m);
      }
    }
    for (final r in _transfers) {
      if (r.peerKey == from) {
        r.peerKey = to;
        _history?.saveTransfer(r);
      }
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
    if (message.conv != kGroupId) message.conv = peerKeyOf(from);
    _addMessage(message, notify: false);
    if (message.conv != selectedConversation) {
      _unread[message.conv] = (_unread[message.conv] ?? 0) + 1;
    }
    notifyListeners();
  }

  @override
  Future<bool> askAccept(IncomingOffer offer) async {
    final peer = peerKeyOf(offer.from);
    // 收到非 Link 协议的请求时，把该设备的偏好切换为该协议。
    if (_preferred[offer.from.ip] != offer.from.protocol) {
      _preferred[offer.from.ip] = offer.from.protocol;
      _savePreferred();
    }
    for (final r in offer.records) {
      r.peerKey = peer;
      r.protocol = offer.from.protocol;
    }
    _insertTransfers(offer.records);
    for (final r in offer.records) {
      _addMessage(
        ChatMessage(
          id: randomId(8),
          conv: peer,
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
      if (peer != selectedConversation) {
        _unread[peer] = (_unread[peer] ?? 0) + 1;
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
        _history?.saveTransfer(r);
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
  void onTransferChanged(TransferRecord record) {
    _history?.saveTransfer(record);
    notifyListeners();
  }

  /// 取消一条发送中的文件。接收方会在下一个数据块时收到中断。
  void cancelTransfer(String id) {
    final r = transferById(id);
    if (r == null || r.direction != TransferDirection.send || !r.active) return;
    final protocol = r.protocol.isEmpty ? kProtoLanChat : r.protocol;
    _engineFor(protocol).cancelTransfer(r);
    notifyListeners();
  }

  /// 清除列表中已经结束（完成、失败、拒绝、取消）的记录。历史文件不受影响。
  void clearFinishedTransfers() {
    _transfers.removeWhere((r) => !r.active);
    notifyListeners();
  }

  // ---------------------------------------------------------------- 发送

  LinkEngine _engineFor(String protocol) {
    switch (protocol) {
      case kProtoLink:
        return _native;
      case kProtoLocalSend:
        return _localSend;
      default:
        return _lanchat;
    }
  }

  void _insertTransfers(List<TransferRecord> records) {
    _transfers.insertAll(0, records);
    if (_transfers.length > _maxMemoryTransfers) {
      _transfers.removeRange(_maxMemoryTransfers, _transfers.length);
    }
  }

  void _addMessage(ChatMessage message, {bool notify = true}) {
    _seenMessageIds.add(message.id);
    message.conv = _normConv(message.conv);
    _messages.add(message);
    if (_messages.length > _maxMemoryMessages) {
      _messages.removeRange(0, _messages.length - _maxMemoryMessages);
    }
    _history?.addMessage(message);
    if (notify) notifyListeners();
  }

  /// 发送文字。conv 为 kGroupId（群聊，广播给所有在线的文字设备）或 peer:ip（私聊）。
  Future<void> sendText(String conv, String text) async {
    final body = text.trim();
    if (body.isEmpty) return;
    final now = DateTime.now();

    if (conv == kGroupId) {
      final targets = _devices.values.where((d) => d.isOnline(now) && d.supportsChat).toList();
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
        if (!engine.running) return;
        try {
          await engine.sendChat(d, msg);
          ok++;
        } catch (_) {}
      }));
      msg.delivery = ok > 0 ? 'sent' : 'failed';
      _history?.updateMessage(msg);
      notifyListeners();
      return;
    }

    final primary = deviceByKey(conv);
    if (primary == null) return;
    final msg = ChatMessage(
      id: randomId(8),
      conv: peerKeyOf(primary),
      senderId: identity.id,
      senderName: identity.alias,
      targetId: primary.id,
      type: 'text',
      createdAt: now,
      text: body,
      outgoing: true,
      delivery: 'sending',
    );
    _addMessage(msg);
    // 按优先级依次尝试各协议，失败则自动回退到下一个。
    var sent = false;
    for (final d in candidatesFor(primary.ip)) {
      if (!d.supportsChat) continue;
      final engine = _engineFor(d.protocol);
      if (!engine.running) continue;
      try {
        await engine.sendChat(d, msg);
        sent = true;
        break;
      } catch (_) {}
    }
    msg.delivery = sent ? 'sent' : 'failed';
    _history?.updateMessage(msg);
    notifyListeners();
  }

  /// 向某台设备发送文件。按协议优先级发送；若请求在传输开始前失败，自动换下一个协议重试。
  Future<void> sendFiles(Device d, List<OutgoingFile> files) async {
    final candidates = candidatesFor(d.ip).where((c) => _engineFor(c.protocol).running).toList();
    if (candidates.isEmpty) {
      throw StateError('没有可用的连接方式，请在设置中检查引擎是否开启');
    }
    final peer = peerKeyOf(d);
    final records = [
      for (final f in files)
        TransferRecord(
          id: randomId(8),
          direction: TransferDirection.send,
          peerKey: peer,
          peerName: d.alias,
          fileName: f.name,
          totalBytes: f.size,
          localPath: f.path,
        ),
    ];
    _insertTransfers(records);
    for (final r in records) {
      _addMessage(
        ChatMessage(
          id: randomId(8),
          conv: peer,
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
    unawaited(_runFileSend(candidates, records));
  }

  Future<void> _runFileSend(List<Device> candidates, List<TransferRecord> records) async {
    for (var i = 0; i < candidates.length; i++) {
      final c = candidates[i];
      final engine = _engineFor(c.protocol);
      for (final r in records) {
        r.protocol = c.protocol;
      }
      await engine.sendFiles(c, records);
      final failedEarly = records.every((r) =>
          r.state == TransferState.failed && r.doneBytes == 0 && !r.cancelRequested);
      if (!failedEarly || i == candidates.length - 1) break;
      // 请求阶段就失败（连接不上等）：换下一个协议重试。
      for (final r in records) {
        r.state = TransferState.waiting;
        r.error = null;
      }
      notifyListeners();
    }
    for (final r in records) {
      if (r.state == TransferState.waiting) {
        r.state = TransferState.failed;
        r.error = '所有连接方式均失败';
        _history?.saveTransfer(r);
      }
    }
    notifyListeners();
  }

  // ---------------------------------------------------------------- 查询

  /// 每台机器（IP）只显示一项，协议由 primaryFor 决定。
  /// 未确认身份的占位设备（只有 IP）不显示，避免误发文件；手动添加的除外。
  List<Device> get devices {
    final ips = <String>{
      for (final d in _devices.values)
        if (!d.isPlaceholder || d.pinned) d.ip,
    };
    final now = DateTime.now();
    final list = [
      for (final ip in ips)
        if (primaryFor(ip) != null) primaryFor(ip)!,
    ];
    list.sort((a, b) {
      final oa = a.isOnline(now) ? 0 : 1;
      final ob = b.isOnline(now) ? 0 : 1;
      if (oa != ob) return oa.compareTo(ob);
      return a.alias.compareTo(b.alias);
    });
    return list;
  }

  /// conv 为 peer:ip 时返回该机器当前选中的协议条目。
  Device? deviceByKey(String key) {
    if (key.startsWith('peer:')) return primaryFor(_ipOfPeer(key));
    return _devices[key];
  }

  /// 当前某台设备的偏好协议（无偏好时为 null）。
  String? preferredProtocolOf(String ip) => _preferred[ip];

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
