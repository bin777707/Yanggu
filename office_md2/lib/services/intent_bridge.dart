import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Lightweight payload received from Android `ACTION_VIEW` ("Open with") intents.
class IncomingIntentFile {
  final String name;
  final Uint8List bytes;

  const IncomingIntentFile({required this.name, required this.bytes});
}

/// Bridges `MainActivity.kt` MethodChannel to Flutter without third-party plugins.
class IntentBridge {
  IntentBridge._();

  static const _channel = MethodChannel('com.yanggu.office/intent');

  static Future<IncomingIntentFile?> consumeInitialFile() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return null;
    try {
      final result = await _channel.invokeMapMethod<String, dynamic>('consumeInitialFile');
      return _parse(result);
    } on PlatformException {
      return null;
    } on MissingPluginException {
      return null;
    }
  }

  static void listenLiveFiles(ValueChanged<IncomingIntentFile> onFile) {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'onOpenFile' && call.arguments is Map) {
        final parsed = _parse(Map<String, dynamic>.from(call.arguments as Map));
        if (parsed != null) onFile(parsed);
      }
    });
  }

  static IncomingIntentFile? _parse(Map<String, dynamic>? map) {
    if (map == null) return null;
    final name = map['name'];
    final bytes = map['bytes'];
    if (name is String && bytes is Uint8List && bytes.isNotEmpty) {
      return IncomingIntentFile(name: name, bytes: bytes);
    }
    return null;
  }
}
