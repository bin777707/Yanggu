import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/office_document.dart';
import 'doc_type_icon.dart';

String formatRelativeTime(DateTime dt) {
  final diff = DateTime.now().difference(dt);
  if (diff.inMinutes < 1) return '刚刚';
  if (diff.inMinutes < 60) return '${diff.inMinutes} 分钟前';
  if (diff.inHours < 24) return '${diff.inHours} 小时前';
  if (diff.inDays < 7) return '${diff.inDays} 天前';
  return DateFormat('yyyy-MM-dd').format(dt);
}

class DocumentListTile extends StatelessWidget {
  final OfficeDocument doc;
  final VoidCallback onTap;
  final VoidCallback onToggleStar;
  final VoidCallback onMore;

  const DocumentListTile({
    super.key,
    required this.doc,
    required this.onTap,
    required this.onToggleStar,
    required this.onMore,
  });

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          child: Row(
            children: [
              DocTypeIcon(type: doc.type, size: 42),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      doc.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.titleSmall?.copyWith(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${doc.extension.toUpperCase()} · ${doc.displaySize} · ${formatRelativeTime(doc.updatedAt)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodySmall?.copyWith(fontSize: 12),
                    ),
                  ],
                ),
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                tooltip: doc.isStarred ? '取消星标' : '星标',
                icon: Icon(
                  doc.isStarred ? Icons.star_rounded : Icons.star_border_rounded,
                  color: doc.isStarred ? const Color(0xFFF4B400) : Colors.grey,
                  size: 22,
                ),
                onPressed: onToggleStar,
              ),
              IconButton(
                visualDensity: VisualDensity.compact,
                tooltip: '更多操作',
                icon: const Icon(Icons.more_vert, size: 20),
                onPressed: onMore,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class DocumentGridCard extends StatelessWidget {
  final OfficeDocument doc;
  final VoidCallback onTap;
  final VoidCallback onMore;

  const DocumentGridCard({
    super.key,
    required this.doc,
    required this.onTap,
    required this.onMore,
  });

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(8),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  DocTypeIcon(type: doc.type, size: 42),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                    icon: const Icon(Icons.more_vert, size: 18),
                    onPressed: onMore,
                  ),
                ],
              ),
              const Spacer(),
              Text(
                doc.title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: textTheme.titleSmall?.copyWith(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 4),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      '${doc.extension.toUpperCase()} · ${formatRelativeTime(doc.updatedAt)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodySmall?.copyWith(fontSize: 11.5),
                    ),
                  ),
                  if (doc.isStarred)
                    const Icon(Icons.star_rounded, color: Color(0xFFF4B400), size: 15),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
