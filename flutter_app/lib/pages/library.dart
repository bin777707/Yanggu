import 'package:flutter/material.dart';

import '../bridge.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';

/// 书库页：对应现 Android 的收藏（FAVORITES）主阵地。
/// - 顶部分段控件切换网格/列表（分册的时光足迹↔日记卡片同构）；
/// - 横滑速度 ≥300 切换视图（分册 10 §10.1 时光页同阈值）；
/// - ←/→ 在无路由推入时由主壳层转发到 [toggleView]。
class LibraryPage extends StatefulWidget {
  final AetherRepository repo;
  final bool railVisible;
  final ValueChanged<MangaItem> onOpenManga;
  final VoidCallback onOpenSearch;

  const LibraryPage({
    super.key,
    required this.repo,
    required this.railVisible,
    required this.onOpenManga,
    required this.onOpenSearch,
  });

  @override
  LibraryPageState createState() => LibraryPageState();
}

class LibraryPageState extends State<LibraryPage> {
  int _view = 0; // 0 网格 1 列表
  int _category = 0;
  late Future<List<MangaItem>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.repo.loadLibrary();
  }

  /// 主壳层方向键转发入口；seedResp 恒为 true 表示已处理。
  bool toggleView(int dir) {
    setState(() => _view = dir < 0 ? 0 : 1);
    return true;
  }

  Future<void> _reload() async {
    setState(() => _future = widget.repo.loadLibrary());
    await _future;
  }

  List<String> _categories(List<MangaItem> items) {
    final seen = <String>{};
    for (final m in items) {
      seen.addAll(m.categories);
    }
    return ['全部', ...seen];
  }

  List<MangaItem> _filtered(List<MangaItem> items, List<String> cats) {
    if (_category == 0 || _category >= cats.length) return items;
    final c = cats[_category];
    return items.where((m) => m.categories.contains(c)).toList();
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    return Column(
      children: [
        AetherTopBar(
          title: 'Aether',
          brand: true,
          actions: [
            iconTap(
              Icons.search_rounded,
              widget.onOpenSearch,
              context,
              tooltip: '搜索 (Ctrl+F)',
            ),
            iconTap(
              Icons.tune_rounded,
              () => toast(context, '排序与筛选在正式版由桥接层提供'),
              context,
              tooltip: '排序',
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
          child: AetherSegmented(
            labels: const ['网格', '列表'],
            index: _view,
            onChanged: (i) => setState(() => _view = i),
          ),
        ),
        const SizedBox(height: 10),
        Expanded(
          child: FutureBuilder<List<MangaItem>>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CircularProgressIndicator(color: p.primary),
                      const SizedBox(height: 14),
                      Text(
                        '正在加载书库…',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                );
              }
              if (snapshot.hasError || !snapshot.hasData) {
                return Center(
                  child: EmptyState(
                    icon: Icons.cloud_off_rounded,
                    title: '书库加载失败',
                    desc: '数据源暂时不可用，检查后重试。',
                    actionLabel: '重试',
                    onAction: _reload,
                  ),
                );
              }
              final items = snapshot.data!;
              final cats = _categories(items);
              final filtered = _filtered(items, cats);
              return Column(
                children: [
                  SizedBox(
                    height: 44,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      itemCount: cats.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 8),
                      itemBuilder: (context, i) {
                        return Center(
                          child: AetherChoiceChip(
                            label: cats[i],
                            active: _category == i,
                            onTap: () => setState(() => _category = i),
                          ),
                        );
                      },
                    ),
                  ),
                  const SizedBox(height: 6),
                  Expanded(
                    child: filtered.isEmpty
                        ? Center(
                            child: EmptyState(
                              icon: Icons.menu_book_outlined,
                              title: '这个分类还没有漫画',
                              desc: '换个分类看看，或者去探索页添加来源。',
                              actionLabel: '清除筛选',
                              onAction: () => setState(() => _category = 0),
                            ),
                          )
                        : GestureDetector(
                            onHorizontalDragEnd: (details) {
                              final v = details.primaryVelocity ?? 0;
                              if (v.abs() >= 300) {
                                toggleView(v < 0 ? 1 : 0);
                              }
                            },
                            child: AetherSlideSwitcher(
                              index: _view,
                              children: [
                                _buildGrid(filtered),
                                _buildList(filtered),
                              ],
                            ),
                          ),
                  ),
                ],
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildGrid(List<MangaItem> items) {
    return RefreshIndicator(
      color: pal(context).primary,
      onRefresh: _reload,
      child: GridView.builder(
        padding: EdgeInsets.fromLTRB(
          16,
          8,
          16,
          bottomBarSpace(context, railVisible: widget.railVisible),
        ),
        gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
          maxCrossAxisExtent: 148,
          crossAxisSpacing: 12,
          mainAxisSpacing: 14,
          childAspectRatio: 0.60,
        ),
        itemCount: items.length,
        itemBuilder: (context, i) {
          final m = items[i];
          return WaterfallIn(
            index: i,
            child: MangaGridCard(manga: m, onTap: () => widget.onOpenManga(m)),
          );
        },
      ),
    );
  }

  Widget _buildList(List<MangaItem> items) {
    return RefreshIndicator(
      color: pal(context).primary,
      onRefresh: _reload,
      child: ListView.separated(
        padding: EdgeInsets.fromLTRB(
          16,
          8,
          16,
          bottomBarSpace(context, railVisible: widget.railVisible),
        ),
        itemCount: items.length,
        separatorBuilder: (_, _) => const SizedBox(height: 6),
        itemBuilder: (context, i) {
          final m = items[i];
          return WaterfallIn(
            index: i,
            child: MangaListRow(
              manga: m,
              subtitle: '${m.author} · 更新于 ${m.updatedLabel}',
              onTap: () => widget.onOpenManga(m),
            ),
          );
        },
      ),
    );
  }
}
