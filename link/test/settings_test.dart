import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:link/src/model.dart';
import 'package:link/src/netinfo.dart';
import 'package:link/src/settings.dart';

void main() {
  test('新增的连接设置能完整保存并读回', () {
    final fallback = LinkSettings(deviceId: 'd', alias: 'a', saveDir: '/tmp');
    final s = LinkSettings(
      deviceId: 'd',
      alias: 'a',
      saveDir: '/tmp',
      protocolOrder: [kProtoLanChat, kProtoLink],
      vpnCompat: false,
      extraSubnets: ['10.1.2.0/24'],
      savedPeers: ['192.168.1.5:53320'],
      preferredProtocols: {'192.168.1.5': kProtoLocalSend},
    );
    final back = LinkSettings.fromJson(
      jsonDecode(jsonEncode(s.toJson())) as Map<String, dynamic>,
      fallback,
    );
    // LanChat 已并入 Link：旧配置中的 lanchat 折叠为 link，不再重复出现。
    expect(back.protocolOrder, [kProtoLink, kProtoLocalSend]);
    expect(back.vpnCompat, isFalse);
    expect(back.extraSubnets, ['10.1.2.0/24']);
    expect(back.savedPeers, ['192.168.1.5:53320']);
    expect(back.preferredProtocols, {'192.168.1.5': kProtoLocalSend});
  });

  test('旧版设置文件缺少新字段时使用默认值', () {
    final fallback = LinkSettings(deviceId: 'd', alias: 'a', saveDir: '/tmp');
    final back = LinkSettings.fromJson({'deviceId': 'x'}, fallback);
    expect(back.protocolOrder, kDefaultProtocolOrder);
    expect(back.vpnCompat, isTrue);
    expect(back.extraSubnets, isEmpty);
    expect(back.savedPeers, isEmpty);
    expect(back.preferredProtocols, isEmpty);
  });

  test('默认协议顺序为 Link、LocalSend', () {
    expect(kDefaultProtocolOrder, [kProtoLink, kProtoLocalSend]);
  });

  test('CIDR 解析：合法网段通过，过大或格式错误被拒绝', () {
    final ok = parseCidr('10.147.17.0/24');
    expect(ok, isNotNull);
    expect(ok!.prefix, 24);
    expect(parseCidr('10.0.0.0/8'), isNull);
    expect(parseCidr('1.2.3.4/33'), isNull);
    expect(parseCidr('abc'), isNull);
  });
}
