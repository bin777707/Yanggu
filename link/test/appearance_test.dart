import 'package:flutter_test/flutter_test.dart';
import 'package:link/src/platform_appearance.dart';
import 'package:link/src/settings.dart';

LinkSettings _settings(String themeMode) =>
    LinkSettings(deviceId: 'd', alias: 'a', saveDir: '/tmp', themeMode: themeMode);

void main() {
  group('effectiveDark', () {
    test('手动选择深色时图标与启动底色用深色', () {
      expect(effectiveDark(_settings('dark')), isTrue);
    });

    test('手动选择浅色时用浅色，与系统无关', () {
      expect(effectiveDark(_settings('light')), isFalse);
    });
  });
}
