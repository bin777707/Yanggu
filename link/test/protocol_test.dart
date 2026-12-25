import 'package:flutter_test/flutter_test.dart';
import 'package:link/src/model.dart';
import 'package:link/src/net_utils.dart';

void main() {
  test('sanitizeFileName 去掉路径穿越与非法字符', () {
    expect(sanitizeFileName('../../etc/passwd'), 'passwd');
    expect(sanitizeFileName('C:\\Users\\a<b>.txt'), 'a_b_.txt');
    expect(sanitizeFileName(''), 'file');
    expect(sanitizeFileName('..'), 'file');
    expect(sanitizeFileName('照片 1.jpg'), '照片 1.jpg');
  });

  test('parseHostPort 解析 IP 与端口', () {
    expect(parseHostPort('192.168.1.23'), ('192.168.1.23', null));
    expect(parseHostPort(' 10.0.0.5:53320 '), ('10.0.0.5', 53320));
    expect(parseHostPort('256.1.1.1'), isNull);
    expect(parseHostPort('hello'), isNull);
    expect(parseHostPort('1.2.3.4:99999'), isNull);
  });

  test('subnetPrefix 取 /24 前缀', () {
    expect(subnetPrefix('192.168.31.8'), '192.168.31');
    expect(subnetPrefix('bad'), isNull);
  });

  test('ChatMessage 线路格式与 LanChat 一致', () {
    final msg = ChatMessage(
      id: 'abc',
      conv: kGroupId,
      senderId: 'dev1',
      senderName: '我的电脑',
      targetId: kGroupId,
      type: 'text',
      createdAt: DateTime.utc(2026, 12, 25),
      text: '你好',
    );
    final wire = msg.toWire();
    expect(wire['kind'], 'message');
    expect(wire['targetId'], 'group:lan');
    final back = ChatMessage.fromWire(wire, conv: kGroupId);
    expect(back.text, '你好');
    expect(back.senderName, '我的电脑');
  });

  test('randomId 长度正确', () {
    expect(randomId(8).length, 16);
    expect(randomId(8) == randomId(8), isFalse);
  });
}
