import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

/// Core document categories distilled from legacy `assets/SupportedIcons.xml`.
/// Obsolete/noise types (APK installer, flash/SWF, proprietary ad formats) were removed.
enum OfficeDocType {
  writer,
  spreadsheet,
  presentation,
  pdf,
  note,
  text,
}

extension OfficeDocTypeX on OfficeDocType {
  String get label {
    switch (this) {
      case OfficeDocType.writer:
        return '文档';
      case OfficeDocType.spreadsheet:
        return '表格';
      case OfficeDocType.presentation:
        return '演示';
      case OfficeDocType.pdf:
        return 'PDF';
      case OfficeDocType.note:
        return '笔记';
      case OfficeDocType.text:
        return '文本';
    }
  }

  String get defaultExtension {
    switch (this) {
      case OfficeDocType.writer:
        return 'md';
      case OfficeDocType.spreadsheet:
        return 'csv';
      case OfficeDocType.presentation:
        return 'slides.json';
      case OfficeDocType.pdf:
        return 'pdf';
      case OfficeDocType.note:
        return 'note.md';
      case OfficeDocType.text:
        return 'txt';
    }
  }

  String get svgAsset {
    switch (this) {
      case OfficeDocType.writer:
        return 'assets/icons/svg/doc_writer.svg';
      case OfficeDocType.spreadsheet:
        return 'assets/icons/svg/doc_sheet.svg';
      case OfficeDocType.presentation:
        return 'assets/icons/svg/doc_slides.svg';
      case OfficeDocType.pdf:
        return 'assets/icons/svg/doc_pdf.svg';
      case OfficeDocType.note:
        return 'assets/icons/svg/doc_note.svg';
      case OfficeDocType.text:
        return 'assets/icons/svg/doc_text.svg';
    }
  }

  Color get color {
    switch (this) {
      case OfficeDocType.writer:
        return AppColors.writerBlue;
      case OfficeDocType.spreadsheet:
        return AppColors.sheetGreen;
      case OfficeDocType.presentation:
        return AppColors.slidesOrange;
      case OfficeDocType.pdf:
        return AppColors.pdfRed;
      case OfficeDocType.note:
        return AppColors.noteAmber;
      case OfficeDocType.text:
        return AppColors.textGrey;
    }
  }

  static OfficeDocType fromExtension(String ext) {
    final normalized = ext.toLowerCase().replaceFirst('.', '');
    const writerExts = {'doc', 'docx', 'dot', 'dotx', 'docm', 'wps', 'wpt', 'wpss', 'rtf', 'odt'};
    const sheetExts = {'xls', 'xlsx', 'xlt', 'xltx', 'xlsm', 'xlsb', 'et', 'ett', 'ets', 'csv', 'ods'};
    const slideExts = {'ppt', 'pptx', 'pot', 'potx', 'pps', 'ppsx', 'pptm', 'dps', 'dpt', 'dpss', 'odp'};
    const noteExts = {'wpsnote', 'enml', 'md', 'markdown'};
    if (writerExts.contains(normalized)) return OfficeDocType.writer;
    if (sheetExts.contains(normalized)) return OfficeDocType.spreadsheet;
    if (slideExts.contains(normalized)) return OfficeDocType.presentation;
    if (normalized == 'pdf') return OfficeDocType.pdf;
    if (noteExts.contains(normalized)) return OfficeDocType.note;
    return OfficeDocType.text;
  }

  static OfficeDocType fromName(String name) {
    return OfficeDocType.values.firstWhere(
      (e) => e.name == name,
      orElse: () => OfficeDocType.text,
    );
  }
}

class OfficeDocument {
  final String id;
  final String title;
  final OfficeDocType type;
  final String extension;
  final String folder;
  final String content; // Text / Markdown / CSV / JSON slides body
  final String? localPath; // Optional real file path (e.g., imported PDF/DOCX)
  final int sizeBytes;
  final DateTime createdAt;
  final DateTime updatedAt;
  final bool isStarred;
  final bool isImported;

  const OfficeDocument({
    required this.id,
    required this.title,
    required this.type,
    required this.extension,
    this.folder = '我的文档',
    this.content = '',
    this.localPath,
    this.sizeBytes = 0,
    required this.createdAt,
    required this.updatedAt,
    this.isStarred = false,
    this.isImported = false,
  });

  String get displaySize {
    if (sizeBytes < 1024) return '$sizeBytes B';
    if (sizeBytes < 1024 * 1024) {
      return '${(sizeBytes / 1024).toStringAsFixed(1)} KB';
    }
    return '${(sizeBytes / (1024 * 1024)).toStringAsFixed(2)} MB';
  }

  OfficeDocument copyWith({
    String? title,
    OfficeDocType? type,
    String? extension,
    String? folder,
    String? content,
    String? localPath,
    int? sizeBytes,
    DateTime? updatedAt,
    bool? isStarred,
    bool? isImported,
  }) {
    return OfficeDocument(
      id: id,
      title: title ?? this.title,
      type: type ?? this.type,
      extension: extension ?? this.extension,
      folder: folder ?? this.folder,
      content: content ?? this.content,
      localPath: localPath ?? this.localPath,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      createdAt: createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      isStarred: isStarred ?? this.isStarred,
      isImported: isImported ?? this.isImported,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'type': type.name,
        'extension': extension,
        'folder': folder,
        'content': content,
        'localPath': localPath,
        'sizeBytes': sizeBytes,
        'createdAt': createdAt.toIso8601String(),
        'updatedAt': updatedAt.toIso8601String(),
        'isStarred': isStarred,
        'isImported': isImported,
      };

  factory OfficeDocument.fromJson(Map<String, dynamic> json) {
    return OfficeDocument(
      id: json['id'] as String,
      title: json['title'] as String,
      type: OfficeDocTypeX.fromName(json['type'] as String? ?? 'text'),
      extension: json['extension'] as String? ?? 'txt',
      folder: json['folder'] as String? ?? '我的文档',
      content: json['content'] as String? ?? '',
      localPath: json['localPath'] as String?,
      sizeBytes: (json['sizeBytes'] as num?)?.toInt() ?? 0,
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ?? DateTime.now(),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ?? DateTime.now(),
      isStarred: json['isStarred'] as bool? ?? false,
      isImported: json['isImported'] as bool? ?? false,
    );
  }
}

enum DocSortMode { recentDesc, nameAsc, sizeDesc, typeGroup }

extension DocSortModeX on DocSortMode {
  String get label {
    switch (this) {
      case DocSortMode.recentDesc:
        return '最近修改';
      case DocSortMode.nameAsc:
        return '名称排序';
      case DocSortMode.sizeDesc:
        return '文件大小';
      case DocSortMode.typeGroup:
        return '文件类型';
    }
  }
}
