import 'package:flutter/material.dart';

enum OfficeFileKind {
  document,
  spreadsheet,
  presentation,
  pdf,
  image,
  other,
}

extension OfficeFileKindX on OfficeFileKind {
  String get label {
    switch (this) {
      case OfficeFileKind.document:
        return '文档';
      case OfficeFileKind.spreadsheet:
        return '表格';
      case OfficeFileKind.presentation:
        return '演示';
      case OfficeFileKind.pdf:
        return 'PDF';
      case OfficeFileKind.image:
        return '图片';
      case OfficeFileKind.other:
        return '其他';
    }
  }

  IconData get icon {
    switch (this) {
      case OfficeFileKind.document:
        return Icons.description_outlined;
      case OfficeFileKind.spreadsheet:
        return Icons.table_chart_outlined;
      case OfficeFileKind.presentation:
        return Icons.slideshow_outlined;
      case OfficeFileKind.pdf:
        return Icons.picture_as_pdf_outlined;
      case OfficeFileKind.image:
        return Icons.image_outlined;
      case OfficeFileKind.other:
        return Icons.insert_drive_file_outlined;
    }
  }

  Color get color {
    switch (this) {
      case OfficeFileKind.document:
        return const Color(0xFF3568C0);
      case OfficeFileKind.spreadsheet:
        return const Color(0xFF21865B);
      case OfficeFileKind.presentation:
        return const Color(0xFFD56A1F);
      case OfficeFileKind.pdf:
        return const Color(0xFFE34C3E);
      case OfficeFileKind.image:
        return const Color(0xFF8A5BB5);
      case OfficeFileKind.other:
        return const Color(0xFF64748B);
    }
  }

  static OfficeFileKind fromPath(String path) {
    final name = path.toLowerCase();
    if (name.endsWith('.pdf')) return OfficeFileKind.pdf;
    if (name.endsWith('.png') ||
        name.endsWith('.jpg') ||
        name.endsWith('.jpeg') ||
        name.endsWith('.webp')) {
      return OfficeFileKind.image;
    }
    if (name.endsWith('.xls') ||
        name.endsWith('.xlsx') ||
        name.endsWith('.csv') ||
        name.endsWith('.et')) {
      return OfficeFileKind.spreadsheet;
    }
    if (name.endsWith('.ppt') ||
        name.endsWith('.pptx') ||
        name.endsWith('.dps')) {
      return OfficeFileKind.presentation;
    }
    if (name.endsWith('.doc') ||
        name.endsWith('.docx') ||
        name.endsWith('.wps') ||
        name.endsWith('.txt') ||
        name.endsWith('.md')) {
      return OfficeFileKind.document;
    }
    return OfficeFileKind.other;
  }
}

class OfficeFile {
  final String id;
  final String name;
  final OfficeFileKind kind;
  final int sizeBytes;
  final DateTime modifiedAt;
  final bool isFavorite;
  final String content;

  const OfficeFile({
    required this.id,
    required this.name,
    required this.kind,
    required this.modifiedAt,
    this.sizeBytes = 0,
    this.isFavorite = false,
    this.content = '',
  });

  String get formattedSize {
    if (sizeBytes <= 0) return '未知大小';
    if (sizeBytes < 1024) return '$sizeBytes B';
    if (sizeBytes < 1024 * 1024) {
      return '${(sizeBytes / 1024).toStringAsFixed(1)} KB';
    }
    return '${(sizeBytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  String get formattedDate {
    final month = modifiedAt.month.toString().padLeft(2, '0');
    final day = modifiedAt.day.toString().padLeft(2, '0');
    final hour = modifiedAt.hour.toString().padLeft(2, '0');
    final minute = modifiedAt.minute.toString().padLeft(2, '0');
    return '${modifiedAt.year}-$month-$day $hour:$minute';
  }

  OfficeFile copyWith({
    String? name,
    OfficeFileKind? kind,
    int? sizeBytes,
    DateTime? modifiedAt,
    bool? isFavorite,
    String? content,
  }) {
    return OfficeFile(
      id: id,
      name: name ?? this.name,
      kind: kind ?? this.kind,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      modifiedAt: modifiedAt ?? this.modifiedAt,
      isFavorite: isFavorite ?? this.isFavorite,
      content: content ?? this.content,
    );
  }
}
