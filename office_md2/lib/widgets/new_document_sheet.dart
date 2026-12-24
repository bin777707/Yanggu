import 'package:flutter/material.dart';
import 'doc_type_icon.dart';

/// MD2 bottom sheet opened by the primary coral-red FAB.
/// Launches native WPS v18.25.2 actions or imports real local documents verbatim.
class NewDocumentSheet extends StatelessWidget {
  final VoidCallback onNativeNewDoc;
  final VoidCallback onImportFile;
  final VoidCallback onNativeScan;
  final VoidCallback onNativeImg2Pdf;
  final VoidCallback onNativePdfHome;
  final VoidCallback onNativeScanQr;

  const NewDocumentSheet({
    super.key,
    required this.onNativeNewDoc,
    required this.onImportFile,
    required this.onNativeScan,
    required this.onNativeImg2Pdf,
    required this.onNativePdfHome,
    required this.onNativeScanQr,
  });

  @override
  Widget build(BuildContext context) {
    final items = <_SheetAction>[
      _SheetAction(
        label: '原版新建',
        subtitle: 'WPS 新建文档',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_writer.svg', size: 46),
        onTap: onNativeNewDoc,
      ),
      _SheetAction(
        label: '导入文件',
        subtitle: 'DOCX/XLSX/PPT/PDF',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_folder.svg', size: 46),
        onTap: onImportFile,
      ),
      _SheetAction(
        label: '智能扫描',
        subtitle: 'v18 边缘检测',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_scan.svg', size: 46),
        onTap: onNativeScan,
      ),
      _SheetAction(
        label: '图片转 PDF',
        subtitle: '原版引擎合成',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_pdf.svg', size: 46),
        onTap: onNativeImg2Pdf,
      ),
      _SheetAction(
        label: 'PDF 主页',
        subtitle: '阅读/批注/转换',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_note.svg', size: 46),
        onTap: onNativePdfHome,
      ),
      _SheetAction(
        label: '扫二维码',
        subtitle: '原版扫码入口',
        icon: const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_text.svg', size: 46),
        onTap: onNativeScanQr,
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
              '导入或调用原版引擎',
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
                childAspectRatio: 0.94,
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
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 10.5,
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
