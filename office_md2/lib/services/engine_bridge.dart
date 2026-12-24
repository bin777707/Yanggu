import 'package:flutter/services.dart';

import '../models/office_document.dart';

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

/// Pure native engine bridge — zero crippled built-in editors.
/// Delegates 100% of document viewing/editing, PDF, scanning, and AI operations
/// to WPS Office v18.25.2 (`cn.wps.moffice_eng`, 64-bit arm64-v8a) with automatic
/// fallback to Office Pro v11.4.1.12 (`com.kingsoft.moffice_pro`) or Android chooser.
class EngineBridge {
  static const _channel = MethodChannel('com.yanggu.office/engine');
  static const v18Package = 'cn.wps.moffice_eng';
  static const v11Package = 'com.kingsoft.moffice_pro';

  /// Verified exported activity IDs from `office-oth/AndroidManifest.xml` (v18.25.2).
  static const supportedV18Tools = <String>{
    'new_doc',
    'all_docs',
    'scan',
    'scan_qr',
    'pdf_home',
    'pdf_edit',
    'pdf2word',
    'pdf_sign',
    'pdf_fill_form',
    'pdf_chat',
    'pdf_read_aloud',
    'pdf_tools',
    'doc_tools',
    'doc2pdf',
    'doc2pic',
    'doc2longpic',
    'img2pdf',
    'convert_pdf',
    'doc_summary',
    'ai_spellcheck',
    'ai_extract',
    'img_translate',
  };

  static bool supportsOriginalEngine(OfficeDocType type) {
    return type == OfficeDocType.spreadsheet ||
        type == OfficeDocType.writer ||
        type == OfficeDocType.presentation ||
        type == OfficeDocType.pdf ||
        type == OfficeDocType.text ||
        type == OfficeDocType.note;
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
      case 'wps':
        return 'application/vnd.ms-works';
      case 'et':
        return 'application/vnd.ms-excel';
      case 'dps':
        return 'application/vnd.ms-powerpoint';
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
