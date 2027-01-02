import 'dart:io' show Platform;
import 'dart:math';
import 'dart:ui' show PlatformDispatcher;

/// 群聊的会话 / 目标 ID。与 LanChat 保持一致，LanChat 设备能识别它。
const String kGroupId = 'group:lan';

/// 协议标识。
const String kProtoLink = 'link';
const String kProtoLanChat = 'lanchat';
const String kProtoLocalSend = 'localsend';

/// Link 原生引擎：组播发现 + HTTP REST（端口同时用于 UDP 发现与 TCP API）。
const int kLinkPort = 53320;
const String kLinkMulticast = '224.0.0.167';
const String kLinkApi = '/api/link/v1';

/// LanChat 兼容引擎端口（与 LanChat 源码 lib/main.dart 中的常量一致）。
const int kLanChatDiscoveryPort = 45678;
const int kLanChatMessagePort = 45679;
const int kLanChatFilePort = 45681;

/// LocalSend v2 协议端口（组播与 HTTP 共用 53317）。
const int kLocalSendPort = 53317;
const String kLocalSendMulticast = '224.0.0.167';
const String kLocalSendApi = '/api/localsend/v2';

final Random _rng = Random.secure();

/// 随机十六进制 ID（字节数 * 2 个字符）。
String randomId([int bytes = 8]) => List.generate(
      bytes,
      (_) => _rng.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();

class LinkIdentity {
  const LinkIdentity({
    required this.id,
    required this.alias,
    required this.deviceType,
  });

  final String id;
  final String alias;

  /// 'phone' 或 'desktop'，与 LanChat 的取值保持一致。
  final String deviceType;
}

class Device {
  Device({
    required this.id,
    required this.protocol,
    required this.alias,
    required this.ip,
    required this.port,
    required this.deviceType,
    DateTime? lastSeen,
    this.pinned = false,
    this.scheme = 'http',
  }) : lastSeen = lastSeen ?? DateTime.now();

  final String id;
  final String protocol;

  /// 对方的 HTTP 协议：'http' 或 'https'（LocalSend 默认 https 自签证书）。
  String scheme;
  String alias;
  String ip;
  int port;
  String deviceType;
  DateTime lastSeen;

  /// 手动添加的设备不会因为超时被移除。
  bool pinned;

  String get key => '$protocol:$id';

  /// 仅通过 IP 探测到、尚不知道对方身份的 LanChat 设备。
  bool get isPlaceholder => id.startsWith('ip:');

  String get protocolLabel => protocolBadge(protocol);

  /// 只有 Link 与 LanChat 支持文字消息；LocalSend 只用于传输文件。
  bool get supportsChat => protocol != kProtoLocalSend;

  /// 手动添加的设备只是不会被移除；在线状态仍按最近一次收到对方的消息（或心跳）判断，
  /// 否则对方已断开时仍显示在线，发送会失败。
  bool isOnline(DateTime now) => now.difference(lastSeen) < const Duration(seconds: 30);
}

/// Link 协议的显示名：Android 系统语言为中文时显示“涟”，其余情况显示 “Link”。
String linkBrandName() {
  if (Platform.isAndroid && PlatformDispatcher.instance.locale.languageCode == 'zh') {
    return '涟';
  }
  return 'Link';
}

/// 协议徽标文字（同一设备只显示一个徽标）。
String protocolBadge(String protocol) {
  switch (protocol) {
    case kProtoLink:
      return linkBrandName();
    case kProtoLanChat:
      // LanChat 已并入 Link 链路（作者授权），不再单独显示；Link 链路本身即为双协议。
      return linkBrandName();
    default:
      // 文件互传是涟的一条协议，不单独使用其他产品的名称。
      return linkBrandName() == '涟' ? '涟 · 文件' : 'Link · File';
  }
}

class ChatMessage {
  ChatMessage({
    required this.id,
    required this.conv,
    required this.senderId,
    required this.senderName,
    required this.targetId,
    required this.type,
    required this.createdAt,
    this.text,
    this.fileName,
    this.fileSize,
    this.transferId,
    this.outgoing = false,
    this.delivery = 'sent',
  });

  final String id;

  /// 本地会话键：群聊为 kGroupId，私聊为设备的 key。
  String conv;
  final String senderId;
  final String senderName;
  final String targetId;

  /// 'text' 为文字消息；'file' 为本地文件气泡（不直接上线路）。
  final String type;
  final DateTime createdAt;
  final String? text;
  final String? fileName;
  final int? fileSize;
  final String? transferId;
  final bool outgoing;

  /// 'sending' | 'sent' | 'failed'
  String delivery;

  Map<String, dynamic> toWire() => {
        'kind': 'message',
        'id': id,
        'senderId': senderId,
        'senderName': senderName,
        'targetId': targetId,
        'type': type,
        'createdAt': createdAt.toIso8601String(),
        if (text != null) 'text': text,
        if (fileName != null) 'fileName': fileName,
        if (fileSize != null) 'fileSize': fileSize,
      };

  static ChatMessage fromWire(Map<String, dynamic> j, {required String conv}) {
    return ChatMessage(
      id: j['id'] as String? ?? randomId(8),
      conv: conv,
      senderId: j['senderId'] as String? ?? '',
      senderName: j['senderName'] as String? ?? '未知设备',
      targetId: j['targetId'] as String? ?? '',
      type: j['type'] as String? ?? 'text',
      createdAt:
          DateTime.tryParse(j['createdAt'] as String? ?? '') ?? DateTime.now(),
      text: j['text'] as String?,
      fileName: j['fileName'] as String?,
      fileSize: (j['fileSize'] as num?)?.toInt(),
    );
  }

  /// 本地历史存储格式（比线路格式多出会话、投递状态等字段）。
  Map<String, dynamic> toJson() => {
        'id': id,
        'conv': conv,
        'senderId': senderId,
        'senderName': senderName,
        'targetId': targetId,
        'type': type,
        'createdAt': createdAt.toIso8601String(),
        if (text != null) 'text': text,
        if (fileName != null) 'fileName': fileName,
        if (fileSize != null) 'fileSize': fileSize,
        if (transferId != null) 'transferId': transferId,
        'outgoing': outgoing,
        'delivery': delivery,
      };

  static ChatMessage? fromJson(Map<String, dynamic> j) {
    final id = j['id'] as String?;
    final conv = j['conv'] as String?;
    if (id == null || conv == null) return null;
    return ChatMessage(
      id: id,
      conv: conv,
      senderId: j['senderId'] as String? ?? '',
      senderName: j['senderName'] as String? ?? '未知设备',
      targetId: j['targetId'] as String? ?? '',
      type: j['type'] as String? ?? 'text',
      createdAt: DateTime.tryParse(j['createdAt'] as String? ?? '') ?? DateTime.now(),
      text: j['text'] as String?,
      fileName: j['fileName'] as String?,
      fileSize: j['fileSize'] as int?,
      transferId: j['transferId'] as String?,
      outgoing: j['outgoing'] as bool? ?? false,
      delivery: j['delivery'] as String? ?? 'sent',
    );
  }
}

enum TransferDirection { send, receive }

enum TransferState { waiting, running, done, failed, rejected }

class TransferRecord {
  TransferRecord({
    required this.id,
    required this.direction,
    required this.peerKey,
    required this.peerName,
    required this.fileName,
    required this.totalBytes,
    this.localPath,
  });

  String id; // 离线挂起后重发的请求会沿用原记录的 id
  final TransferDirection direction;
  String peerKey;
  final String peerName;

  /// 实际使用的协议（kProtoLink / kProtoLanChat / kProtoLocalSend）。
  String protocol = '';
  final String fileName;
  int totalBytes;

  /// 发送方：源文件路径（不写入历史）。
  final String? localPath;

  /// 接收方：保存后的路径。
  String? savedPath;
  int doneBytes = 0;
  TransferState state = TransferState.waiting;
  String? error;
  final DateTime startedAt = DateTime.now();

  /// 发送方取消标记：引擎在每个数据块之间检查它。
  bool cancelRequested = false;

  double get progress => totalBytes <= 0
      ? (state == TransferState.done ? 1 : 0)
      : (doneBytes / totalBytes).clamp(0.0, 1.0).toDouble();

  bool get active => state == TransferState.waiting || state == TransferState.running;

  /// 平均速度（字节/秒）。
  double get speedBps {
    final secs = DateTime.now().difference(startedAt).inMilliseconds / 1000;
    return secs <= 0 ? 0 : doneBytes / secs;
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'direction': direction.name,
        'peerKey': peerKey,
        'protocol': protocol,
        'peerName': peerName,
        'fileName': fileName,
        'totalBytes': totalBytes,
        'doneBytes': doneBytes,
        'state': state.name,
        if (error != null) 'error': error,
        if (savedPath != null) 'savedPath': savedPath,
        'startedAt': startedAt.toIso8601String(),
      };

  static TransferRecord? fromJson(Map<String, dynamic> j) {
    final id = j['id'] as String?;
    if (id == null) return null;
    final dir = _enumByName(TransferDirection.values, j['direction'] as String?);
    final r = TransferRecord(
      id: id,
      direction: dir ?? TransferDirection.receive,
      peerKey: j['peerKey'] as String? ?? '',
      peerName: j['peerName'] as String? ?? '',
      fileName: j['fileName'] as String? ?? 'file',
      totalBytes: j['totalBytes'] as int? ?? 0,
    );
    r.protocol = j['protocol'] as String? ?? '';
    r.doneBytes = j['doneBytes'] as int? ?? 0;
    r.state = _enumByName(TransferState.values, j['state'] as String?) ?? TransferState.failed;
    r.error = j['error'] as String?;
    r.savedPath = j['savedPath'] as String?;
    return r;
  }
}

T? _enumByName<T extends Enum>(List<T> values, String? name) {
  for (final v in values) {
    if (v.name == name) return v;
  }
  return null;
}

class OutgoingFile {
  const OutgoingFile({required this.path, required this.name, required this.size});

  final String path;
  final String name;
  final int size;
}

/// 收到的发送请求，等待用户确认。
class IncomingOffer {
  IncomingOffer({
    required this.from,
    required this.records,
    required this.sessionId,
  });

  final Device from;
  final List<TransferRecord> records;
  final String sessionId;

  int get totalBytes => records.fold(0, (sum, r) => sum + r.totalBytes);
}

/// 用于限制 UI 刷新频率的简单节流器。
class Throttle {
  Throttle([this.interval = const Duration(milliseconds: 200)]);

  final Duration interval;
  DateTime _last = DateTime.fromMillisecondsSinceEpoch(0);

  bool allow() {
    final now = DateTime.now();
    if (now.difference(_last) >= interval) {
      _last = now;
      return true;
    }
    return false;
  }
}
