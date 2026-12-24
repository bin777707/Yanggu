import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:xml/xml.dart';

import '../models/office_document.dart';
import '../models/slide_deck.dart';
import '../models/spreadsheet_data.dart';

/// Pure-Dart OOXML reader & PDF exporter.
/// Replaces megabytes of legacy native C/C++ parsing & bloated template HTML stores
/// for lightweight reading, previewing, and clean PDF generation.
class OoxmlParser {
  OoxmlParser._();

  /// Parses raw bytes of `.docx`, `.xlsx`, `.pptx`, `.csv`, `.txt`, `.md`, or `.json`
  /// into a clean text/CSV/JSON string usable by the Flutter MD2 editors.
  static String extractContent(Uint8List bytes, String extension) {
    final ext = extension.toLowerCase().replaceFirst('.', '');
    switch (ext) {
      case 'docx':
        return extractDocxText(bytes);
      case 'xlsx':
        return extractXlsxCsv(bytes);
      case 'pptx':
        return extractPptxSlidesJson(bytes);
      case 'txt':
      case 'md':
      case 'markdown':
      case 'csv':
      case 'json':
      case 'xml':
      case 'log':
      case 'html':
      case 'htm':
        return utf8.decode(bytes, allowMalformed: true);
      default:
        return '';
    }
  }

  /// Extracts paragraphs and headings from a `.docx` archive (`word/document.xml`).
  static String extractDocxText(Uint8List bytes) {
    try {
      final archive = ZipDecoder().decodeBytes(bytes);
      final docEntry = archive.findFile('word/document.xml');
      if (docEntry == null) return '';
      final xmlText = utf8.decode(docEntry.content as List<int>, allowMalformed: true);
      return parseDocxXml(xmlText);
    } catch (_) {
      return '';
    }
  }

  static String parseDocxXml(String xmlText) {
    final doc = XmlDocument.parse(xmlText);
    final paragraphs = <String>[];
    for (final p in doc.findAllElements('w:p')) {
      final buffer = StringBuffer();
      for (final t in p.findAllElements('w:t')) {
        buffer.write(t.innerText);
      }
      final line = buffer.toString().trim();
      if (line.isNotEmpty) {
        final pStyle = p.findAllElements('w:pStyle').firstOrNull?.getAttribute('w:val') ?? '';
        if (pStyle.toLowerCase().contains('heading1') || pStyle == '1') {
          paragraphs.add('# $line');
        } else if (pStyle.toLowerCase().contains('heading2') || pStyle == '2') {
          paragraphs.add('## $line');
        } else {
          paragraphs.add(line);
        }
      }
    }
    return paragraphs.join('\n\n');
  }

  /// Extracts first worksheet from `.xlsx` into normalized CSV.
  static String extractXlsxCsv(Uint8List bytes) {
    try {
      final archive = ZipDecoder().decodeBytes(bytes);
      final sharedStrings = <String>[];
      final ssFile = archive.findFile('xl/sharedStrings.xml');
      if (ssFile != null) {
        final ssXml = XmlDocument.parse(
          utf8.decode(ssFile.content as List<int>, allowMalformed: true),
        );
        for (final si in ssXml.findAllElements('si')) {
          sharedStrings.add(si.findAllElements('t').map((e) => e.innerText).join());
        }
      }
      final sheetFile = archive.findFile('xl/worksheets/sheet1.xml');
      if (sheetFile == null) return '';
      final sheetXml = XmlDocument.parse(
        utf8.decode(sheetFile.content as List<int>, allowMalformed: true),
      );
      final rows = <List<String>>[];
      for (final rowEl in sheetXml.findAllElements('row')) {
        final rowMap = <int, String>{};
        var maxCol = -1;
        for (final c in rowEl.findAllElements('c')) {
          final ref = c.getAttribute('r') ?? '';
          final parsedRef = SpreadsheetData.parseCellRef(ref);
          final colIdx = parsedRef?.$2 ?? (maxCol + 1);
          if (colIdx > maxCol) maxCol = colIdx;
          final type = c.getAttribute('t');
          final vText = c.findElements('v').firstOrNull?.innerText ?? '';
          String value = vText;
          if (type == 's') {
            final idx = int.tryParse(vText);
            if (idx != null && idx >= 0 && idx < sharedStrings.length) {
              value = sharedStrings[idx];
            }
          } else if (type == 'inlineStr') {
            value = c.findAllElements('t').map((e) => e.innerText).join();
          }
          rowMap[colIdx] = value;
        }
        if (maxCol >= 0) {
          rows.add(List.generate(maxCol + 1, (i) => rowMap[i] ?? ''));
        }
      }
      return SpreadsheetData(rows).toCsv();
    } catch (_) {
      return '';
    }
  }

  /// Extracts slides from `.pptx` (`ppt/slides/slideN.xml`) into our clean SlideDeck JSON.
  static String extractPptxSlidesJson(Uint8List bytes) {
    try {
      final archive = ZipDecoder().decodeBytes(bytes);
      final slideFiles = archive.files
          .where((f) => RegExp(r'^ppt/slides/slide\d+\.xml$').hasMatch(f.name))
          .toList()
        ..sort((a, b) {
          final na = int.tryParse(RegExp(r'(\d+)').firstMatch(a.name)?.group(1) ?? '0') ?? 0;
          final nb = int.tryParse(RegExp(r'(\d+)').firstMatch(b.name)?.group(1) ?? '0') ?? 0;
          return na.compareTo(nb);
        });

      final slides = <SlideItem>[];
      for (var i = 0; i < slideFiles.length; i++) {
        final xml = XmlDocument.parse(
          utf8.decode(slideFiles[i].content as List<int>, allowMalformed: true),
        );
        final texts = xml
            .findAllElements('a:t')
            .map((e) => e.innerText.trim())
            .where((s) => s.isNotEmpty)
            .toList();
        if (texts.isEmpty) continue;
        slides.add(SlideItem(
          id: 'slide_${i + 1}',
          title: texts.first,
          body: texts.length > 1 ? texts.skip(1).map((t) => '• $t').join('\n') : '',
          accentHex: SlideDeck.palette[i % SlideDeck.palette.length],
        ));
      }
      return SlideDeck(slides).toJsonString();
    } catch (_) {
      return '';
    }
  }

  /// Loads a CJK-capable PDF theme when available; gracefully falls back offline.
  static Future<pw.ThemeData> _buildPdfTheme() async {
    try {
      final regular = await PdfGoogleFonts.notoSansSCRegular();
      final bold = await PdfGoogleFonts.notoSansSCBold();
      return pw.ThemeData.withFont(base: regular, bold: bold);
    } catch (_) {
      return pw.ThemeData.base();
    }
  }

  /// Builds a clean PDF export from any text, writer, note, spreadsheet, or slide deck.
  static Future<Uint8List> exportDocumentToPdf(OfficeDocument doc) async {
    final theme = await _buildPdfTheme();
    final pdf = pw.Document(
      title: doc.title,
      author: 'Office MD2',
      theme: theme,
    );

    if (doc.type == OfficeDocType.spreadsheet) {
      final data = SpreadsheetData.fromCsv(doc.content);
      final tableRows = data.rows
          .asMap()
          .entries
          .map((entry) => List.generate(
                data.colCount,
                (c) => data.displayValue(entry.key, c),
              ))
          .where((row) => row.any((cell) => cell.trim().isNotEmpty))
          .toList();
      final safeRows = tableRows.isEmpty ? [['(空表格)']] : tableRows;
      pdf.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4.landscape,
          margin: const pw.EdgeInsets.all(28),
          build: (context) => [
            pw.Text(
              doc.title,
              style: pw.TextStyle(fontSize: 18, fontWeight: pw.FontWeight.bold),
            ),
            pw.SizedBox(height: 12),
            pw.TableHelper.fromTextArray(
              data: safeRows,
              headerStyle: pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 10),
              cellStyle: const pw.TextStyle(fontSize: 9.5),
              border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
              headerDecoration: const pw.BoxDecoration(color: PdfColors.grey200),
            ),
          ],
        ),
      );
    } else if (doc.type == OfficeDocType.presentation) {
      final deck = SlideDeck.fromRaw(doc.content);
      for (final slide in deck.slides) {
        final accent = PdfColor.fromInt(slide.accentHex);
        pdf.addPage(
          pw.Page(
            pageFormat: PdfPageFormat.a4.landscape,
            margin: const pw.EdgeInsets.all(40),
            build: (context) => pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Container(width: 56, height: 6, color: accent),
                pw.SizedBox(height: 20),
                pw.Text(
                  slide.title,
                  style: pw.TextStyle(fontSize: 28, fontWeight: pw.FontWeight.bold),
                ),
                pw.SizedBox(height: 18),
                pw.Expanded(
                  child: pw.Text(
                    slide.body,
                    style: const pw.TextStyle(fontSize: 16, lineSpacing: 6),
                  ),
                ),
                if (slide.notes.isNotEmpty)
                  pw.Container(
                    padding: const pw.EdgeInsets.only(top: 10),
                    decoration: const pw.BoxDecoration(
                      border: pw.Border(top: pw.BorderSide(color: PdfColors.grey300)),
                    ),
                    child: pw.Text(
                      'Notes: ${slide.notes}',
                      style: const pw.TextStyle(fontSize: 10, color: PdfColors.grey700),
                    ),
                  ),
              ],
            ),
          ),
        );
      }
    } else {
      final lines = doc.content.split('\n');
      pdf.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(36),
          build: (context) => [
            pw.Text(
              doc.title,
              style: pw.TextStyle(fontSize: 22, fontWeight: pw.FontWeight.bold),
            ),
            pw.SizedBox(height: 8),
            pw.Divider(color: PdfColors.grey300),
            pw.SizedBox(height: 12),
            ...lines.map((line) {
              if (line.startsWith('# ')) {
                return pw.Padding(
                  padding: const pw.EdgeInsets.only(top: 10, bottom: 4),
                  child: pw.Text(
                    line.substring(2),
                    style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold),
                  ),
                );
              }
              if (line.startsWith('## ')) {
                return pw.Padding(
                  padding: const pw.EdgeInsets.only(top: 8, bottom: 3),
                  child: pw.Text(
                    line.substring(3),
                    style: pw.TextStyle(fontSize: 13.5, fontWeight: pw.FontWeight.bold),
                  ),
                );
              }
              return pw.Padding(
                padding: const pw.EdgeInsets.only(bottom: 4),
                child: pw.Text(line, style: const pw.TextStyle(fontSize: 11.5, lineSpacing: 3)),
              );
            }),
          ],
        ),
      );
    }

    return pdf.save();
  }

  /// Compiles picked image files into a clean multi-page PDF (Scan to PDF tool).
  static Future<Uint8List> imagesToPdf(List<Uint8List> images, {required String title}) async {
    final pdf = pw.Document(title: title, author: 'Office MD2 Scanner');
    for (final imgBytes in images) {
      final image = pw.MemoryImage(imgBytes);
      pdf.addPage(
        pw.Page(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(16),
          build: (context) => pw.Center(
            child: pw.Image(image, fit: pw.BoxFit.contain),
          ),
        ),
      );
    }
    return pdf.save();
  }
}
