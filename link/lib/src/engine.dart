import 'model.dart';
import 'pairing.dart';

/// 引擎回调给上层（控制器）的接口。
abstract class LinkHost {
  LinkIdentity get identity;

  /// 接收文件的保存目录。
  String get saveDir;

  void onDeviceSeen(Device device);

  void onDeviceGone(String protocol, String id);

  void onChatMessage(ChatMessage message, Device from);

  /// 收到文件发送请求时调用，返回用户是否接收。
  Future<bool> askAccept(IncomingOffer offer);

  void onTransferChanged(TransferRecord record);

  /// 当前有效的配对码；未开启配对时为 null。
  String? get pairingCode;

  /// 配对失败次数限流。
  PairingGuard get pairingGuard;

  /// 对方用配对码完成配对后调用，应把设备固定到列表中。
  void onPaired(Device device);
}

/// 一个“联通引擎”：负责发现设备，并通过某种协议收发消息与文件。
///
/// 发现与传输都由引擎自己完成；控制器根据设备的 protocol 字段选择引擎发送。
abstract class LinkEngine {
  /// 对应的设备协议（kProtoLink / kProtoLanChat）。
  String get protocol;

  /// 面向用户的引擎名称。
  String get label;

  /// 运行状态与错误信息，用于诊断页。
  List<String> get status;

  bool get running;

  Future<void> start(LinkHost host);

  Future<void> stop();

  Future<void> sendChat(Device to, ChatMessage message);

  /// 发送一组文件（同一设备）。引擎需更新每个 record 的状态与进度。
  Future<void> sendFiles(Device to, List<TransferRecord> records);

  /// 取消一条发送中的文件。默认只设置标记；引擎应覆盖此方法，
  /// 立即中断正在等待对方确认或正在上传的请求。
  void cancelTransfer(TransferRecord r) {
    r.cancelRequested = true;
  }
}
