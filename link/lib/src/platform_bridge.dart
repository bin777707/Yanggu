import 'dart:io';

import 'package:flutter/services.dart';

/// 平台相关能力。Android 默认会过滤组播包，需要持有 WifiManager.MulticastLock 才能收到发现报文。
class PlatformBridge {
  PlatformBridge._();

  static const MethodChannel _channel = MethodChannel('link/platform');

  static Future<void> acquireMulticastLock() => _invoke('acquireMulticastLock');

  static Future<void> releaseMulticastLock() => _invoke('releaseMulticastLock');

  static Future<void> _invoke(String method) async {
    if (!Platform.isAndroid) return;
    try {
      await _channel.invokeMethod<void>(method);
    } catch (_) {
      // 原生侧不可用时忽略，发现功能会退化到广播 / 子网探测。
    }
  }
}
