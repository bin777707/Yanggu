import 'package:flutter_test/flutter_test.dart';
import 'package:office_md2/models/office_document.dart';
import 'package:office_md2/services/engine_bridge.dart';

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

  group('EngineBridge native delegation', () {
    test('maps Office extensions to exact MIME types and exposes all verified v18 tools', () {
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
      expect(EngineBridge.v18Package, 'cn.wps.moffice_eng');
      expect(EngineBridge.v11Package, 'com.kingsoft.moffice_pro');
      expect(EngineBridge.supportedV18Tools.length, 22);
      expect(EngineBridge.supportedV18Tools.contains('new_doc'), isTrue);
      expect(EngineBridge.supportedV18Tools.contains('pdf2word'), isTrue);
      expect(EngineBridge.supportedV18Tools.contains('pdf_chat'), isTrue);
      expect(EngineBridge.supportedV18Tools.contains('ai_extract'), isTrue);
      expect(EngineBridge.supportedV18Tools.contains('doc_summary'), isTrue);
    });
  });
}
