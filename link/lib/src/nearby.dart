import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:permission_handler/permission_handler.dart';

/// 近场能力的 Dart 侧桥接：BLE 近场发现、本地热点、加入热点。仅 Android 可用。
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

  static Future<bool> requestHotspotPermissions() async {
    if (!supported) return false;
    final statuses = await [Permission.location, Permission.nearbyWifiDevices].request();
    return statuses.values.every((s) => s.isGranted || s.isLimited);
  }

  static Future<bool> requestCameraPermission() async {
    if (!(Platform.isAndroid || Platform.isIOS)) return false;
    final status = await Permission.camera.request();
    return status.isGranted;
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

  /// 开启本地热点，返回 ssid 与密码。失败时抛出 StateError，携带可显示的原因。
  static Future<({String ssid, String password})> startHotspot() async {
    if (!await requestHotspotPermissions()) {
      throw StateError('需要定位和附近设备权限才能开启热点');
    }
    try {
      final raw = await _method.invokeMapMethod<String, dynamic>('startHotspot');
      final ssid = raw?['ssid'] as String?;
      final password = raw?['password'] as String?;
      if (ssid == null || password == null) {
        throw StateError('热点已开启，但系统没有返回名称或密码');
      }
      return (ssid: ssid, password: password);
    } on PlatformException catch (e) {
      throw StateError(e.message ?? '热点启动失败');
    }
  }

  static Future<void> stopHotspot() async {
    if (!supported) return;
    try {
      await _method.invokeMethod<void>('stopHotspot');
    } catch (_) {}
  }

  /// 加入对方的热点。成功连接并绑定网络后返回 true。
  static Future<bool> joinHotspot(String ssid, String password) async {
    if (!supported) return false;
    if (!await requestHotspotPermissions()) return false;
    try {
      return await _method.invokeMethod<bool>('joinHotspot', {
            'ssid': ssid,
            'password': password,
          }) ??
          false;
    } catch (_) {
      return false;
    }
  }

  static Future<void> leaveHotspot() async {
    if (!supported) return;
    try {
      await _method.invokeMethod<void>('leaveHotspot');
    } catch (_) {}
  }
}
