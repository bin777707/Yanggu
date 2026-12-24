import 'package:flutter/material.dart';
import 'package:printing/printing.dart';

import '../../models/office_document.dart';
import '../../models/spreadsheet_data.dart';
import '../../services/document_repository.dart';
import '../../services/ooxml_parser.dart';
import '../../theme/app_theme.dart';

/// Interactive MD2 Spreadsheet editor with pinned row/column headers,
/// formula bar (=SUM, =AVG, =MIN, =MAX, =COUNT, arithmetic), and CSV/PDF export.
class SpreadsheetEditorScreen extends StatefulWidget {
  final OfficeDocument document;
  final DocumentRepository repository;

  const SpreadsheetEditorScreen({
    super.key,
    required this.document,
    required this.repository,
  });

  @override
  State<SpreadsheetEditorScreen> createState() => _SpreadsheetEditorScreenState();
}

class _SpreadsheetEditorScreenState extends State<SpreadsheetEditorScreen> {
  late SpreadsheetData _data;
  int _selectedRow = 0;
  int _selectedCol = 0;
  late final TextEditingController _formulaCtrl;
  bool _dirty = false;

  @override
  void initState() {
    super.initState();
    _data = SpreadsheetData.fromCsv(widget.document.content);
    _formulaCtrl = TextEditingController(text: _data.rawValue(0, 0));
  }

  @override
  void dispose() {
    _formulaCtrl.dispose();
    super.dispose();
  }

  String get _activeCellRef => '${SpreadsheetData.columnLabel(_selectedCol)}${_selectedRow + 1}';

  void _selectCell(int r, int c) {
    setState(() {
      _selectedRow = r;
      _selectedCol = c;
      _formulaCtrl.text = _data.rawValue(r, c);
    });
  }

  void _commitFormula(String value) {
    setState(() {
      _data.setValue(_selectedRow, _selectedCol, value);
      _dirty = true;
    });
  }

  Future<void> _save({bool showSnack = true}) async {
    await widget.repository.saveContent(widget.document.id, _data.toCsv());
    if (mounted) {
      setState(() => _dirty = false);
      if (showSnack) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('表格已保存'), duration: Duration(seconds: 1)),
        );
      }
    }
  }

  Future<void> _exportPdf() async {
    await _save(showSnack: false);
    final updated = widget.document.copyWith(content: _data.toCsv());
    final bytes = await OoxmlParser.exportDocumentToPdf(updated);
    await Printing.sharePdf(bytes: bytes, filename: '${widget.document.title}.pdf');
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final headerBg = isDark ? const Color(0xFF262A27) : const Color(0xFFF1F3F4);
    final borderColor = Theme.of(context).dividerColor;

    return PopScope(
      onPopInvokedWithResult: (didPop, _) {
        if (didPop && _dirty) _save(showSnack: false);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(widget.document.title),
          actions: [
            IconButton(
              tooltip: '添加行',
              icon: const Icon(Icons.table_rows_outlined),
              onPressed: () => setState(() {
                _data.addRow();
                _dirty = true;
              }),
            ),
            IconButton(
              tooltip: '添加列',
              icon: const Icon(Icons.view_column_outlined),
              onPressed: () => setState(() {
                _data.addColumn();
                _dirty = true;
              }),
            ),
            IconButton(
              tooltip: '导出 PDF',
              icon: const Icon(Icons.picture_as_pdf_outlined),
              onPressed: _exportPdf,
            ),
            IconButton(
              tooltip: '保存',
              icon: Icon(Icons.check, color: _dirty ? AppColors.sheetGreen : null),
              onPressed: _save,
            ),
          ],
        ),
        body: Column(
          children: [
            Container(height: 2, color: AppColors.sheetGreen),
            // Formula bar
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                border: Border(bottom: BorderSide(color: borderColor)),
              ),
              child: Row(
                children: [
                  Container(
                    width: 48,
                    height: 36,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: AppColors.sheetGreen.withOpacity(0.12),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      _activeCellRef,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        color: AppColors.sheetGreen,
                        fontSize: 13,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  const Text('fx', style: TextStyle(fontStyle: FontStyle.italic, fontWeight: FontWeight.w700)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: SizedBox(
                      height: 36,
                      child: TextField(
                        controller: _formulaCtrl,
                        style: const TextStyle(fontSize: 13.5),
                        decoration: const InputDecoration(
                          hintText: '输入数值、文本或公式（如 =SUM(B2:B5)）',
                          contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        ),
                        onChanged: _commitFormula,
                        onSubmitted: _commitFormula,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            // Scrollable grid
            Expanded(
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: SingleChildScrollView(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Column header row
                      Row(
                        children: [
                          _HeaderCell(text: '', width: 42, bg: headerBg, border: borderColor),
                          ...List.generate(
                            _data.colCount,
                            (c) => _HeaderCell(
                              text: SpreadsheetData.columnLabel(c),
                              width: 112,
                              bg: c == _selectedCol
                                  ? AppColors.sheetGreen.withOpacity(0.16)
                                  : headerBg,
                              border: borderColor,
                              highlight: c == _selectedCol,
                            ),
                          ),
                        ],
                      ),
                      // Data rows
                      ...List.generate(_data.rowCount, (r) {
                        return Row(
                          children: [
                            _HeaderCell(
                              text: '${r + 1}',
                              width: 42,
                              bg: r == _selectedRow
                                  ? AppColors.sheetGreen.withOpacity(0.16)
                                  : headerBg,
                              border: borderColor,
                              highlight: r == _selectedRow,
                            ),
                            ...List.generate(_data.colCount, (c) {
                              final selected = r == _selectedRow && c == _selectedCol;
                              final display = _data.displayValue(r, c);
                              final isNumber = double.tryParse(display) != null;
                              return InkWell(
                                onTap: () => _selectCell(r, c),
                                child: Container(
                                  width: 112,
                                  height: 38,
                                  padding: const EdgeInsets.symmetric(horizontal: 8),
                                  alignment: isNumber
                                      ? Alignment.centerRight
                                      : Alignment.centerLeft,
                                  decoration: BoxDecoration(
                                    color: selected
                                        ? AppColors.sheetGreen.withOpacity(0.10)
                                        : Theme.of(context).colorScheme.surface,
                                    border: Border.all(
                                      color: selected ? AppColors.sheetGreen : borderColor,
                                      width: selected ? 1.8 : 0.5,
                                    ),
                                  ),
                                  child: Text(
                                    display,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: r == 0 ? FontWeight.w600 : FontWeight.w400,
                                    ),
                                  ),
                                ),
                              );
                            }),
                          ],
                        );
                      }),
                    ],
                  ),
                ),
              ),
            ),
            Container(
              height: 30,
              padding: const EdgeInsets.symmetric(horizontal: 14),
              decoration: BoxDecoration(
                color: Theme.of(context).scaffoldBackgroundColor,
                border: Border(top: BorderSide(color: borderColor)),
              ),
              child: Row(
                children: [
                  Text(
                    '支持公式：SUM · AVG · MIN · MAX · COUNT · 四则运算',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11),
                  ),
                  const Spacer(),
                  Text(
                    '${_data.rowCount}×${_data.colCount}',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _HeaderCell extends StatelessWidget {
  final String text;
  final double width;
  final Color bg;
  final Color border;
  final bool highlight;

  const _HeaderCell({
    required this.text,
    required this.width,
    required this.bg,
    required this.border,
    this.highlight = false,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      height: 32,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: bg,
        border: Border.all(color: border, width: 0.5),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: highlight ? AppColors.sheetGreen : null,
        ),
      ),
    );
  }
}
