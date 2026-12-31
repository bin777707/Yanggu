import 'package:flutter_test/flutter_test.dart';
import 'package:link/src/netinfo.dart';
import 'package:link/src/pairing.dart';

void main() {
  test('配对码为 6 位数字', () {
    for (var i = 0; i < 200; i++) {
      expect(isValidPairingCode(newPairingCode()), isTrue);
    }
    expect(isValidPairingCode('12345'), isFalse);
    expect(isValidPairingCode('12a456'), isFalse);
  });

  test('HMAC 双方一致，换码或换 nonce 则不一致', () {
    final mine = pairMac('123456', 'pair:nonceA:id1');
    expect(constantTimeEquals(mine, pairMac('123456', 'pair:nonceA:id1')), isTrue);
    expect(constantTimeEquals(mine, pairMac('654321', 'pair:nonceA:id1')), isFalse);
    expect(constantTimeEquals(mine, pairMac('123456', 'pair:nonceB:id1')), isFalse);
  });

  test('失败次数过多后锁定', () {
    final g = PairingGuard();
    for (var i = 0; i < kPairingMaxFailures - 1; i++) {
      g.recordFailure();
    }
    expect(g.locked, isFalse);
    g.recordFailure();
    expect(g.locked, isTrue);
    g.recordSuccess();
    expect(g.locked, isFalse);
  });

  test('IPv4 与网段计算', () {
    expect(ipToInt('192.168.1.23'), (192 << 24) | (168 << 16) | (1 << 8) | 23);
    expect(ipToInt('256.1.1.1'), isNull);
    const nic = LocalNic(name: 'wlan0', ip: '192.168.1.23', prefix: 24, physical: true);
    expect(nic.broadcast, '192.168.1.255');
    expect(nic.network, '192.168.1.0');
    expect(sameSubnet('192.168.1.5', '192.168.1.200', 24), isTrue);
    expect(sameSubnet('192.168.2.5', '192.168.1.200', 24), isFalse);
    expect(sameSubnet('10.10.14.2', '192.168.1.200', 24), isFalse);
  });

  test('扫描地址不包含网络号、广播地址和本机', () {
    const nic = LocalNic(name: 'wlan0', ip: '192.168.1.23', prefix: 24, physical: true);
    final hosts = hostsToScan(nic);
    expect(hosts.length, 253);
    expect(hosts.contains('192.168.1.0'), isFalse);
    expect(hosts.contains('192.168.1.255'), isFalse);
    expect(hosts.contains('192.168.1.23'), isFalse);
  });

  test('/22 网段最多扫描约 1024 个地址', () {
    const nic = LocalNic(name: 'wlan0', ip: '10.0.1.9', prefix: 22, physical: true);
    final hosts = hostsToScan(nic);
    expect(hosts.length, lessThanOrEqualTo(1024));
    expect(hosts.every((h) => sameSubnet(h, '10.0.1.9', 22)), isTrue);
  });
}
