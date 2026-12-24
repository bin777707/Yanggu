import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

import '../models/office_document.dart';
import '../models/slide_deck.dart';
import 'engine_bridge.dart';
import 'ooxml_parser.dart';

/// Local-first document store.
/// Replaces the legacy proprietary Qing/KSO cloud sync, push & ad persistence stack.
class DocumentRepository extends ChangeNotifier {
  static const _storageKey = 'office_md2_documents_v1';
  static const _themeKey = 'office_md2_theme_mode';
  static const _viewModeKey = 'office_md2_grid_view';
  static const _sortModeKey = 'office_md2_sort_mode';
  static const _fontSizeKey = 'office_md2_editor_font_size';
  static const _engineModeKey = 'office_md2_engine_open_mode';
  static const _preferredEngineKey = 'office_md2_preferred_engine_pkg';

  final _uuid = const Uuid();
  SharedPreferences? _prefs;
  List<OfficeDocument> _docs = [];
  bool _initialized = false;

  bool isDarkMode = false;
  bool isGridView = false;
  DocSortMode sortMode = DocSortMode.recentDesc;
  double editorFontSize = 15.5;
  EngineOpenMode engineOpenMode = EngineOpenMode.preferOriginal;
  String preferredEnginePackage = ''; // empty = auto-select newest (cn.wps.moffice_eng)

  bool get initialized => _initialized;
  List<OfficeDocument> get documents => List.unmodifiable(_docs);

  int get totalStorageBytes => _docs.fold<int>(0, (sum, d) => sum + d.sizeBytes);

  List<String> get folders {
    final set = <String>{'我的文档', '工作', '学习', '导入'};
    for (final d in _docs) {
      if (d.folder.trim().isNotEmpty) set.add(d.folder);
    }
    return set.toList();
  }

  Future<void> init() async {
    if (_initialized) return;
    _prefs = await SharedPreferences.getInstance();
    isDarkMode = _prefs?.getBool(_themeKey) ?? false;
    isGridView = _prefs?.getBool(_viewModeKey) ?? false;
    final sortIdx = _prefs?.getInt(_sortModeKey) ?? 0;
    sortMode = DocSortMode.values[sortIdx.clamp(0, DocSortMode.values.length - 1)];
    editorFontSize = _prefs?.getDouble(_fontSizeKey) ?? 15.5;
    final engIdx = _prefs?.getInt(_engineModeKey) ?? 0;
    engineOpenMode = EngineOpenMode.values[engIdx.clamp(0, EngineOpenMode.values.length - 1)];
    preferredEnginePackage = _prefs?.getString(_preferredEngineKey) ?? '';

    final raw = _prefs?.getString(_storageKey);
    if (raw != null && raw.isNotEmpty) {
      try {
        final decoded = jsonDecode(raw) as List;
        _docs = decoded
            .whereType<Map>()
            .map((m) => OfficeDocument.fromJson(Map<String, dynamic>.from(m)))
            .toList();
      } catch (_) {
        _docs = _seedStarterWorkspace();
      }
    } else {
      _docs = _seedStarterWorkspace();
      await _persistDocs();
    }

    _initialized = true;
    notifyListeners();
  }

  List<OfficeDocument> _seedStarterWorkspace() {
    final now = DateTime.now();
    final sampleSlides = SlideDeck([
      SlideItem(
        id: 's1',
        title: 'Office MD2 重构概览',
        body: '• 移除 4,059 个废弃 SDK 与广告推送类\n• 剔除 24.5 MB 内置旧字体与付费模板商店\n• 全面转向 Flutter + Material Design 2 极简架构',
        notes: '本演示文稿展示从 11.4.1.12 精简重构后的核心能力。',
        accentHex: 0xFFE34C3E,
      ),
      SlideItem(
        id: 's2',
        title: '图标设计：回归 10.3.3 经典',
        body: '• 去除 11.4 粉红渐变底与 Pro 角标\n• 保留折纸 W 丝带识别度，适配 MD2 简洁留白\n• 统一 48dp 文档图标体系与 Android 13 单色图标',
        notes: '配色主色提取自 10.3.3 public_icon.png (#E34C3E)。',
        accentHex: 0xFF4285F4,
      ),
      SlideItem(
        id: 's3',
        title: '本地优先 · 零打扰',
        body: '• 单 Activity 极简清单，无后台推送常驻\n• 文档、表格、演示、笔记、PDF、扫描全覆盖\n• 支持导入 .docx / .xlsx / .pptx / .csv / .pdf',
        notes: '所有数据保存在本地应用沙盒中。',
        accentHex: 0xFF0F9D58,
      ),
    ]).toJsonString();

    const sampleDoc = '''# Office MD2 使用指南

欢迎使用重构后的极简 Office 工作区。我们保留了原 11.4.1.12 版本中真正高频实用的文档核心能力，彻底剔除了广告、推送、积分墙、会员商城与过期第三方 SDK。

## 核心模块

- **文档（Writer）**：支持 Markdown / 纯文本编辑、实时预览、字数统计与 PDF 导出
- **表格（Sheet）**：支持交互式单元格编辑、常用公式（SUM / AVG / MIN / MAX / COUNT）与 CSV 互导
- **演示（Slides）**：支持幻灯片卡片编辑、演讲者备注、主题色切换与全屏放映
- **PDF & 扫描**：支持多图合成 PDF 与本地文档导出
- **笔记（Note）**：轻量随手记，本地即时保存
''';

    const sampleCsv = '''模块,原版本状态,重构后状态,缩减比例
广告/推送/统计,468 类,已彻底移除,100
付费/会员/商城,443 类,已彻底移除,100
过期社交/语音SDK,1608 类,已彻底移除,100
废弃 Support/HTTP,1540 类,已替换为现代包,100
核心文档引擎,保留并重写,Flutter MD2 纯净版,0
总计（可剔除项）,=SUM(B2:B5),-,''';

    return [
      OfficeDocument(
        id: _uuid.v4(),
        title: 'Office MD2 使用指南',
        type: OfficeDocType.writer,
        extension: 'md',
        folder: '我的文档',
        content: sampleDoc,
        sizeBytes: utf8.encode(sampleDoc).length,
        createdAt: now.subtract(const Duration(hours: 2)),
        updatedAt: now.subtract(const Duration(minutes: 12)),
        isStarred: true,
      ),
      OfficeDocument(
        id: _uuid.v4(),
        title: '重构精简对比表',
        type: OfficeDocType.spreadsheet,
        extension: 'csv',
        folder: '工作',
        content: sampleCsv,
        sizeBytes: utf8.encode(sampleCsv).length,
        createdAt: now.subtract(const Duration(days: 1)),
        updatedAt: now.subtract(const Duration(hours: 3)),
        isStarred: true,
      ),
      OfficeDocument(
        id: _uuid.v4(),
        title: 'Office MD2 重构汇报',
        type: OfficeDocType.presentation,
        extension: 'slides.json',
        folder: '工作',
        content: sampleSlides,
        sizeBytes: utf8.encode(sampleSlides).length,
        createdAt: now.subtract(const Duration(days: 2)),
        updatedAt: now.subtract(const Duration(hours: 8)),
      ),
      OfficeDocument(
        id: _uuid.v4(),
        title: '会议速记模板',
        type: OfficeDocType.note,
        extension: 'note.md',
        folder: '学习',
        content: '## 会议主题\n\n- 日期：\n- 参会人：\n\n## 待办事项\n- [ ] 整理文档结构\n- [ ] 确认下周里程碑\n',
        sizeBytes: 128,
        createdAt: now.subtract(const Duration(days: 3)),
        updatedAt: now.subtract(const Duration(days: 1)),
      ),
      OfficeDocument(
        id: _uuid.v4(),
        title: '更新记录',
        type: OfficeDocType.text,
        extension: 'txt',
        folder: '我的文档',
        content: 'v1.0.0 - Flutter MD2 refactor completed.\nIcon redesigned from Office 10.3.3 reference.\n',
        sizeBytes: 86,
        createdAt: now.subtract(const Duration(days: 4)),
        updatedAt: now.subtract(const Duration(days: 2)),
      ),
    ];
  }

  List<OfficeDocument> query({
    String search = '',
    OfficeDocType? typeFilter,
    String? folderFilter,
    bool starredOnly = false,
  }) {
    final q = search.trim().toLowerCase();
    final filtered = _docs.where((d) {
      if (typeFilter != null && d.type != typeFilter) return false;
      if (folderFilter != null && d.folder != folderFilter) return false;
      if (starredOnly && !d.isStarred) return false;
      if (q.isNotEmpty) {
        final inTitle = d.title.toLowerCase().contains(q);
        final inExt = d.extension.toLowerCase().contains(q);
        final inContent = d.content.toLowerCase().contains(q);
        if (!inTitle && !inExt && !inContent) return false;
      }
      return true;
    }).toList();

    switch (sortMode) {
      case DocSortMode.recentDesc:
        filtered.sort((a, b) => b.updatedAt.compareTo(a.updatedAt));
        break;
      case DocSortMode.nameAsc:
        filtered.sort((a, b) => a.title.toLowerCase().compareTo(b.title.toLowerCase()));
        break;
      case DocSortMode.sizeDesc:
        filtered.sort((a, b) => b.sizeBytes.compareTo(a.sizeBytes));
        break;
      case DocSortMode.typeGroup:
        filtered.sort((a, b) {
          final tc = a.type.index.compareTo(b.type.index);
          return tc != 0 ? tc : b.updatedAt.compareTo(a.updatedAt);
        });
        break;
    }
    return filtered;
  }

  Future<OfficeDocument> createDocument({
    required String title,
    required OfficeDocType type,
    String folder = '我的文档',
    String? initialContent,
  }) async {
    final now = DateTime.now();
    final content = initialContent ?? _defaultTemplateFor(type, title);
    final doc = OfficeDocument(
      id: _uuid.v4(),
      title: title.trim().isEmpty ? '未命名${type.label}' : title.trim(),
      type: type,
      extension: type.defaultExtension,
      folder: folder,
      content: content,
      sizeBytes: utf8.encode(content).length,
      createdAt: now,
      updatedAt: now,
    );
    _docs.insert(0, doc);
    await _persistDocs();
    notifyListeners();
    return doc;
  }

  String _defaultTemplateFor(OfficeDocType type, String title) {
    switch (type) {
      case OfficeDocType.writer:
        return '# $title\n\n在此开始输入内容...\n';
      case OfficeDocType.spreadsheet:
        return '项目,数量,单价,小计\n示例A,2,100,=B2*C2\n示例B,3,80,=B3*C3\n合计,,,=SUM(D2:D3)\n';
      case OfficeDocType.presentation:
        return SlideDeck([
          SlideItem(id: _uuid.v4(), title: title, body: '• 副标题或核心结论'),
        ]).toJsonString();
      case OfficeDocType.note:
        return '## $title\n\n- 待办 1\n- 待办 2\n';
      case OfficeDocType.text:
        return '';
      case OfficeDocType.pdf:
        return '';
    }
  }

  Future<OfficeDocument> saveContent(String id, String content) async {
    final idx = _docs.indexWhere((d) => d.id == id);
    if (idx == -1) throw StateError('Document not found: $id');
    final updated = _docs[idx].copyWith(
      content: content,
      sizeBytes: utf8.encode(content).length,
      updatedAt: DateTime.now(),
    );
    _docs[idx] = updated;
    await _persistDocs();
    notifyListeners();
    return updated;
  }

  Future<void> renameDocument(String id, String newTitle) async {
    final idx = _docs.indexWhere((d) => d.id == id);
    if (idx == -1 || newTitle.trim().isEmpty) return;
    _docs[idx] = _docs[idx].copyWith(
      title: newTitle.trim(),
      updatedAt: DateTime.now(),
    );
    await _persistDocs();
    notifyListeners();
  }

  Future<void> toggleStar(String id) async {
    final idx = _docs.indexWhere((d) => d.id == id);
    if (idx == -1) return;
    _docs[idx] = _docs[idx].copyWith(isStarred: !_docs[idx].isStarred);
    await _persistDocs();
    notifyListeners();
  }

  Future<void> deleteDocument(String id) async {
    final doc = _docs.where((d) => d.id == id).firstOrNull;
    if (doc?.localPath != null) {
      final f = File(doc!.localPath!);
      if (await f.exists()) await f.delete();
    }
    _docs.removeWhere((d) => d.id == id);
    await _persistDocs();
    notifyListeners();
  }

  /// Imports a local file picked by the user into the workspace.
  Future<OfficeDocument> importLocalBytes({
    required String fileName,
    required Uint8List bytes,
  }) async {
    final dot = fileName.lastIndexOf('.');
    final title = dot > 0 ? fileName.substring(0, dot) : fileName;
    final ext = dot > 0 ? fileName.substring(dot + 1) : 'txt';
    final type = OfficeDocTypeX.fromExtension(ext);
    final now = DateTime.now();

    final dir = await getApplicationDocumentsDirectory();
    final safeName = '${_uuid.v4()}.$ext';
    final savedFile = File('${dir.path}/$safeName');
    await savedFile.writeAsBytes(bytes);

    final extracted = type == OfficeDocType.pdf
        ? ''
        : OoxmlParser.extractContent(bytes, ext);

    final doc = OfficeDocument(
      id: _uuid.v4(),
      title: title,
      type: type,
      extension: ext.toLowerCase(),
      folder: '导入',
      content: extracted,
      localPath: savedFile.path,
      sizeBytes: bytes.length,
      createdAt: now,
      updatedAt: now,
      isImported: true,
    );
    _docs.insert(0, doc);
    await _persistDocs();
    notifyListeners();
    return doc;
  }

  Future<OfficeDocument> saveGeneratedPdf({
    required String title,
    required Uint8List pdfBytes,
  }) async {
    final dir = await getApplicationDocumentsDirectory();
    final path = '${dir.path}/${_uuid.v4()}.pdf';
    await File(path).writeAsBytes(pdfBytes);
    final now = DateTime.now();
    final doc = OfficeDocument(
      id: _uuid.v4(),
      title: title,
      type: OfficeDocType.pdf,
      extension: 'pdf',
      folder: '我的文档',
      localPath: path,
      sizeBytes: pdfBytes.length,
      createdAt: now,
      updatedAt: now,
    );
    _docs.insert(0, doc);
    await _persistDocs();
    notifyListeners();
    return doc;
  }

  Future<void> setDarkMode(bool value) async {
    isDarkMode = value;
    await _prefs?.setBool(_themeKey, value);
    notifyListeners();
  }

  Future<void> setGridView(bool value) async {
    isGridView = value;
    await _prefs?.setBool(_viewModeKey, value);
    notifyListeners();
  }

  Future<void> setSortMode(DocSortMode mode) async {
    sortMode = mode;
    await _prefs?.setInt(_sortModeKey, mode.index);
    notifyListeners();
  }

  Future<void> setEditorFontSize(double value) async {
    editorFontSize = value;
    await _prefs?.setDouble(_fontSizeKey, value);
    notifyListeners();
  }

  Future<void> setEngineOpenMode(EngineOpenMode mode) async {
    engineOpenMode = mode;
    await _prefs?.setInt(_engineModeKey, mode.index);
    notifyListeners();
  }

  Future<void> setPreferredEnginePackage(String pkg) async {
    preferredEnginePackage = pkg;
    await _prefs?.setString(_preferredEngineKey, pkg);
    notifyListeners();
  }

  /// Ensures the document has a real writable file on disk so it can be handed off
  /// verbatim to the original Office Pro (`com.kingsoft.moffice_pro`) engine.
  /// Imported files (`.xlsx`, `.xls`, `.docx`, `.doc`, `.pptx`, `.ppt`, `.pdf`) keep
  /// their original raw bytes completely untouched.
  Future<String> ensureLocalFilePath(OfficeDocument doc) async {
    if (doc.localPath != null && doc.localPath!.isNotEmpty) {
      final existing = File(doc.localPath!);
      if (await existing.exists()) {
        return existing.path;
      }
    }
    final dir = await getApplicationDocumentsDirectory();
    final safeExt = doc.extension.isEmpty ? doc.type.defaultExtension : doc.extension;
    final target = File('${dir.path}/${doc.id}.$safeExt');
    await target.writeAsBytes(utf8.encode(doc.content));

    final idx = _docs.indexWhere((d) => d.id == doc.id);
    if (idx != -1) {
      _docs[idx] = _docs[idx].copyWith(localPath: target.path);
      await _persistDocs();
      notifyListeners();
    }
    return target.path;
  }

  /// Refreshes document metadata and preview text when the original engine broadcasts
  /// `cn.wps.moffice.file.save` after saving edits.
  Future<void> syncSavedFileFromEngine(String? savedPath) async {
    if (savedPath == null || savedPath.isEmpty) return;
    final idx = _docs.indexWhere((d) => d.localPath == savedPath);
    if (idx == -1) return;
    final file = File(savedPath);
    if (!await file.exists()) return;
    try {
      final bytes = await file.readAsBytes();
      final current = _docs[idx];
      final refreshed = current.type == OfficeDocType.pdf
          ? current.content
          : OoxmlParser.extractContent(bytes, current.extension);
      _docs[idx] = current.copyWith(
        content: refreshed.isNotEmpty ? refreshed : current.content,
        sizeBytes: bytes.length,
        updatedAt: DateTime.now(),
      );
      await _persistDocs();
      notifyListeners();
    } catch (_) {
      // Ignore transient read errors during save flush
    }
  }

  Future<void> _persistDocs() async {
    final encoded = jsonEncode(_docs.map((d) => d.toJson()).toList());
    await _prefs?.setString(_storageKey, encoded);
  }
}
