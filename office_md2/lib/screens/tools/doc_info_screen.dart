import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../models/office_document.dart';
import '../../widgets/doc_type_icon.dart';

class DocInfoScreen extends StatelessWidget {
  final OfficeDocument document;

  const DocInfoScreen({super.key, required this.document});

  @override
  Widget build(BuildContext context) {
    final df = DateFormat('yyyy-MM-dd HH:mm:ss');
    final lines = document.content.isEmpty ? 0 : document.content.split('\n').length;
    final chars = document.content.length;

    return Scaffold(
      appBar: AppBar(title: const Text('文档信息')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  DocTypeIcon(type: document.type, size: 52),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          document.title,
                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${document.type.label} · .${document.extension}',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Column(
              children: [
                _InfoRow(label: '所属目录', value: document.folder),
                const Divider(height: 1),
                _InfoRow(label: '文件大小', value: document.displaySize),
                const Divider(height: 1),
                _InfoRow(label: '文本字符数', value: '$chars'),
                const Divider(height: 1),
                _InfoRow(label: '行数', value: '$lines'),
                const Divider(height: 1),
                _InfoRow(label: '创建时间', value: df.format(document.createdAt)),
                const Divider(height: 1),
                _InfoRow(label: '最后修改', value: df.format(document.updatedAt)),
                const Divider(height: 1),
                _InfoRow(label: '来源', value: document.isImported ? '本地导入' : '工作区新建'),
                if (document.localPath != null) ...[
                  const Divider(height: 1),
                  _InfoRow(label: '本地路径', value: document.localPath!),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;

  const _InfoRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 96,
            child: Text(
              label,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 13),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500),
            ),
          ),
        ],
      ),
    );
  }
}
