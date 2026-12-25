import 'dart:math';

/// 群聊的会话 / 目标 ID。与 LanChat 保持一致，LanChat 设备能识别它。
const String kGroupId = 'group:lan';

/// 协议标识：Link 原生协议，或 LanChat 线路兼容协议。
const String kProtoLink = 'link';
const String kProtoLanChat = 'lanchat';

/// Link 原生引擎：组播发现 + HTTP REST（端口同时用于 UDP 发现与 TCP API）。
const int kLinkPort = 53320;
const String kLinkMulticast = '224.0.0.167';
const String kLinkApi = '/api/link/v1';

/// LanChat 兼容引擎端口（与 LanChat 源码 lib/main.dart 中的常量一致）。
const int kLanChatDiscoveryPort = 45678;
const int kLanChatMessagePort = 45679;
const int kLanChatFilePort = 45681;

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
  }) : lastSeen = lastSeen ?? DateTime.now();

  final String id;
  final String protocol;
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

  String get protocolLabel => protocol == kProtoLink ? 'Link' : 'LanChat';

  bool isOnline(DateTime now) =>
      pinned || now.difference(lastSeen) < const Duration(seconds: 30);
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

  final String id;
  final TransferDirection direction;
  final String peerKey;
  final String peerName;
  final String fileName;
  int totalBytes;

  /// 发送方：源文件路径。
  final String? localPath;

  /// 接收方：保存后的路径。
  String? savedPath;
  int doneBytes = 0;
  TransferState state = TransferState.waiting;
  String? error;
  final DateTime startedAt = DateTime.now();

  double get progress =>
      totalBytes <= 0 ? (state == TransferState.done ? 1 : 0) : (doneBytes / totalBytes).clamp(0.0, 1.0);

  bool get active => state == TransferState.waiting || state == TransferState.running;

  /// 平均速度（字节/秒）。
  double get speedBps {
    final secs = DateTime.now().difference(startedAt).inMilliseconds / 1000;
    return secs <= 0 ? 0 : doneBytes / secs;
  }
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
