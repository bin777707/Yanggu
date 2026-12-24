import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:printing/printing.dart';

import '../../models/office_document.dart';
import '../../theme/app_theme.dart';

/// Clean MD2 PDF Viewer backed by the maintained `printing` plugin
/// (replacing the legacy 7.56 MB 32-bit `libkwopdf.so` binary).
class PdfViewerScreen extends StatelessWidget {
  final OfficeDocument document;

  const PdfViewerScreen({super.key, required this.document});

  Future<Uint8List?> _loadBytes() async {
    if (document.localPath == null) return null;
    final f = File(document.localPath!);
    if (!await f.exists()) return null;
    return f.readAsBytes();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(document.title),
      ),
      body: Column(
        children: [
          Container(height: 2, color: AppColors.pdfRed),
          Expanded(
            child: FutureBuilder<Uint8List?>(
              future: _loadBytes(),
              builder: (ctx, snap) {
                if (snap.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }
                final bytes = snap.data;
                if (bytes == null) {
                  return const Center(
                    child: Padding(
                      padding: EdgeInsets.all(24),
                      child: Text(
                        '未找到本地 PDF 文件。\n可通过「导入文件」或「扫描转 PDF」添加。',
                        textAlign: TextAlign.center,
                      ),
                    ),
                  );
                }
                return PdfPreview(
                  build: (_) async => bytes,
                  pdfFileName: '${document.title}.pdf',
                  canChangeOrientation: false,
                  canChangePageFormat: false,
                  canDebug: false,
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
