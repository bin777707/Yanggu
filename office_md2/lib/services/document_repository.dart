import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

import '../models/office_document.dart';

/// Clean local-first document index & file store.
/// All real bytes are preserved verbatim on disk and handed directly to the
/// original WPS v18.25.2 / Office Pro v11.4.1.12 native engine.
/// Zero fake built-in lightweight editors or OOXML lossy parsers remain.
class DocumentRepository extends ChangeNotifier {
  static const _storageKey = 'office_md2_documents_v2';
  static const _themeKey = 'office_md2_theme_mode';
  static const _viewModeKey = 'office_md2_grid_view';
  static const _sortModeKey = 'office_md2_sort_mode';
  static const _preferredEngineKey = 'office_md2_preferred_engine_pkg';

  final _uuid = const Uuid();
  SharedPreferences? _prefs;
  List<OfficeDocument> _docs = [];
  bool _initialized = false;

  bool isDarkMode = false;
  bool isGridView = false;
  DocSortMode sortMode = DocSortMode.recentDesc;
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
        _docs = [];
      }
    }

    _initialized = true;
    notifyListeners();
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
        final inFolder = d.folder.toLowerCase().contains(q);
        if (!inTitle && !inExt && !inFolder) return false;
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

  /// Creates a clean blank file on disk ready to be opened directly by WPS / Office Pro.
  Future<OfficeDocument> createBlankFile({
    required String title,
    required OfficeDocType type,
    required String extension,
    String folder = '我的文档',
  }) async {
    final dir = await getApplicationDocumentsDirectory();
    final id = _uuid.v4();
    final ext = extension.toLowerCase().replaceFirst('.', '');
    final file = File('${dir.path}/$id.$ext');
    await file.writeAsBytes(const []);

    final now = DateTime.now();
    final doc = OfficeDocument(
      id: id,
      title: title.trim().isEmpty ? '未命名${type.label}' : title.trim(),
      type: type,
      extension: ext,
      folder: folder,
      localPath: file.path,
      sizeBytes: 0,
      createdAt: now,
      updatedAt: now,
    );
    _docs.insert(0, doc);
    await _persistDocs();
    notifyListeners();
    return doc;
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

  /// Imports a local file verbatim — zero lossy parsing or re-encoding.
  Future<OfficeDocument> importLocalBytes({
    required String fileName,
    required Uint8List bytes,
  }) async {
    final dot = fileName.lastIndexOf('.');
    final title = dot > 0 ? fileName.substring(0, dot) : fileName;
    final ext = dot > 0 ? fileName.substring(dot + 1).toLowerCase() : 'txt';
    final type = OfficeDocTypeX.fromExtension(ext);
    final now = DateTime.now();

    final dir = await getApplicationDocumentsDirectory();
    final id = _uuid.v4();
    final savedFile = File('${dir.path}/$id.$ext');
    await savedFile.writeAsBytes(bytes);

    final doc = OfficeDocument(
      id: id,
      title: title,
      type: type,
      extension: ext,
      folder: '导入',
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

  Future<void> setPreferredEnginePackage(String pkg) async {
    preferredEnginePackage = pkg;
    await _prefs?.setString(_preferredEngineKey, pkg);
    notifyListeners();
  }

  Future<String?> ensureLocalFilePath(OfficeDocument doc) async {
    if (doc.localPath != null && doc.localPath!.isNotEmpty) {
      final existing = File(doc.localPath!);
      if (await existing.exists()) {
        return existing.path;
      }
    }
    return null;
  }

  /// Refreshes exact file size and timestamp when WPS / Office Pro broadcasts
  /// `cn.wps.moffice.file.save` or `cn.wps.moffice.file.close`.
  Future<void> syncSavedFileFromEngine(String? savedPath) async {
    if (savedPath == null || savedPath.isEmpty) return;
    final idx = _docs.indexWhere((d) => d.localPath == savedPath);
    if (idx == -1) return;
    final file = File(savedPath);
    if (!await file.exists()) return;
    try {
      final stat = await file.stat();
      _docs[idx] = _docs[idx].copyWith(
        sizeBytes: stat.size,
        updatedAt: DateTime.now(),
      );
      await _persistDocs();
      notifyListeners();
    } catch (_) {
      // Ignore transient stat errors during flush
    }
  }

  Future<void> _persistDocs() async {
    final encoded = jsonEncode(_docs.map((d) => d.toJson()).toList());
    await _prefs?.setString(_storageKey, encoded);
  }
}
