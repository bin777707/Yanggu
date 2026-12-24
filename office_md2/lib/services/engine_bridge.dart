import 'package:flutter/services.dart';

import '../models/office_document.dart';

/// How documents should be opened when the original Office Pro engine is installed.
enum EngineOpenMode {
  preferOriginal('优先使用原版引擎', 'Excel / Word / PPT / PDF 默认交给原版引擎，100% 保留原版操作与格式'),
  askEveryTime('每次打开询问', '每次点开文档时选择用原版引擎还是内置 MD2 轻编辑'),
  builtInOnly('仅用内置 MD2 轻编辑', '始终在本应用极简编辑器内打开，不跳转外部应用');

  final String label;
  final String description;
  const EngineOpenMode(this.label, this.description);
}

class EngineStatus {
  final bool installed;
  final String packageName;
  final String? versionName;

  const EngineStatus({
    required this.installed,
    this.packageName = 'com.kingsoft.moffice_pro',
    this.versionName,
  });

  static const notInstalled = EngineStatus(installed: false);
}

class EngineLaunchResult {
  final bool ok;
  final String? error;

  const EngineLaunchResult({required this.ok, this.error});
}

/// Bridge to the original Office Pro (`com.kingsoft.moffice_pro`) document engine
/// over `com.yanggu.office/engine`. Keeps our new Flutter MD2 UI while delegating
/// Excel / Word / PPT / PDF editing to the original engine when installed.
class EngineBridge {
  static const _channel = MethodChannel('com.yanggu.office/engine');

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
      return EngineStatus(
        installed: raw['installed'] == true,
        packageName: (raw['packageName'] as String?) ?? 'com.kingsoft.moffice_pro',
        versionName: raw['versionName'] as String?,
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
  }) async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'openWithOriginalEngine',
        {
          'path': path,
          'mimeType': mimeTypeForExtension(extension),
          'readOnly': readOnly,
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
      return const EngineLaunchResult(ok: false, error: '当前平台不支持原版引擎桥接');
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
