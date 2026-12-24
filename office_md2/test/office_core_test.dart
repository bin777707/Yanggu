import 'package:flutter_test/flutter_test.dart';
import 'package:office_md2/models/office_document.dart';
import 'package:office_md2/models/slide_deck.dart';
import 'package:office_md2/models/spreadsheet_data.dart';
import 'package:office_md2/services/engine_bridge.dart';
import 'package:office_md2/services/ooxml_parser.dart';

void main() {
  group('OfficeDocType taxonomy', () {
    test('maps legacy and modern extensions accurately', () {
      expect(OfficeDocTypeX.fromExtension('wps'), OfficeDocType.writer);
      expect(OfficeDocTypeX.fromExtension('.DOCX'), OfficeDocType.writer);
      expect(OfficeDocTypeX.fromExtension('et'), OfficeDocType.spreadsheet);
      expect(OfficeDocTypeX.fromExtension('xlsx'), OfficeDocType.spreadsheet);
      expect(OfficeDocTypeX.fromExtension('dps'), OfficeDocType.presentation);
      expect(OfficeDocTypeX.fromExtension('pptx'), OfficeDocType.presentation);
      expect(OfficeDocTypeX.fromExtension('pdf'), OfficeDocType.pdf);
      expect(OfficeDocTypeX.fromExtension('wpsnote'), OfficeDocType.note);
      expect(OfficeDocTypeX.fromExtension('md'), OfficeDocType.note);
      expect(OfficeDocTypeX.fromExtension('txt'), OfficeDocType.text);
    });
  });

  group('SpreadsheetData formulas', () {
    test('evaluates SUM, AVG, MIN, MAX, COUNT, and arithmetic', () {
      final sheet = SpreadsheetData.fromCsv('''
Item,Qty,Price,Total
A,2,10,=B2*C2
B,3,20,=B3*C3
Total,,,=SUM(D2:D3)
Avg,,,=AVG(D2:D3)
Min,,,=MIN(D2:D3)
Max,,,=MAX(D2:D3)
Cnt,,,=COUNT(D2:D3)
''');
      expect(sheet.displayValue(1, 3), '20');
      expect(sheet.displayValue(2, 3), '60');
      expect(sheet.displayValue(3, 3), '80');
      expect(sheet.displayValue(4, 3), '40');
      expect(sheet.displayValue(5, 3), '20');
      expect(sheet.displayValue(6, 3), '60');
      expect(sheet.displayValue(7, 3), '2');
    });

    test('detects division by zero and cycles cleanly', () {
      final sheet = SpreadsheetData([
        ['10', '0', '=A1/B1', '=A2'],
        ['=D1'],
      ]);
      expect(sheet.displayValue(0, 2), '#DIV/0!');
      expect(sheet.displayValue(0, 3), '#CYCLE!');
    });
  });

  group('OoxmlParser', () {
    test('parses DOCX paragraphs and heading styles', () {
      const xml = '''
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Hello Office</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>Clean Flutter refactor.</w:t></w:r>
    </w:p>
  </w:body>
</w:document>''';
      final result = OoxmlParser.parseDocxXml(xml);
      expect(result, '# Hello Office\n\nClean Flutter refactor.');
    });
  });

  group('SlideDeck', () {
    test('round-trips JSON cleanly', () {
      final deck = SlideDeck([
        SlideItem(id: '1', title: 'Intro', body: '• Point A', notes: 'Say hi'),
      ]);
      final restored = SlideDeck.fromRaw(deck.toJsonString());
      expect(restored.slides.length, 1);
      expect(restored.slides.first.title, 'Intro');
      expect(restored.slides.first.notes, 'Say hi');
    });
  });

  group('EngineBridge', () {
    test('maps Excel/Word/PPT/PDF extensions to exact MIME types and supports delegation', () {
      expect(
        EngineBridge.mimeTypeForExtension('xlsx'),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(EngineBridge.mimeTypeForExtension('.xls'), 'application/vnd.ms-excel');
      expect(
        EngineBridge.mimeTypeForExtension('docx'),
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
      expect(
        EngineBridge.mimeTypeForExtension('pptx'),
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      );
      expect(EngineBridge.mimeTypeForExtension('pdf'), 'application/pdf');
      expect(EngineBridge.supportsOriginalEngine(OfficeDocType.spreadsheet), isTrue);
      expect(EngineBridge.supportsOriginalEngine(OfficeDocType.writer), isTrue);
      expect(EngineBridge.supportsOriginalEngine(OfficeDocType.presentation), isTrue);
      expect(EngineBridge.supportsOriginalEngine(OfficeDocType.pdf), isTrue);
      expect(EngineBridge.supportsOriginalEngine(OfficeDocType.note), isFalse);
      expect(EngineBridge.supportsOriginalEngine(OfficeDocType.text), isFalse);
      expect(EngineBridge.v18Package, 'cn.wps.moffice_eng');
      expect(EngineBridge.v11Package, 'com.kingsoft.moffice_pro');
    });
  });
}
