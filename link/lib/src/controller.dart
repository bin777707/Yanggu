import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'engine.dart';
import 'history.dart';
import 'lanchat_engine.dart';
import 'localsend_engine.dart';
import 'localsend_identity.dart';
import 'model.dart';
import 'nearby.dart';
import 'netinfo.dart';
import 'pairing.dart';
import 'native_engine.dart';
import 'net_utils.dart';
import 'platform_appearance.dart';
import 'probe.dart';
import 'settings.dart';
import 'window_keeper.dart';

class _PendingOffer {
  _PendingOffer(this.offer, this.completer) : records = List<TransferRecord>.of(offer.records);

  final IncomingOffer offer;
  final Completer<bool?> completer;

  /// 当前对应的记录（同一批文件被重新发来时会替换为新记录）。
  List<TransferRecord> records;

  /// 发送方离线后挂起中；重新上线后清除。
  bool held = false;

  /// 本次确认的截止时间。
  DateTime deadline = DateTime.now().add(kOfferConfirmWindow);
}

/// 对方离线时，发送请求先挂起等待对方重新上线，超过该时长后判定失败。
const Duration kOfflineWaitDuration = Duration(minutes: 10);

/// 对方在线时等待确认的时长；对方重新上线后也给这么长的确认窗口。
const Duration kOfferConfirmWindow = Duration(seconds: 60);

/// 等待对方上线中的文件发送：按 IP 归组。
class _PendingSend {
  _PendingSend(this.ip, this.records, this.timer);

  final String ip;
  final List<TransferRecord> records;
  Timer timer;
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
  final Map<String, _PendingSend> _pendingSends = {};

  /// 需要提醒用户时调用（收到消息或文件请求）。桌面端用于闪烁任务栏、弹出通知、从托盘唤起。
  /// 需要提醒用户时回调：标题、正文、对应页面（0 = 聊天，1 = 传输）。
  void Function(String title, String body, int tab)? onAttention;
  List<String> _localIps = [];

  /// 本地历史存储；keepHistory 关闭时为 null。
  HistoryStore? _history;
  bool get historyEnabled => _history != null;

  static const int _maxMemoryMessages = 2000;
  static const int _maxMemoryTransfers = 300;

  String selectedConversation = kGroupId;
  String scanStatus = '';
  /// 探测进度：已完成 / 总数（总数为 0 时表示未开始）。
  int scanDone = 0;
  int scanTotal = 0;
  bool get scanning => _scanning;
  double? get scanProgress => scanTotal <= 0 ? null : (scanDone / scanTotal).clamp(0.0, 1.0).toDouble();
  bool _scanning = false;

  List<LocalNic> _nics = const [];
  Timer? _heartbeatTimer;
  bool _heartbeating = false;

  StreamSubscription<Map<dynamic, dynamic>>? _bleSub;
  final Map<String, DateTime> _bleSeenAt = {};

  bool get bleEnabled => _settings.bleEnabled;

  /// 本机开启的热点（ssid 与密码）；未开启时为 null。
  Map<String, String>? hotspot;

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
    if (_settings.bleEnabled) unawaited(_applyBle());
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
        final fresh = await ProbeTools.probeLink(d.ip, port: d.port, timeout: const Duration(seconds: 2));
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
  Future<String> pairByCode(String input, {List<String> hintIps = const [], int port = kLinkPort}) async {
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
      // 二维码里带来的地址先直接探测，成功就不用扫整个网段。
      Device? found;
      final hinted = await Future.wait([
        for (final ip in hintIps)
          ProbeTools.probePair(
            ip,
            code,
            myId: identity.id,
            myAlias: identity.alias,
            myType: identity.deviceType,
            myAddrs: myAddrs,
            port: port,
          ),
      ]);
      for (final d in hinted) {
        found ??= d;
      }
      found ??= await ProbeTools.pairScan(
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

  // ---------------------------------------------------------------- 近场：BLE

  /// 开启或关闭蓝牙近场发现（仅 Android）。需要蓝牙与定位权限。
  Future<String> setBluetoothDiscovery(bool on) async {
    if (!NearbyBridge.supported) return '蓝牙近场发现仅支持 Android';
    if (on && !await NearbyBridge.requestBlePermissions()) {
      return '需要蓝牙和定位权限才能开启近场发现';
    }
    await updateSettings(bleEnabled: on);
    return on ? '已开启蓝牙近场发现' : '已关闭蓝牙近场发现';
  }

  Future<void> _applyBle() async {
    if (!NearbyBridge.supported) return;
    if (!_settings.bleEnabled) {
      await _bleSub?.cancel();
      _bleSub = null;
      await NearbyBridge.stopBle();
      return;
    }
    LocalNic? nic;
    for (final n in _nics) {
      if (n.physical) {
        nic = n;
        break;
      }
    }
    if (nic == null) return;
    _bleSub ??= NearbyBridge.bleEvents().listen(_onBleFound, onError: (_) {});
    await NearbyBridge.startBle(nic.ip, kLinkPort);
  }

  /// BLE 给出的只是地址线索，身份仍通过 HTTP 确认。同一地址 15 秒内只探测一次。
  Future<void> _onBleFound(Map<dynamic, dynamic> e) async {
    final ip = e['ip'] as String?;
    final port = e['port'] as int?;
    if (ip == null || port == null) return;
    if (_localIps.contains(ip) || _selfAddrs.contains(ip)) return;
    final now = DateTime.now();
    final last = _bleSeenAt[ip];
    if (last != null && now.difference(last) < const Duration(seconds: 15)) return;
    _bleSeenAt[ip] = now;
    final d = await ProbeTools.probeLink(ip, port: port);
    if (d != null && d.id != identity.id && d.id != cachedLsFingerprint) onDeviceSeen(d);
  }

  // ---------------------------------------------------------------- 近场：热点


  /// 开启本机热点（仅 Android）。返回 SSID 与密码，由用户手动在对方设备上加入。
  Future<String> startHotspot() async {
    final r = await NearbyBridge.startHotspot();
    hotspot = {'ssid': r.ssid, 'password': r.password};
    notifyListeners();
    return r.ssid;
  }

  Future<void> stopHotspot() async {
    await NearbyBridge.stopHotspot();
    hotspot = null;
    notifyListeners();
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
    _bleSub?.cancel();
    unawaited(NearbyBridge.stopBle());
    unawaited(NearbyBridge.stopHotspot());
    unawaited(NearbyBridge.leaveHotspot());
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
    String? darkTheme,
    String? themeMode,
    bool? pureBlack,
    String? orientation,
    bool? sideBarOnRight,
    bool? iconSync,
  }) async {
    if (theme != null) _settings.theme = theme;
    if (darkTheme != null) _settings.darkTheme = darkTheme;
    if (themeMode != null) _settings.themeMode = themeMode;
    if (pureBlack != null) _settings.pureBlack = pureBlack;
    if (orientation != null) _settings.orientation = orientation;
    if (sideBarOnRight != null) _settings.sideBarOnRight = sideBarOnRight;
    if (iconSync != null) _settings.iconSync = iconSync;
    await store.save(_settings);
    notifyListeners();
    // 电脑版：切换屏幕方向时，窗口切到该方向上次使用的大小
    if (orientation != null) await gWindowKeeper?.switchTo(orientation);
    await applyPlatformAppearance(_settings);
  }

  /// 保存当前设置（窗口记忆等由其他模块改动后调用）。
  Future<void> persistSettings() => store.save(_settings);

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
    bool? bleEnabled,
    bool? closeToTray,
    bool? launchAtLogin,
    bool? startMinimized,
    bool? vpnCompat,
    List<String>? extraSubnets,
    List<String>? savedPeers,
  }) async {
    var engineChanged = false;
    var rescanNeeded = false;
    var bleChanged = false;
    if (bleEnabled != null && bleEnabled != _settings.bleEnabled) {
      _settings.bleEnabled = bleEnabled;
      bleChanged = true;
    }
    if (closeToTray != null) _settings.closeToTray = closeToTray;
    if (launchAtLogin != null) _settings.launchAtLogin = launchAtLogin;
    if (startMinimized != null) _settings.startMinimized = startMinimized;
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
    if (bleChanged) await _applyBle();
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

  /// 删除指定消息的本地记录（不影响文件传输记录）。
  Future<void> deleteMessages(Set<String> ids) async {
    if (ids.isEmpty) return;
    _messages.removeWhere((m) => ids.contains(m.id));
    _seenMessageIds.removeAll(ids);
    await _history?.deleteMessages(ids);
    notifyListeners();
  }

  /// 清空某个会话的聊天记录。
  Future<void> clearConversation(String conv) =>
      deleteMessages(messagesFor(conv).map((m) => m.id).toSet());

  /// 内存中的聊天消息条数。
  int get chatMessageCount => _messages.length;

  /// 清空全部聊天记录（不影响文件传输记录）。
  Future<void> clearAllMessages() => deleteMessages(_messages.map((m) => m.id).toSet());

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

  /// 重新探测。返回给用户看的结果文本，用于按钮反馈。
  Future<String> rescan() async {
    if (_scanning) return '正在探测，请等待完成';
    _scanning = true;
    scanDone = 0;
    scanTotal = 0;
    scanStatus = '正在准备探测…';
    notifyListeners();
    var found = 0;
    void onFound(Device d) {
      if (!_devices.containsKey(d.key)) found++;
      _onScanFound(d);
    }
    try {
      _nics = await listLocalNics();
      final targets = [..._scanNics(), ..._extraNics()];
      final hasSaved = _settings.savedPeers.isNotEmpty;
      if (!_settings.scanEnabled && !hasSaved) {
        scanStatus = '子网扫描已关闭';
        return '子网扫描已关闭，可在设置中开启，或添加常用地址';
      }
      final plans = [
        for (final nic in targets) (nic, hostsToScan(nic)),
      ];
      final subnetTotal = _settings.scanEnabled ? plans.fold<int>(0, (a, p) => a + p.$2.length) : 0;
      scanTotal = _settings.savedPeers.length + subnetTotal;
      notifyListeners();

      // 常用地址：不受“子网扫描”开关影响，直接探测。
      for (final entry in _settings.savedPeers) {
        final parsed = parseHostPort(entry);
        if (parsed == null) {
          scanDone++;
          continue;
        }
        final (ip, port) = parsed;
        final d = await ProbeTools.probeAny(ip, linkPort: port ?? kLinkPort);
        if (d != null) onFound(d);
        scanDone++;
        notifyListeners();
      }
      if (_settings.scanEnabled) {
        if (targets.isEmpty) {
          scanStatus = '未检测到局域网地址';
        }
        final selfIps = {..._localIps, ..._selfAddrs};
        for (final (nic, hosts) in plans) {
          final base = scanDone;
          scanStatus = '正在探测 ${nic.network}/${nic.prefix} …';
          notifyListeners();
          await ProbeTools.scanHosts(
            hosts,
            selfIps: selfIps,
            onFound: onFound,
            onProgress: (done, _) {
              scanDone = base + done;
              notifyListeners();
            },
          );
          scanDone = base + hosts.length;
        }
      }
      final t = DateTime.now();
      scanStatus = '上次探测 ${_two(t.hour)}:${_two(t.minute)}';
      return found == 0 ? '探测完成，未发现新设备' : '探测完成，新找到 $found 台设备';
    } catch (e) {
      scanStatus = '探测失败：$e';
      return '探测失败：$e';
    } finally {
      _scanning = false;
      scanTotal = 0;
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
    if (device == null) return '无法连接 $ip（Link、LocalSend 端口都不可达）';
    onDeviceSeen(device);
    _devices[device.key]?.pinned = true;
    // 主动告诉对方本机的存在（丢包时隔几秒再发一次），对方随即回应，双方都能看到对方。
    if (device.protocol == kProtoLink) {
      _native.announceTo(ip, port: device.port);
      Timer(const Duration(seconds: 3), () => _native.announceTo(ip, port: device.port));
    }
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
    final lsFp = (await loadLsTlsIdentity()).fingerprint;
    final self = link?['id'] == id || ls?['fingerprint'] == id || ls?['fingerprint'] == lsFp;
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
    if (device.id == identity.id || device.id == cachedLsFingerprint) return;
    if (_localIps.contains(device.ip) || _selfAddrs.contains(device.ip)) return;
    // 放到微任务里执行，确保设备已登记到列表后再重发。
    final ip = device.ip;
    scheduleMicrotask(() => _retryPendingSend(ip));
    _onPeerBackForOffers(ip);

    final existing = _devices[device.key];
    if (existing != null) {
      final wasOnline = existing.isOnline(DateTime.now());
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
      if (!wasOnline) _retryFailedTo(existing);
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
    _retryFailedTo(device);
    notifyListeners();
  }

  @override
  List<ChatMessage> syncSnapshot() {
    final byId = <String, ChatMessage>{};
    for (final m in _history?.snapshotMessages() ?? const <ChatMessage>[]) {
      byId[m.id] = m;
    }
    for (final m in _messages) {
      byId[m.id] = m;
    }
    return byId.values.toList();
  }

  @override
  void onSyncedMessages(List<ChatMessage> messages, Device from) {
    _mergeSynced(messages, from);
  }

  /// 合并从对方同步来的消息：去重、按对方视角归位会话、方向按 senderId 判定、不计未读。
  int _mergeSynced(List<ChatMessage> incoming, Device from) {
    var added = 0;
    final peer = peerKeyOf(from);
    for (final m in incoming) {
      if (!_seenMessageIds.add(m.id)) continue;
      final conv = m.targetId == kGroupId ? kGroupId : peer;
      final stored = ChatMessage(
        id: m.id,
        conv: conv,
        senderId: m.senderId,
        senderName: m.senderName,
        targetId: m.targetId,
        type: m.type,
        createdAt: m.createdAt,
        text: m.text,
        fileName: m.fileName,
        fileSize: m.fileSize,
        outgoing: m.senderId == identity.id,
        delivery: 'sent',
      );
      _addMessage(stored, notify: false);
      added++;
    }
    if (added > 0) {
      _messages.sort((a, b) => a.createdAt.compareTo(b.createdAt));
      notifyListeners();
    }
    return added;
  }

  /// 与某台设备手工核对并同步消息（双向，包括历史）。返回结果文字。
  Future<String> syncChatWith(Device d) async {
    if (d.protocol != kProtoLink) return '该设备的协议不支持消息同步，仅 Link 设备可用';
    final engine = _engineFor(d.protocol);
    if (!engine.running) return 'Link 引擎未运行';
    final local = <String, ChatMessage>{
      for (final m in syncSnapshot())
        if (isChatWithPeer(m, d.id)) m.id: m,
    };
    try {
      final reply = await engine.syncChat(d, local.keys.toList());
      final got = _mergeSynced([for (final w in reply.messages) ChatMessage.fromWire(w, conv: '')], d);
      final toPush = <ChatMessage>[];
      for (final id in reply.want) {
        final m = local[id];
        if (m != null) toPush.add(m);
      }
      if (toPush.isNotEmpty) await engine.pushChat(d, toPush);
      return '与 ${d.alias} 同步完成：收到 $got 条，发送 ${toPush.length} 条';
    } catch (e) {
      return '与 ${d.alias} 同步失败：$e';
    }
  }

  /// 对方重新上线时，补发之前因离线而失败的文字消息，避免消息丢失。
  void _retryFailedTo(Device d) {
    if (!d.supportsChat) return;
    final conv = peerKeyOf(d);
    for (final m in _messages) {
      if (m.outgoing && m.conv == conv && m.type == 'text' && m.delivery == 'failed') {
        unawaited(_resendText(d, m));
      }
    }
  }

  /// 手动重发一条发送失败的文字消息（用户点击红点触发）。返回是否发送成功。
  Future<bool> retryMessage(ChatMessage msg) async {
    if (!msg.outgoing || msg.type != 'text' || msg.delivery != 'failed') return false;
    final d = deviceByKey(msg.conv);
    if (d == null) return false;
    await _resendText(d, msg);
    return msg.delivery == 'sent';
  }

  Future<void> _resendText(Device d, ChatMessage msg) async {
    msg.delivery = 'sending';
    notifyListeners();
    final sent = await _deliverText(d, msg);
    msg.delivery = sent ? 'sent' : 'failed';
    _history?.updateMessage(msg);
    notifyListeners();
  }

  /// 按优先级依次尝试各协议，失败则回退到下一个；全部失败返回 false。
  Future<bool> _deliverText(Device primary, ChatMessage msg) async {
    for (final d in candidatesFor(primary.ip)) {
      if (!d.supportsChat) continue;
      final engine = _engineFor(d.protocol);
      if (!engine.running) continue;
      try {
        await engine.sendChat(d, msg);
        return true;
      } catch (_) {}
    }
    return false;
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
    onAttention?.call(
      from.alias,
      message.type == 'file' ? '发来文件：${message.fileName ?? ''}' : (message.text ?? ''),
      0,
    );
  }

  @override
  Future<bool> askAccept(IncomingOffer offer) async {
    final peer = peerKeyOf(offer.from);
    // 收到非 Link 协议的请求时，把该设备的偏好切换为该协议。
    if (_preferred[offer.from.ip] != offer.from.protocol) {
      _preferred[offer.from.ip] = offer.from.protocol;
      _savePreferred();
    }
    // 发送方离线时挂起的同一批文件被重新发来：沿用原来的确认框，不重复弹窗。
    final held = _heldOfferFor(offer);
    if (held != null) {
      _adoptRecords(held, offer.records, peer);
      notifyListeners();
      // 沿用原确认框的结果；原请求的等待循环负责超时与清理。
      return (await held.completer.future) ?? false;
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
    onAttention?.call(offer.from.alias, '请求发送 ${offer.records.length} 个文件，请确认', 1);
    final pending = _PendingOffer(offer, Completer<bool?>());
    _offers.add(pending);
    notifyListeners();

    final accepted = await _awaitDecision(pending);
    _offers.remove(pending);
    for (final r in pending.records) {
      if (!accepted && r.state == TransferState.waiting) {
        r.state = TransferState.rejected;
        r.error = '已拒绝或超时未确认';
        _history?.saveTransfer(r);
      }
    }
    notifyListeners();
    return accepted;
  }

  /// 等待用户决定。对方在线却长时间未确认：超时拒绝。对方离线：挂起，直到对方重新上线后再给一次确认窗口。
  Future<bool> _awaitDecision(_PendingOffer p) async {
    while (true) {
      final left = p.deadline.difference(DateTime.now());
      final decision = await p.completer.future.timeout(
        left.isNegative ? Duration.zero : left,
        onTimeout: () => null,
      );
      if (decision != null) return decision;
      final now = DateTime.now();
      if (now.isBefore(p.deadline)) continue; // 期限已被重新上线延长
      final online = primaryFor(p.offer.from.ip)?.isOnline(now) ?? false;
      if (online) return false;
      // 对方离线：继续挂起，直到超过离线等待时长。
      p.held = true;
      p.deadline = now.add(kOfflineWaitDuration);
    }
  }

  /// 找出同一台设备、同一批文件（名称与大小一致）且仍在挂起的请求。
  _PendingOffer? _heldOfferFor(IncomingOffer offer) {
    for (final p in _offers) {
      if (!p.held || p.completer.isCompleted) continue;
      if (peerKeyOf(p.offer.from) != peerKeyOf(offer.from)) continue;
      if (p.records.length != offer.records.length) continue;
      var same = true;
      for (var i = 0; i < p.records.length; i++) {
        if (p.records[i].fileName != offer.records[i].fileName ||
            p.records[i].totalBytes != offer.records[i].totalBytes) {
          same = false;
          break;
        }
      }
      if (same) return p;
    }
    return null;
  }

  /// 把新请求的记录换成原挂起记录的身份（同一个 id，聊天中的文件消息仍然有效）。
  void _adoptRecords(_PendingOffer held, List<TransferRecord> fresh, String peer) {
    for (var i = 0; i < fresh.length && i < held.records.length; i++) {
      final old = held.records[i];
      final nu = fresh[i];
      nu.id = old.id;
      nu.peerKey = peer;
      nu.protocol = old.protocol;
      final idx = _transfers.indexOf(old);
      if (idx >= 0) _transfers[idx] = nu;
      held.records[i] = nu;
    }
  }

  /// 发送方重新上线：挂起的请求重新给一次 60 秒的确认窗口，并提醒用户。
  void _onPeerBackForOffers(String ip) {
    for (final p in _offers) {
      if (!p.held || p.completer.isCompleted || p.offer.from.ip != ip) continue;
      p.held = false;
      p.deadline = DateTime.now().add(kOfferConfirmWindow);
      onAttention?.call(p.offer.from.alias, '对方已重新上线，请确认是否接收', 1);
    }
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
    if (_dropPendingRecord(r)) {
      r.state = TransferState.failed;
      r.error = '已取消';
      _history?.saveTransfer(r);
      notifyListeners();
      return;
    }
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
    final sent = await _deliverText(primary, msg);
    msg.delivery = sent ? 'sent' : 'failed';
    _history?.updateMessage(msg);
    notifyListeners();
  }

  // ---------------------------------------------------------------- 待发送

  final List<OutgoingFile> _staged = [];

  /// 待发送的文件（只读副本）。文件与文件夹（展开为文件）都先放在这里，再选择发送目标。
  List<OutgoingFile> get stagedFiles => List.unmodifiable(_staged);

  int? _pendingTab;

  /// 请求界面切换到某个模块（如拖入文件、从右键菜单进入时切到“传输”）。
  void requestTab(int index) {
    _pendingTab = index;
    notifyListeners();
  }

  int? takePendingTab() {
    final t = _pendingTab;
    _pendingTab = null;
    return t;
  }

  /// 加入待发送列表。文件夹会展开为其中的全部文件，名称以“文件夹名_相对路径”保存（不保留目录层级）。
  /// 返回实际新增的文件数。
  Future<int> stagePaths(Iterable<String> paths) async {
    var added = 0;
    final seen = {for (final f in _staged) f.path};
    for (final raw in paths) {
      final p = raw.trim();
      if (p.isEmpty) continue;
      final type = await FileSystemEntity.type(p);
      if (type == FileSystemEntityType.file) {
        if (seen.add(p)) {
          _staged.add(OutgoingFile(path: p, name: _baseName(p), size: await File(p).length()));
          added++;
        }
      } else if (type == FileSystemEntityType.directory) {
        final root = _baseName(p);
        await for (final e in Directory(p).list(recursive: true, followLinks: false)) {
          if (e is! File || !seen.add(e.path)) continue;
          final rel = e.path.substring(p.length).replaceAll(RegExp(r'[\\/]+'), '_').replaceFirst(RegExp('^_+'), '');
          _staged.add(OutgoingFile(path: e.path, name: '${root}_$rel', size: await e.length()));
          added++;
        }
      }
    }
    if (added > 0) notifyListeners();
    return added;
  }

  void unstageAt(int index) {
    if (index < 0 || index >= _staged.length) return;
    _staged.removeAt(index);
    notifyListeners();
  }

  void clearStaged() {
    if (_staged.isEmpty) return;
    _staged.clear();
    notifyListeners();
  }

  static String _baseName(String path) {
    final parts = path.split(RegExp(r'[\\/]')).where((s) => s.isNotEmpty);
    return parts.isEmpty ? path : parts.last;
  }

  /// 把待发送列表发给某台设备（列表保留，便于发给多台设备）。
  Future<void> sendStagedTo(Device d) async {
    if (_staged.isEmpty) throw StateError('请先添加要发送的文件');
    // 发送开始后清空候发池；若发送根本没有开始（如没有可用连接），再放回去，避免文件丢失。
    final files = List<OutgoingFile>.of(_staged);
    _staged.clear();
    notifyListeners();
    try {
      await sendFiles(d, files);
    } catch (_) {
      _staged.insertAll(0, files);
      notifyListeners();
      rethrow;
    }
  }

  /// 删除一条传输记录（进行中的记录不能删）。withFile 为 true 时同时删除已接收保存的文件。
  Future<void> deleteTransfer(TransferRecord r, {bool withFile = false}) async {
    if (r.active) return;
    final saved = r.savedPath;
    if (withFile && r.direction == TransferDirection.receive && saved != null) {
      try {
        final f = File(saved);
        if (await f.exists()) await f.delete();
      } catch (_) {
        // 文件可能正被占用或已被移走：记录仍然删除。
      }
    }
    _transfers.remove(r);
    unawaited(_history?.deleteTransfers({r.id}) ?? Future<void>.value());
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
    // 连接不上（对方可能离线）：挂起等待对方重新上线，不立即报错。
    final unreachable = [
      for (final r in records)
        if (r.state == TransferState.failed &&
            r.doneBytes == 0 &&
            !r.cancelRequested &&
            !(r.error ?? '').startsWith('对方返回'))
          r,
    ];
    if (unreachable.isNotEmpty) {
      _waitForPeer(candidates.first.ip, unreachable);
    }
    for (final r in records) {
      if (r.state == TransferState.waiting && !_isPendingRecord(r)) {
        r.state = TransferState.failed;
        r.error = '所有连接方式均失败';
        _history?.saveTransfer(r);
      }
    }
    notifyListeners();
  }

  bool _isPendingRecord(TransferRecord r) =>
      _pendingSends.values.any((p) => p.records.contains(r));

  /// 把记录挂起，等待对方上线。超时后统一判定失败。
  void _waitForPeer(String ip, List<TransferRecord> recs) {
    for (final r in recs) {
      r.state = TransferState.waiting;
      r.error = '对方离线，等待其上线…';
    }
    final existing = _pendingSends.remove(ip);
    final all = [...?existing?.records, ...recs];
    existing?.timer.cancel();
    final timer = Timer(kOfflineWaitDuration, () => _expirePendingSend(ip));
    _pendingSends[ip] = _PendingSend(ip, all, timer);
    notifyListeners();
  }

  /// 对方重新上线：立即重发挂起的文件请求（对方会弹出确认框）。
  void _retryPendingSend(String ip) {
    final p = _pendingSends.remove(ip);
    if (p == null) return;
    p.timer.cancel();
    final live = p.records.where((r) => r.state == TransferState.waiting && !r.cancelRequested).toList();
    if (live.isEmpty) return;
    final candidates = candidatesFor(ip).where((c) => _engineFor(c.protocol).running).toList();
    if (candidates.isEmpty) {
      _waitForPeer(ip, live);
      return;
    }
    for (final r in live) {
      r.error = null;
    }
    notifyListeners();
    unawaited(_runFileSend(candidates, live));
  }

  void _expirePendingSend(String ip) {
    final p = _pendingSends.remove(ip);
    if (p == null) return;
    for (final r in p.records) {
      if (r.state != TransferState.waiting) continue;
      r.state = TransferState.failed;
      r.error = '对方长时间未上线';
      _history?.saveTransfer(r);
    }
    notifyListeners();
  }

  /// 从挂起队列中移除一条记录（用户取消时）。返回是否在队列中。
  bool _dropPendingRecord(TransferRecord r) {
    for (final entry in _pendingSends.entries.toList()) {
      if (!entry.value.records.contains(r)) continue;
      entry.value.records.remove(r);
      if (entry.value.records.isEmpty) {
        entry.value.timer.cancel();
        _pendingSends.remove(entry.key);
      }
      return true;
    }
    return false;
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
    // 同一台设备可能通过多个地址被发现（如 Wi-Fi 与 VPN 地址）：按设备身份去重，
    // 只保留在线且优先级最高的一项，避免同一设备出现两张卡片。
    final seenIds = <String>{};
    final list = <Device>[];
    // 先挑出每个地址的代表，再按在线优先去重，保证同一设备保留的是在线的那一项。
    final reps = [for (final ip in ips) if (primaryFor(ip) case final d?) d]
      ..sort((a, b) {
        final oa = a.isOnline(now) ? 0 : 1;
        final ob = b.isOnline(now) ? 0 : 1;
        return oa.compareTo(ob);
      });
    for (final d in reps) {
      if (!seenIds.add('${d.protocol}:${d.id}')) continue;
      list.add(d);
    }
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
