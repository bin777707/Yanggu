import 'package:flutter_test/flutter_test.dart';
import 'package:link/src/qr_payload.dart';

void main() {
  test('配对二维码往返一致', () {
    final raw = linkPairPayload(code: '123456', addrs: ['192.168.1.5', '10.0.0.8'], port: 53320);
    final p = parseLinkPairPayload(raw);
    expect(p, isNotNull);
    expect(p!.code, '123456');
    expect(p.addrs, ['192.168.1.5', '10.0.0.8']);
    expect(p.port, 53320);
  });

  test('配对码必须是六位数字', () {
    expect(parseLinkPairPayload('link://pair?c=12345&a=1.2.3.4&p=53320'), isNull);
    expect(parseLinkPairPayload('link://pair?c=abcdef&a=1.2.3.4&p=53320'), isNull);
    expect(parseLinkPairPayload('https://example.com'), isNull);
  });

  test('没有地址时仍可解析，端口缺省为 Link 端口', () {
    final p = parseLinkPairPayload('link://pair?c=000001');
    expect(p, isNotNull);
    expect(p!.addrs, isEmpty);
    expect(p.port, 53320);
  });

  test('Wi-Fi 二维码往返，含特殊字符', () {
    final raw = wifiPayload(ssid: 'Link;Hot:spot', password: 'pa\\ss,"w');
    final w = parseWifiPayload(raw);
    expect(w, isNotNull);
    expect(w!.ssid, 'Link;Hot:spot');
    expect(w.password, 'pa\\ss,"w');
  });

  test('非 Wi-Fi 内容返回 null', () {
    expect(parseWifiPayload('link://pair?c=123456'), isNull);
    expect(parseWifiPayload('WIFI:T:WPA;P:x;;'), isNull);
  });
}
