import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:permission_handler/permission_handler.dart';

/// 近场能力的 Dart 侧桥接：BLE 近场发现（仅交换地址线索）。仅 Android 可用。
class NearbyBridge {
  NearbyBridge._();

  static const MethodChannel _method = MethodChannel('link/nearby');
  static const EventChannel _events = EventChannel('link/nearby/events');

  static bool get supported => Platform.isAndroid;

  /// BLE 扫描到的设备地址（{ip, port}）。
  static Stream<Map<dynamic, dynamic>> bleEvents() {
    return _events.receiveBroadcastStream().where((e) => e is Map).cast<Map<dynamic, dynamic>>();
  }

  static Future<bool> requestBlePermissions() async {
    if (!supported) return false;
    final statuses = await [
      Permission.bluetoothScan,
      Permission.bluetoothAdvertise,
      Permission.location,
    ].request();
    return statuses.values.every((s) => s.isGranted || s.isLimited);
  }

  static Future<bool> startBle(String ip, int port) async {
    if (!supported) return false;
    try {
      return await _method.invokeMethod<bool>('startBle', {'ip': ip, 'port': port}) ?? false;
    } catch (_) {
      return false;
    }
  }

  static Future<void> stopBle() async {
    if (!supported) return;
    try {
      await _method.invokeMethod<void>('stopBle');
    } catch (_) {}
  }
}
