import 'package:csv/csv.dart';

/// Lightweight pure-Dart spreadsheet model & formula evaluator.
/// Supports =SUM(A1:A5), =AVG(A1:A5) / =AVERAGE(...), =MIN(...), =MAX(...),
/// =COUNT(...), and direct cell references (e.g. =A1+B1).
class SpreadsheetData {
  List<List<String>> rows;

  SpreadsheetData(this.rows);

  int get rowCount => rows.length;
  int get colCount => rows.isEmpty ? 0 : rows.map((r) => r.length).reduce((a, b) => a > b ? a : b);

  static String columnLabel(int index) {
    var i = index;
    var label = '';
    while (i >= 0) {
      label = String.fromCharCode(65 + (i % 26)) + label;
      i = (i ~/ 26) - 1;
    }
    return label;
  }

  static (int row, int col)? parseCellRef(String ref) {
    final m = RegExp(r'^([A-Za-z]+)(\d+)$').firstMatch(ref.trim());
    if (m == null) return null;
    final letters = m.group(1)!.toUpperCase();
    var col = 0;
    for (var i = 0; i < letters.length; i++) {
      col = col * 26 + (letters.codeUnitAt(i) - 64);
    }
    final row = int.parse(m.group(2)!) - 1;
    return (row, col - 1);
  }

  factory SpreadsheetData.fromCsv(String raw) {
    final normalizedRaw = raw.replaceAll('\r\n', '\n').replaceAll('\r', '\n').trimRight();
    if (normalizedRaw.trim().isEmpty) {
      return SpreadsheetData(
        List.generate(8, (_) => List.generate(5, (_) => '')),
      );
    }
    final parsed = const CsvToListConverter(
      shouldParseNumbers: false,
      eol: '\n',
    ).convert(normalizedRaw);
    final maxCols = parsed.isEmpty
        ? 5
        : parsed.map((r) => r.length).reduce((a, b) => a > b ? a : b);
    final colTarget = maxCols < 5 ? 5 : maxCols;
    final normalized = parsed
        .map((r) => [
              ...r.map((e) => e?.toString() ?? ''),
              ...List.filled(colTarget - r.length, ''),
            ])
        .toList();
    while (normalized.length < 6) {
      normalized.add(List.filled(colTarget, ''));
    }
    return SpreadsheetData(normalized);
  }

  String toCsv() => const ListToCsvConverter(eol: '\n').convert(rows);

  String rawValue(int row, int col) {
    if (row < 0 || row >= rows.length) return '';
    if (col < 0 || col >= rows[row].length) return '';
    return rows[row][col];
  }

  void setValue(int row, int col, String value) {
    while (rows.length <= row) {
      rows.add(List.filled(colCount, ''));
    }
    for (final r in rows) {
      while (r.length <= col) {
        r.add('');
      }
    }
    rows[row][col] = value;
  }

  void addRow() => rows.add(List.filled(colCount == 0 ? 5 : colCount, ''));

  void addColumn() {
    for (final r in rows) {
      r.add('');
    }
  }

  void removeLastRow() {
    if (rows.length > 1) rows.removeLast();
  }

  /// Evaluates formula text for display while preventing infinite recursion.
  String displayValue(int row, int col, {Set<String>? visited}) {
    final raw = rawValue(row, col).trim();
    if (!raw.startsWith('=')) return raw;
    final key = '$row:$col';
    final seen = visited ?? <String>{};
    if (seen.contains(key)) return '#CYCLE!';
    seen.add(key);

    final expr = raw.substring(1).trim();
    final funcMatch = RegExp(r'^(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\(([^)]+)\)$', caseSensitive: false)
        .firstMatch(expr);
    if (funcMatch != null) {
      final fn = funcMatch.group(1)!.toUpperCase();
      final nums = _resolveRangeNumbers(funcMatch.group(2)!, seen);
      if (fn == 'COUNT') return nums.length.toString();
      if (nums.isEmpty) return '0';
      final double result;
      switch (fn) {
        case 'SUM':
          result = nums.reduce((a, b) => a + b);
          break;
        case 'AVG':
        case 'AVERAGE':
          result = nums.reduce((a, b) => a + b) / nums.length;
          break;
        case 'MIN':
          result = nums.reduce((a, b) => a < b ? a : b);
          break;
        case 'MAX':
          result = nums.reduce((a, b) => a > b ? a : b);
          break;
        default:
          return '#ERR';
      }
      return _formatNum(result);
    }

    // Simple binary arithmetic between cell refs / numbers (e.g. =A1+B1 or =B2*C2)
    final arithMatch = RegExp(r'^([A-Za-z]+\d+|\d+(?:\.\d+)?)\s*([+\-*/])\s*([A-Za-z]+\d+|\d+(?:\.\d+)?)$')
        .firstMatch(expr);
    if (arithMatch != null) {
      final a = _resolveScalar(arithMatch.group(1)!, seen);
      final op = arithMatch.group(2)!;
      final b = _resolveScalar(arithMatch.group(3)!, seen);
      if (a == null || b == null) return '#VALUE!';
      switch (op) {
        case '+':
          return _formatNum(a + b);
        case '-':
          return _formatNum(a - b);
        case '*':
          return _formatNum(a * b);
        case '/':
          return b == 0 ? '#DIV/0!' : _formatNum(a / b);
      }
    }

    final singleRef = parseCellRef(expr);
    if (singleRef != null) {
      return displayValue(singleRef.$1, singleRef.$2, visited: seen);
    }

    return '#FORMULA';
  }

  double? _resolveScalar(String token, Set<String> seen) {
    final direct = double.tryParse(token);
    if (direct != null) return direct;
    final ref = parseCellRef(token);
    if (ref == null) return null;
    final v = displayValue(ref.$1, ref.$2, visited: Set.of(seen));
    return double.tryParse(v);
  }

  List<double> _resolveRangeNumbers(String arg, Set<String> seen) {
    final values = <double>[];
    for (final part in arg.split(',')) {
      final p = part.trim();
      if (p.contains(':')) {
        final ends = p.split(':');
        if (ends.length != 2) continue;
        final start = parseCellRef(ends[0]);
        final end = parseCellRef(ends[1]);
        if (start == null || end == null) continue;
        final rMin = start.$1 < end.$1 ? start.$1 : end.$1;
        final rMax = start.$1 > end.$1 ? start.$1 : end.$1;
        final cMin = start.$2 < end.$2 ? start.$2 : end.$2;
        final cMax = start.$2 > end.$2 ? start.$2 : end.$2;
        for (var r = rMin; r <= rMax; r++) {
          for (var c = cMin; c <= cMax; c++) {
            final numVal = double.tryParse(displayValue(r, c, visited: Set.of(seen)));
            if (numVal != null) values.add(numVal);
          }
        }
      } else {
        final s = _resolveScalar(p, seen);
        if (s != null) values.add(s);
      }
    }
    return values;
  }

  static String _formatNum(double v) {
    if (v == v.roundToDouble()) return v.toInt().toString();
    return v.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
  }
}
