import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';

/// 6 位数字配对码。
const int kPairingCodeLength = 6;

/// 配对码的有效时间。过期后自动换一个新码。
const Duration kPairingCodeTtl = Duration(minutes: 2);

/// 连续失败多少次后暂停接受配对请求。
const int kPairingMaxFailures = 5;

/// 暂停接受配对请求的时长。
const Duration kPairingLockout = Duration(seconds: 60);

final Random _rng = Random.secure();

/// 生成一个新的 6 位配对码（允许前导 0）。
String newPairingCode() {
  final v = _rng.nextInt(1000000);
  return v.toString().padLeft(kPairingCodeLength, '0');
}

/// 用配对码对一段文本做 HMAC-SHA256，结果为 base64url。
/// 配对码本身不会出现在网络上：双方只交换 HMAC 结果，且每次都带随机 nonce。
String pairMac(String code, String tag) {
  final mac = Hmac(sha256, utf8.encode(code)).convert(utf8.encode(tag));
  return base64Url.encode(mac.bytes);
}

/// 恒定时间比较，避免通过比较耗时推断结果。
bool constantTimeEquals(String a, String b) {
  if (a.length != b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.codeUnitAt(i) ^ b.codeUnitAt(i);
  }
  return diff == 0;
}

/// 生成随机 nonce（16 字节，base64url）。
String newNonce() {
  final bytes = List<int>.generate(16, (_) => _rng.nextInt(256));
  return base64Url.encode(bytes);
}

/// 配对码输入是否合法（6 位数字）。
bool isValidPairingCode(String s) => RegExp(r'^\d{6}$').hasMatch(s);

/// 记录配对失败次数；失败过多时临时锁定，防止在局域网内暴力尝试。
class PairingGuard {
  int _failures = 0;
  DateTime? _lockedUntil;

  bool get locked {
    final until = _lockedUntil;
    if (until == null) return false;
    if (DateTime.now().isAfter(until)) {
      _lockedUntil = null;
      _failures = 0;
      return false;
    }
    return true;
  }

  void recordFailure() {
    _failures++;
    if (_failures >= kPairingMaxFailures) {
      _lockedUntil = DateTime.now().add(kPairingLockout);
    }
  }

  void recordSuccess() {
    _failures = 0;
    _lockedUntil = null;
  }
}
