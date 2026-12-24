import 'package:flutter/services.dart';

import '../models/office_document.dart';

/// How documents should be opened when an original WPS / Office engine is installed.
enum EngineOpenMode {
  preferOriginal('优先使用原版引擎', 'Excel / Word / PPT / PDF 默认交给原版引擎，100% 保留原版操作与格式'),
  askEveryTime('每次打开询问', '每次点开文档时选择用原版引擎还是内置 MD2 轻编辑'),
  builtInOnly('仅用内置 MD2 轻编辑', '始终在本应用极简编辑器内打开，不跳转外部应用');

  final String label;
  final String description;
  const EngineOpenMode(this.label, this.description);
}

class InstalledEngine {
  final String packageName;
  final String versionName;
  final String displayName;
  final bool supportsV18Tools;

  const InstalledEngine({
    required this.packageName,
    required this.versionName,
    required this.displayName,
    required this.supportsV18Tools,
  });

  factory InstalledEngine.fromMap(Map<dynamic, dynamic> map) => InstalledEngine(
        packageName: (map['packageName'] as String?) ?? '',
        versionName: (map['versionName'] as String?) ?? 'unknown',
        displayName: (map['displayName'] as String?) ?? '',
        supportsV18Tools: map['supportsV18Tools'] == true,
      );
}

class EngineStatus {
  final bool installed;
  final String packageName;
  final String? versionName;
  final String? displayName;
  final bool supportsV18Tools;
  final List<InstalledEngine> availableEngines;

  const EngineStatus({
    required this.installed,
    this.packageName = 'cn.wps.moffice_eng',
    this.versionName,
    this.displayName,
    this.supportsV18Tools = false,
    this.availableEngines = const [],
  });

  static const notInstalled = EngineStatus(installed: false);
}

class EngineLaunchResult {
  final bool ok;
  final String? error;
  final String? packageName;

  const EngineLaunchResult({required this.ok, this.error, this.packageName});
}

/// Multi-engine bridge preferring the newer 64-bit WPS v18.25.2 (`cn.wps.moffice_eng`)
/// engine with full fallback to legacy Office Pro v11.4.1.12 (`com.kingsoft.moffice_pro`).
class EngineBridge {
  static const _channel = MethodChannel('com.yanggu.office/engine');
  static const v18Package = 'cn.wps.moffice_eng';
  static const v11Package = 'com.kingsoft.moffice_pro';

  static bool supportsOriginalEngine(OfficeDocType type) {
    return type == OfficeDocType.spreadsheet ||
        type == OfficeDocType.writer ||
        type == OfficeDocType.presentation ||
        type == OfficeDocType.pdf;
  }

  static String mimeTypeForExtension(String ext) {
    switch (ext.toLowerCase().replaceAll('.', '')) {
      case 'xlsx':
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      case 'xls':
        return 'application/vnd.ms-excel';
      case 'xlsm':
        return 'application/vnd.ms-excel.sheet.macroEnabled.12';
      case 'csv':
        return 'text/csv';
      case 'docx':
        return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      case 'doc':
        return 'application/msword';
      case 'pptx':
        return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      case 'ppt':
        return 'application/vnd.ms-powerpoint';
      case 'pdf':
        return 'application/pdf';
      case 'md':
        return 'text/markdown';
      case 'txt':
      case 'log':
      default:
        return 'text/plain';
    }
  }

  static Future<EngineStatus> getStatus() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('getEngineStatus');
      if (raw == null) return EngineStatus.notInstalled;
      final list = (raw['availableEngines'] as List?)
              ?.whereType<Map>()
              .map(InstalledEngine.fromMap)
              .toList() ??
          const <InstalledEngine>[];
      return EngineStatus(
        installed: raw['installed'] == true,
        packageName: (raw['packageName'] as String?) ?? v18Package,
        versionName: raw['versionName'] as String?,
        displayName: raw['displayName'] as String?,
        supportsV18Tools: raw['supportsV18Tools'] == true,
        availableEngines: list,
      );
    } on PlatformException {
      return EngineStatus.notInstalled;
    } on MissingPluginException {
      return EngineStatus.notInstalled;
    }
  }

  static Future<EngineLaunchResult> openWithOriginalEngine({
    required String path,
    required String extension,
    bool readOnly = false,
    String? preferredPackage,
  }) async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'openWithOriginalEngine',
        {
          'path': path,
          'mimeType': mimeTypeForExtension(extension),
          'readOnly': readOnly,
          if (preferredPackage != null && preferredPackage.isNotEmpty)
            'preferredPackage': preferredPackage,
        },
      );
      if (raw == null) return const EngineLaunchResult(ok: false, error: '无返回结果');
      return EngineLaunchResult(
        ok: raw['ok'] == true,
        error: raw['error'] as String?,
        packageName: raw['packageName'] as String?,
      );
    } on PlatformException catch (e) {
      return EngineLaunchResult(ok: false, error: e.message);
    } on MissingPluginException {
      return const EngineLaunchResult(ok: false, error: '当前平台不支持原版引擎桥接');
    }
  }

  static Future<EngineLaunchResult> launchEngineTool({
    required String toolId,
    String? path,
    String? extension,
  }) async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'launchEngineTool',
        {
          'toolId': toolId,
          if (path != null) 'path': path,
          if (extension != null) 'mimeType': mimeTypeForExtension(extension),
        },
      );
      if (raw == null) return const EngineLaunchResult(ok: false, error: '无返回结果');
      return EngineLaunchResult(
        ok: raw['ok'] == true,
        error: raw['error'] as String?,
      );
    } on PlatformException catch (e) {
      return EngineLaunchResult(ok: false, error: e.message);
    } on MissingPluginException {
      return const EngineLaunchResult(ok: false, error: '当前平台不支持新版引擎工具调用');
    }
  }

  static Future<EngineLaunchResult> openSystemChooser({
    required String path,
    required String extension,
  }) async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'openSystemChooser',
        {
          'path': path,
          'mimeType': mimeTypeForExtension(extension),
        },
      );
      if (raw == null) return const EngineLaunchResult(ok: false, error: '无返回结果');
      return EngineLaunchResult(
        ok: raw['ok'] == true,
        error: raw['error'] as String?,
      );
    } on PlatformException catch (e) {
      return EngineLaunchResult(ok: false, error: e.message);
    } on MissingPluginException {
      return const EngineLaunchResult(ok: false, error: '当前平台不支持系统打开方式');
    }
  }

  static void listenEngineEvents({
    void Function(String? path)? onSaved,
    void Function(String? path)? onClosed,
  }) {
    _channel.setMethodCallHandler((call) async {
      final map = call.arguments as Map?;
      final path = map?['path'] as String?;
      if (call.method == 'onEngineFileSaved') {
        onSaved?.call(path);
      } else if (call.method == 'onEngineFileClosed') {
        onClosed?.call(path);
      }
    });
  }
}
