import 'package:flutter_test/flutter_test.dart';
import 'package:link/src/engine.dart';
import 'package:link/src/model.dart';

ChatMessage _msg({
  required String type,
  required bool outgoing,
  required String senderId,
  required String targetId,
}) {
  return ChatMessage(
    id: 'm-$type-$outgoing',
    conv: 'peer:10.0.0.2',
    senderId: senderId,
    senderName: 'x',
    targetId: targetId,
    type: type,
    createdAt: DateTime(2026, 12, 25),
    outgoing: outgoing,
  );
}

void main() {
  const me = 'me-id';
  const peer = 'peer-id';

  test('手动同步包含文字与文件消息（只同步消息本身）', () {
    expect(isChatWithPeer(_msg(type: 'text', outgoing: true, senderId: me, targetId: peer), peer), isTrue);
    expect(isChatWithPeer(_msg(type: 'file', outgoing: true, senderId: me, targetId: peer), peer), isTrue);
    expect(isChatWithPeer(_msg(type: 'file', outgoing: false, senderId: peer, targetId: me), peer), isTrue);
  });

  test('与其他设备的私聊不参与核对', () {
    expect(isChatWithPeer(_msg(type: 'text', outgoing: false, senderId: 'other', targetId: me), peer), isFalse);
  });
}
