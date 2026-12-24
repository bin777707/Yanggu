import 'package:flutter/material.dart';
import '../models/office_document.dart';
import 'doc_type_icon.dart';

/// MD2 bottom sheet opened by the primary vermilion FAB.
class NewDocumentSheet extends StatelessWidget {
  final ValueChanged<OfficeDocType> onCreateType;
  final VoidCallback onImportFile;
  final VoidCallback onScanToPdf;

  const NewDocumentSheet({
    super.key,
    required this.onCreateType,
    required this.onImportFile,
    required this.onScanToPdf,
  });

  @override
  Widget build(BuildContext context) {
    final items = <_SheetAction>[
      _SheetAction(
        label: '新建文档',
        subtitle: 'Writer / MD',
        icon: const DocTypeIcon(type: OfficeDocType.writer, size: 46),
        onTap: () => onCreateType(OfficeDocType.writer),
      ),
      _SheetAction(
        label: '新建表格',
        subtitle: 'Sheet / CSV',
        icon: const DocTypeIcon(type: OfficeDocType.spreadsheet, size: 46),
        onTap: () => onCreateType(OfficeDocType.spreadsheet),
      ),
      _SheetAction(
        label: '新建演示',
        subtitle: 'Slides',
        icon: const DocTypeIcon(type: OfficeDocType.presentation, size: 46),
        onTap: () => onCreateType(OfficeDocType.presentation),
      ),
      _SheetAction(
        label: '新建笔记',
        subtitle: '随手速记',
        icon: const DocTypeIcon(type: OfficeDocType.note, size: 46),
        onTap: () => onCreateType(OfficeDocType.note),
      ),
      _SheetAction(
        label: '扫描转 PDF',
        subtitle: '图片合成',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_scan.svg', size: 46),
        onTap: onScanToPdf,
      ),
      _SheetAction(
        label: '导入文件',
        subtitle: 'DOCX/XLSX/PDF',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_folder.svg', size: 46),
        onTap: onImportFile,
      ),
    ];

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.shade400,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              '新建或导入',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
            ),
            const SizedBox(height: 16),
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: items.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 3,
                mainAxisSpacing: 14,
                crossAxisSpacing: 12,
                childAspectRatio: 0.96,
              ),
              itemBuilder: (ctx, i) {
                final item = items[i];
                return InkWell(
                  borderRadius: BorderRadius.circular(10),
                  onTap: () {
                    Navigator.of(context).pop();
                    item.onTap();
                  },
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      item.icon,
                      const SizedBox(height: 8),
                      Text(
                        item.label,
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        item.subtitle,
                        style: TextStyle(
                          fontSize: 11,
                          color: Theme.of(context).textTheme.bodySmall?.color,
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _SheetAction {
  final String label;
  final String subtitle;
  final Widget icon;
  final VoidCallback onTap;

  const _SheetAction({
    required this.label,
    required this.subtitle,
    required this.icon,
    required this.onTap,
  });
}
