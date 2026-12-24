import 'dart:io';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../services/document_repository.dart';
import '../../services/ooxml_parser.dart';
import '../../theme/app_theme.dart';
import '../editors/pdf_viewer_screen.dart';

/// Clean local Image -> PDF compiler (replaces legacy 0.95 MB `libscanner.so`
/// + bloated `cn/wps/moffice/main/scan` ad-gated toolkit).
class ScanToPdfScreen extends StatefulWidget {
  final DocumentRepository repository;

  const ScanToPdfScreen({super.key, required this.repository});

  @override
  State<ScanToPdfScreen> createState() => _ScanToPdfScreenState();
}

class _ScanToPdfScreenState extends State<ScanToPdfScreen> {
  final _titleCtrl = TextEditingController(text: '扫描文档');
  final List<(String name, Uint8List bytes)> _images = [];
  bool _generating = false;

  @override
  void dispose() {
    _titleCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickImages() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.image,
      allowMultiple: true,
      withData: true,
    );
    if (result == null) return;
    final picked = <(String, Uint8List)>[];
    for (final f in result.files) {
      var bytes = f.bytes;
      if (bytes == null && f.path != null) {
        bytes = await File(f.path!).readAsBytes();
      }
      if (bytes != null) {
        picked.add((f.name, bytes));
      }
    }
    if (mounted && picked.isNotEmpty) {
      setState(() => _images.addAll(picked));
    }
  }

  Future<void> _buildPdf() async {
    if (_images.isEmpty) return;
    setState(() => _generating = true);
    try {
      final title = _titleCtrl.text.trim().isEmpty ? '扫描文档' : _titleCtrl.text.trim();
      final pdfBytes = await OoxmlParser.imagesToPdf(
        _images.map((e) => e.$2).toList(),
        title: title,
      );
      final saved = await widget.repository.saveGeneratedPdf(
        title: title,
        pdfBytes: pdfBytes,
      );
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => PdfViewerScreen(document: saved)),
      );
    } finally {
      if (mounted) setState(() => _generating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('扫描转 PDF')),
      body: Column(
        children: [
          Container(height: 2, color: AppColors.scanTeal),
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              controller: _titleCtrl,
              decoration: const InputDecoration(
                labelText: '输出 PDF 文件名',
                prefixIcon: Icon(Icons.description_outlined),
              ),
            ),
          ),
          Expanded(
            child: _images.isEmpty
                ? Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.document_scanner_outlined, size: 64, color: AppColors.scanTeal),
                        const SizedBox(height: 12),
                        const Text('选择一张或多张图片合成 PDF'),
                        const SizedBox(height: 16),
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppColors.scanTeal,
                            foregroundColor: Colors.white,
                          ),
                          icon: const Icon(Icons.add_photo_alternate_outlined),
                          label: const Text('选择图片'),
                          onPressed: _pickImages,
                        ),
                      ],
                    ),
                  )
                : GridView.builder(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    itemCount: _images.length,
                    gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 3,
                      crossAxisSpacing: 8,
                      mainAxisSpacing: 8,
                    ),
                    itemBuilder: (ctx, i) {
                      return Stack(
                        fit: StackFit.expand,
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(8),
                            child: Image.memory(_images[i].$2, fit: BoxFit.cover),
                          ),
                          Positioned(
                            right: 4,
                            top: 4,
                            child: CircleAvatar(
                              radius: 12,
                              backgroundColor: Colors.black54,
                              child: IconButton(
                                padding: EdgeInsets.zero,
                                icon: const Icon(Icons.close, size: 14, color: Colors.white),
                                onPressed: () => setState(() => _images.removeAt(i)),
                              ),
                            ),
                          ),
                          Positioned(
                            left: 6,
                            bottom: 6,
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.black54,
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(
                                '${i + 1}',
                                style: const TextStyle(color: Colors.white, fontSize: 11),
                              ),
                            ),
                          ),
                        ],
                      );
                    },
                  ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      icon: const Icon(Icons.add_photo_alternate_outlined),
                      label: const Text('继续添加'),
                      onPressed: _pickImages,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.scanTeal,
                        foregroundColor: Colors.white,
                      ),
                      icon: _generating
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(Icons.picture_as_pdf_outlined),
                      label: Text('生成 PDF (${_images.length})'),
                      onPressed: (_images.isEmpty || _generating) ? null : _buildPdf,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
