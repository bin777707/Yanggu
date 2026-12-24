import 'package:flutter_test/flutter_test.dart';
import 'package:office_flutter/models/office_file.dart';

void main() {
  test('classifies common Office and PDF file types', () {
    expect(
      OfficeFileKindX.fromPath('report.final.DOCX'),
      OfficeFileKind.document,
    );
    expect(
      OfficeFileKindX.fromPath('budget.xlsx'),
      OfficeFileKind.spreadsheet,
    );
    expect(
      OfficeFileKindX.fromPath('deck.pptx'),
      OfficeFileKind.presentation,
    );
    expect(
      OfficeFileKindX.fromPath('manual.pdf'),
      OfficeFileKind.pdf,
    );
    expect(
      OfficeFileKindX.fromPath('photo.JPG'),
      OfficeFileKind.image,
    );
    expect(
      OfficeFileKindX.fromPath('archive.zip'),
      OfficeFileKind.other,
    );
  });

  test('formats sizes and dates without locale dependencies', () {
    final file = OfficeFile(
      id: 'test',
      name: 'test.txt',
      kind: OfficeFileKind.document,
      sizeBytes: 1536,
      modifiedAt: DateTime(2026, 1, 2, 3, 4),
    );

    expect(file.formattedSize, '1.5 KB');
    expect(file.formattedDate, '2026-01-02 03:04');
    expect(file.copyWith(isFavorite: true).isFavorite, isTrue);
    expect(file.isFavorite, isFalse);
  });
}
