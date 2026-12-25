import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

import 'model.dart';

class LinkSettings {
  LinkSettings({
    required this.deviceId,
    required this.alias,
    required this.saveDir,
    this.nativeEnabled = true,
    this.lanchatEnabled = true,
    this.scanEnabled = true,
  });

  /// 设备 ID：同时用于两种协议，只生成一次并持久化。
  final String deviceId;
  String alias;
  String saveDir;

  /// 引擎 A：Link 原生（组播 + HTTP）。
  bool nativeEnabled;

  /// 引擎 B：LanChat 兼容（广播 + TCP）。
  bool lanchatEnabled;

  /// 引擎 C：子网探测兜底。
  bool scanEnabled;

  Map<String, dynamic> toJson() => {
        'deviceId': deviceId,
        'alias': alias,
        'saveDir': saveDir,
        'nativeEnabled': nativeEnabled,
        'lanchatEnabled': lanchatEnabled,
        'scanEnabled': scanEnabled,
      };

  static LinkSettings fromJson(Map<String, dynamic> j, LinkSettings fallback) {
    return LinkSettings(
      deviceId: j['deviceId'] as String? ?? fallback.deviceId,
      alias: j['alias'] as String? ?? fallback.alias,
      saveDir: j['saveDir'] as String? ?? fallback.saveDir,
      nativeEnabled: j['nativeEnabled'] as bool? ?? fallback.nativeEnabled,
      lanchatEnabled: j['lanchatEnabled'] as bool? ?? fallback.lanchatEnabled,
      scanEnabled: j['scanEnabled'] as bool? ?? fallback.scanEnabled,
    );
  }
}

class LinkSettingsStore {
  LinkSettingsStore(this.file);

  final File file;

  static Future<LinkSettingsStore> open() async {
    final dir = await getApplicationSupportDirectory();
    await dir.create(recursive: true);
    return LinkSettingsStore(File('${dir.path}${Platform.pathSeparator}link_settings.json'));
  }

  static Future<String> defaultSaveDir() async {
    final sep = Platform.pathSeparator;
    if (Platform.isAndroid) {
      final ext = await getExternalStorageDirectory();
      final base = ext?.path ?? (await getApplicationDocumentsDirectory()).path;
      return '$base${sep}Link';
    }
    final downloads = await getDownloadsDirectory();
    final base = downloads?.path ?? (await getApplicationDocumentsDirectory()).path;
    return '$base${sep}Link';
  }

  static String _defaultAlias() {
    try {
      final host = Platform.localHostname;
      if (host.isNotEmpty) return host;
    } catch (_) {}
    return 'Link 设备';
  }

  Future<LinkSettings> load() async {
    final fallback = LinkSettings(
      deviceId: randomId(8),
      alias: _defaultAlias(),
      saveDir: await defaultSaveDir(),
    );
    try {
      if (await file.exists()) {
        final j = jsonDecode(await file.readAsString()) as Map<String, dynamic>;
        final loaded = LinkSettings.fromJson(j, fallback);
        await save(loaded);
        return loaded;
      }
    } catch (_) {
      // 配置损坏时回退到默认值。
    }
    await save(fallback);
    return fallback;
  }

  Future<void> save(LinkSettings s) async {
    try {
      await file.writeAsString(const JsonEncoder.withIndent('  ').convert(s.toJson()));
    } catch (_) {}
  }

  static String get deviceTypeLabel => Platform.isAndroid || Platform.isIOS ? 'phone' : 'desktop';
}
