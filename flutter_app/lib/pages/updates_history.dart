import 'package:flutter/material.dart';

import '../bridge.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'detail_reader.dart';

/// 更新页：按日期分组的章节更新（现 NavItem.UPDATED 的 Flutter 落点）。
class UpdatesPage extends StatefulWidget {
  final AetherRepository repo;
  final bool railVisible;

  const UpdatesPage({super.key, required this.repo, required this.railVisible});

  @override
  State<UpdatesPage> createState() => _UpdatesPageState();
}

class _UpdatesPageState extends State<UpdatesPage> {
  late Future<(List<UpdateGroup>, Map<String, MangaItem>)> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<(List<UpdateGroup>, Map<String, MangaItem>)> _load() async {
    final results = await Future.wait([
      widget.repo.loadUpdates(),
      widget.repo.loadLibrary(),
    ]);
    final groups = results[0] as List<UpdateGroup>;
    final library = results[1] as List<MangaItem>;
    return (groups, {for (final m in library) m.id: m});
  }

  Future<void> _reload() async {
    setState(() => _future = _load());
    await _future;
  }

  void _open(MangaItem manga, ChapterItem chapter) {
    Navigator.of(context).push(
      aetherSlideRoute(
        ReaderPage(manga: manga, repo: widget.repo, chapter: chapter),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Column(
      children: [
        AetherTopBar(
          title: '更新',
          actions: [
            iconTap(Icons.refresh_rounded, _reload, context, tooltip: '刷新'),
          ],
        ),
        Expanded(
          child: FutureBuilder<(List<UpdateGroup>, Map<String, MangaItem>)>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return Center(
                  child: CircularProgressIndicator(color: p.primary),
                );
              }
              final data = snapshot.data;
              if (data == null || data.$1.isEmpty) {
                return Center(
                  child: EmptyState(
                    icon: Icons.new_releases_outlined,
                    title: '暂时没有更新',
                    desc: '订阅的漫画有新章节时，会在这里按日期整理好。',
                    actionLabel: '再看看',
                    onAction: _reload,
                  ),
                );
              }
              final (groups, byId) = data;
              return RefreshIndicator(
                color: p.primary,
                onRefresh: _reload,
                child: ListView(
                  padding: EdgeInsets.fromLTRB(
                    16,
                    4,
                    16,
                    bottomBarSpace(context, railVisible: widget.railVisible),
                  ),
                  children: [
                    for (final group in groups) ...[
                      Padding(
                        padding: const EdgeInsets.only(top: 10, bottom: 8),
                        child: Row(
                          children: [
                            SoftPill(
                              group.dateLabel,
                              icon: Icons.today_rounded,
                            ),
                            const SizedBox(width: 8),
                            Text(
                              '${group.chapters.length} 章',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                      CardBox(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 4,
                        ),
                        child: Column(
                          children: [
                            for (var i = 0; i < group.chapters.length; i++) ...[
                              if (i > 0) Divider(height: 1, color: p.soft),
                              _chapterRow(context, group.chapters[i], byId),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _chapterRow(
    BuildContext context,
    ChapterItem chapter,
    Map<String, MangaItem> byId,
  ) {
    final p = pal(context);
    final manga = byId[chapter.mangaId];
    final title = manga?.title ?? '未知漫画';
    return PressScale(
      scale: 0.99,
      onTap: manga == null ? null : () => _open(manga, chapter),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          children: [
            CoverArt(
              seed: manga?.coverSeed ?? chapter.number,
              title: title,
              width: 46,
              height: 62,
              showTitle: false,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: p.ink,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    chapter.title,
                    style: TextStyle(fontSize: 13, color: p.muted),
                  ),
                ],
              ),
            ),
            if (chapter.downloaded)
              Icon(Icons.download_done_rounded, size: 18, color: p.deep),
            if (chapter.bookmarked) ...[
              const SizedBox(width: 8),
              Icon(Icons.bookmark_rounded, size: 18, color: p.deep),
            ],
            const SizedBox(width: 6),
            if (!chapter.read)
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: p.primary,
                  shape: BoxShape.circle,
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// 历史页：现 NavItem.HISTORY。删除走确认框，默认焦点取消（V18）。
class HistoryPage extends StatefulWidget {
  final AetherRepository repo;
  final bool railVisible;

  const HistoryPage({super.key, required this.repo, required this.railVisible});

  @override
  State<HistoryPage> createState() => _HistoryPageState();
}

class _HistoryPageState extends State<HistoryPage> {
  late Future<List<HistoryEntry>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.repo.loadHistory();
  }

  Future<void> _reload() async {
    setState(() => _future = widget.repo.loadHistory());
    await _future;
  }

  Future<void> _remove(HistoryEntry entry) async {
    final ok = await confirmDialog(
      context,
      '移除历史记录',
      '将「${entry.manga.title}」从阅读历史中移除？不会删除已下载的章节。',
      confirmLabel: '移除',
      danger: true,
    );
    if (!ok || !mounted) return;
    await widget.repo.removeHistory(entry.manga.id);
    await _reload();
    if (mounted) toast(context, '已移除历史记录');
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Column(
      children: [
        AetherTopBar(
          title: '历史',
          actions: [
            iconTap(
              Icons.delete_sweep_outlined,
              () async {
                final ok = await confirmDialog(
                  context,
                  '清空历史',
                  '清空全部阅读历史？此操作无法撤销。',
                  confirmLabel: '清空',
                  danger: true,
                );
                if (!ok || !context.mounted) return;
                toast(context, '演示版：清空动作由桥接层执行');
              },
              context,
              tooltip: '清空历史',
            ),
          ],
        ),
        Expanded(
          child: FutureBuilder<List<HistoryEntry>>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return Center(
                  child: CircularProgressIndicator(color: p.primary),
                );
              }
              final items = snapshot.data ?? const <HistoryEntry>[];
              if (items.isEmpty) {
                return Center(
                  child: EmptyState(
                    icon: Icons.history_rounded,
                    title: '还没有阅读记录',
                    desc: '打开任意一章开始阅读，进度会出现在这里。',
                    actionLabel: '去书库',
                    onAction: _reload,
                  ),
                );
              }
              return RefreshIndicator(
                color: p.primary,
                onRefresh: _reload,
                child: ListView.separated(
                  padding: EdgeInsets.fromLTRB(
                    16,
                    4,
                    16,
                    bottomBarSpace(context, railVisible: widget.railVisible),
                  ),
                  itemCount: items.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (context, i) {
                    final e = items[i];
                    return CardBox(
                      onTap: () => Navigator.of(context).push(
                        aetherSlideRoute(
                          ReaderPage(manga: e.manga, repo: widget.repo),
                        ),
                      ),
                      child: Row(
                        children: [
                          CoverArt(
                            seed: e.manga.coverSeed,
                            title: e.manga.title,
                            width: 58,
                            height: 78,
                            showTitle: false,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  e.manga.title,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.w700,
                                    color: p.ink,
                                  ),
                                ),
                                const SizedBox(height: 3),
                                Text(
                                  '第${e.chapterNumber}话 · ${e.timeLabel}',
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    color: p.muted,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(999),
                                  child: LinearProgressIndicator(
                                    value: e.progress,
                                    minHeight: 5,
                                    backgroundColor: p.soft,
                                    valueColor: AlwaysStoppedAnimation(
                                      p.primary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          iconTap(
                            Icons.delete_outline_rounded,
                            () => _remove(e),
                            context,
                            color: p.muted,
                            tooltip: '移除记录',
                          ),
                        ],
                      ),
                    );
                  },
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
