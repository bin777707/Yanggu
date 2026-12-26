import 'package:flutter/material.dart';

import '../bridge.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';
import 'detail_reader.dart';

/// 探索页：现 NavItem.EXPLORE（来源浏览）。
/// 本地目录 / 书签 / Feed 三个现导航项收纳为页内入口，不占用底部标签位（见 README 的 IA 对照）。
class ExplorePage extends StatefulWidget {
  final AetherRepository repo;
  final bool railVisible;
  final VoidCallback onOpenSearch;

  const ExplorePage({
    super.key,
    required this.repo,
    required this.railVisible,
    required this.onOpenSearch,
  });

  @override
  State<ExplorePage> createState() => _ExplorePageState();
}

class _ExplorePageState extends State<ExplorePage> {
  late Future<List<SourceItem>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.repo.loadSources();
  }

  Future<void> _reload() async {
    setState(() => _future = widget.repo.loadSources());
    await _future;
  }

  void _openSimple(String title, IconData icon, String desc) {
    Navigator.of(context).push(
      aetherSlideRoute(
        SimplePlaceholderPage(title: title, icon: icon, desc: desc),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Column(
      children: [
        AetherTopBar(
          title: '探索',
          actions: [
            iconTap(Icons.refresh_rounded, _reload, context, tooltip: '刷新来源'),
          ],
        ),
        Expanded(
          child: FutureBuilder<List<SourceItem>>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return Center(
                  child: CircularProgressIndicator(color: p.primary),
                );
              }
              final sources = snapshot.data ?? const <SourceItem>[];
              final installed = sources.where((s) => s.installed).toList();
              final available = sources.where((s) => !s.installed).toList();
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
                    // 全宽搜索入口（点击推入搜索页；桌面 Ctrl+F 等价）
                    PressScale(
                      scale: 0.99,
                      onTap: widget.onOpenSearch,
                      child: Container(
                        height: 50,
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        decoration: BoxDecoration(
                          color: p.soft.withValues(alpha: 0.55),
                          borderRadius: BorderRadius.circular(
                            AetherDimens.fieldRadius,
                          ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.search_rounded,
                              size: 20,
                              color: p.muted,
                            ),
                            const SizedBox(width: 10),
                            Text(
                              '搜索漫画、作者或标签…',
                              style: TextStyle(fontSize: 15, color: p.muted),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        _shortcut(
                          context,
                          Icons.storage_rounded,
                          '本地目录',
                          () => _openSimple(
                            '本地目录',
                            Icons.storage_rounded,
                            '设备本地的漫画会按目录整理在这里。正式版由桥接层扫描本地文件。',
                          ),
                        ),
                        const SizedBox(width: 10),
                        _shortcut(
                          context,
                          Icons.bookmark_rounded,
                          '书签',
                          () => _openSimple(
                            '书签',
                            Icons.bookmark_rounded,
                            '标记的章节与页面会出现在这里。',
                          ),
                        ),
                        const SizedBox(width: 10),
                        _shortcut(
                          context,
                          Icons.rss_feed_rounded,
                          'Feed',
                          () => _openSimple(
                            'Feed',
                            Icons.rss_feed_rounded,
                            '追踪账号的更新动态（需先在设置中开启追踪）。',
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    const SectionHeader('已安装来源'),
                    const SizedBox(height: 10),
                    CardBox(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 4,
                      ),
                      child: Column(
                        children: [
                          for (var i = 0; i < installed.length; i++) ...[
                            if (i > 0) Divider(height: 1, color: p.soft),
                            _sourceRow(context, installed[i]),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                    const SectionHeader('可安装来源'),
                    const SizedBox(height: 10),
                    CardBox(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 4,
                      ),
                      child: Column(
                        children: [
                          for (var i = 0; i < available.length; i++) ...[
                            if (i > 0) Divider(height: 1, color: p.soft),
                            _sourceRow(context, available[i]),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      '来源的解析由保留的 parsers 层负责，Flutter 只呈现界面。',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _shortcut(
    BuildContext context,
    IconData icon,
    String label,
    VoidCallback onTap,
  ) {
    final p = pal(context);
    return Expanded(
      child: PressScale(
        scale: 0.96,
        onTap: onTap,
        child: Container(
          height: 74,
          decoration: BoxDecoration(
            color: p.card,
            borderRadius: BorderRadius.circular(AetherDimens.cardRadius),
            boxShadow: const [
              BoxShadow(
                color: Color(0x14000000),
                blurRadius: 12,
                offset: Offset(0, 4),
              ),
            ],
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 24, color: p.deep),
              const SizedBox(height: 6),
              Text(
                label,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: p.ink,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _sourceRow(BuildContext context, SourceItem source) {
    final p = pal(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: p.soft,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Center(
              child: Text(
                source.name.isEmpty ? '?' : source.name.characters.first,
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: p.deep,
                ),
              ),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  source.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: p.ink,
                  ),
                ),
                const SizedBox(height: 4),
                Wrap(
                  spacing: 6,
                  children: [
                    SoftPill(source.languageLabel),
                    if (source.supportsLatest) const SoftPill('最新'),
                  ],
                ),
              ],
            ),
          ),
          if (source.installed)
            iconTap(
              source.pinned ? Icons.push_pin_rounded : Icons.push_pin_outlined,
              () async {
                await widget.repo.setSourcePinned(source.id, !source.pinned);
                await _reload();
                if (context.mounted) {
                  toast(context, source.pinned ? '已取消置顶' : '已置顶来源');
                }
              },
              context,
              color: source.pinned ? p.primary : p.muted,
              tooltip: source.pinned ? '取消置顶' : '置顶',
            )
          else
            AetherButton(
              label: '安装',
              onTap: () => toast(context, '演示版：安装动作由桥接层执行'),
            ),
        ],
      ),
    );
  }
}

/// 搜索页（Ctrl+F / 书库搜索钮进入）：全宽搜索框 + 结果列表（分册 08 §8.6）。
class SearchPage extends StatefulWidget {
  final AetherRepository repo;

  const SearchPage({super.key, required this.repo});

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  final TextEditingController _controller = TextEditingController();
  List<MangaItem> _results = const [];
  bool _searched = false;
  bool _loading = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _run() async {
    final q = _controller.text.trim();
    if (q.isEmpty) {
      toast(context, '先输入一点内容吧');
      return;
    }
    setState(() => _loading = true);
    final r = await widget.repo.search(q);
    if (!mounted) return;
    setState(() {
      _results = r;
      _searched = true;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Scaffold(
      body: Column(
        children: [
          const AetherTopBar(title: '搜索', back: true),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
            child: AetherField(
              controller: _controller,
              hint: '输入标题、作者或标签，回车搜索',
              autofocus: true,
              prefixIcon: Icons.search_rounded,
              textInputAction: TextInputAction.search,
              onSubmitted: _run,
            ),
          ),
          Expanded(
            child: _loading
                ? Center(child: CircularProgressIndicator(color: p.primary))
                : !_searched
                ? Center(
                    child: EmptyState(
                      icon: Icons.search_rounded,
                      title: '想找哪部漫画？',
                      desc: '输入标题、作者或标签，按回车开始搜索。',
                    ),
                  )
                : _results.isEmpty
                ? Center(
                    child: EmptyState(
                      icon: Icons.search_off_rounded,
                      title: '没有找到结果',
                      desc: '换个关键词试试，或去探索页安装更多来源。',
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                    itemCount: _results.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 6),
                    itemBuilder: (context, i) {
                      final m = _results[i];
                      return MangaListRow(
                        manga: m,
                        subtitle: '${m.author} · ${m.sourceName}',
                        onTap: () => Navigator.of(context).push(
                          aetherSlideRoute(
                            MangaDetailsPage(manga: m, repo: widget.repo),
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

/// 占位页：本地目录/书签/Feed 等入口页的统一骨架。
class SimplePlaceholderPage extends StatelessWidget {
  final String title;
  final IconData icon;
  final String desc;

  const SimplePlaceholderPage({
    super.key,
    required this.title,
    required this.icon,
    required this.desc,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Column(
        children: [
          AetherTopBar(title: title, back: true),
          Expanded(
            child: Center(
              child: EmptyState(icon: icon, title: title, desc: desc),
            ),
          ),
        ],
      ),
    );
  }
}
