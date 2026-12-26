import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../bridge.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets.dart';

/// 漫画详情页：封面 + 资料 + 简介 + 章节列表（高度 48 沿用现 Android 尺寸）。
class MangaDetailsPage extends StatefulWidget {
  final MangaItem manga;
  final AetherRepository repo;

  const MangaDetailsPage({super.key, required this.manga, required this.repo});

  @override
  State<MangaDetailsPage> createState() => _MangaDetailsPageState();
}

class _MangaDetailsPageState extends State<MangaDetailsPage> {
  late Future<List<ChapterItem>> _future;
  bool _favorite = true;
  bool _descending = true; // 与仓库下发顺序一致：新在前

  @override
  void initState() {
    super.initState();
    _future = widget.repo.loadChapters(widget.manga.id);
  }

  void _openChapter(ChapterItem chapter, List<ChapterItem> all) {
    Navigator.of(context).push(
      aetherSlideRoute(
        ReaderPage(
          manga: widget.manga,
          repo: widget.repo,
          chapter: chapter,
          chapters: all,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    final m = widget.manga;
    return Scaffold(
      body: Column(
        children: [
          AetherTopBar(
            title: m.title,
            back: true,
            actions: [
              iconTap(
                Icons.share_rounded,
                () => toast(context, '演示版：分享由系统分享面板提供'),
                context,
                tooltip: '分享',
              ),
            ],
          ),
          Expanded(
            child: FutureBuilder<List<ChapterItem>>(
              future: _future,
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return Center(
                    child: CircularProgressIndicator(color: p.primary),
                  );
                }
                final chapters = snapshot.data ?? const <ChapterItem>[];
                final ordered = _descending
                    ? chapters
                    : chapters.reversed.toList();
                final firstUnread = chapters.where((c) => !c.read).toList();
                final startChapter = firstUnread.isNotEmpty
                    ? firstUnread.last
                    : (chapters.isNotEmpty ? chapters.first : null);
                return ListView(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        CoverArt(
                          seed: m.coverSeed,
                          title: m.title,
                          width: 112,
                          height: 150,
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                m.title,
                                style: Theme.of(context)
                                    .textTheme
                                    .headlineSmall,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                              const SizedBox(height: 6),
                              Text(
                                '${m.author} · ${m.sourceName}',
                                style: TextStyle(fontSize: 13, color: p.muted),
                              ),
                              const SizedBox(height: 8),
                              Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                children: [
                                  SoftPill(
                                    m.status,
                                    icon: Icons.info_outline_rounded,
                                  ),
                                  for (final c in m.categories) SoftPill(c),
                                  if (m.unreadChapters > 0)
                                    SoftPill(
                                      '未读 ${m.unreadChapters} 章',
                                      bg: p.primary.withValues(alpha: 0.16),
                                      fg: p.deep,
                                    ),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Text(
                                '更新于 ${m.updatedLabel} · 共 ${chapters.length} 章',
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: AetherButton(
                            label: startChapter == null ? '暂无章节' : '开始阅读',
                            icon: Icons.play_arrow_rounded,
                            onTap: startChapter == null
                                ? null
                                : () => _openChapter(startChapter, chapters),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: AetherButton(
                            label: _favorite ? '在书库中' : '加入书库',
                            icon: _favorite
                                ? Icons.bookmark_rounded
                                : Icons.bookmark_add_rounded,
                            ghost: !_favorite,
                            onTap: () async {
                              await widget.repo.toggleFavorite(m.id);
                              if (!context.mounted) return;
                              setState(() => _favorite = !_favorite);
                              toast(
                                context,
                                _favorite ? '已加入书库' : '已从书库移除（演示）',
                              );
                            },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    const SectionHeader('简介'),
                    const SizedBox(height: 8),
                    CardBox(
                      padding: const EdgeInsets.all(14),
                      child: Text(
                        m.intro,
                        style: Theme.of(context).textTheme.bodyMedium
                            ?.copyWith(height: 1.65),
                      ),
                    ),
                    const SizedBox(height: 18),
                    SectionHeader(
                      '章节',
                      actionLabel: _descending ? '最早优先' : '最新优先',
                      onAction: () =>
                          setState(() => _descending = !_descending),
                    ),
                    const SizedBox(height: 8),
                    if (ordered.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 24),
                        child: Center(
                          child: EmptyState(
                            icon: Icons.menu_book_outlined,
                            title: '暂无章节',
                            desc: '这个来源还没有返回章节列表。',
                          ),
                        ),
                      )
                    else
                      CardBox(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 4,
                        ),
                        child: Column(
                          children: [
                            for (var i = 0; i < ordered.length; i++) ...[
                              if (i > 0) Divider(height: 1, color: p.soft),
                              PressScale(
                                scale: 0.99,
                                onTap: () => _openChapter(ordered[i], chapters),
                                child: SizedBox(
                                  height: AetherDimens.chapterRowHeight,
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 30,
                                        height: 30,
                                        decoration: BoxDecoration(
                                          color: ordered[i].read
                                              ? p.soft
                                              : p.primary.withValues(
                                                  alpha: 0.16,
                                                ),
                                          shape: BoxShape.circle,
                                        ),
                                        child: Center(
                                          child: ordered[i].read
                                              ? Icon(
                                                  Icons.check_rounded,
                                                  size: 16,
                                                  color: p.muted,
                                                )
                                              : Text(
                                                  '${ordered[i].number}',
                                                  style: TextStyle(
                                                    fontSize: 11,
                                                    fontWeight: FontWeight.w700,
                                                    color: p.deep,
                                                  ),
                                                ),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Text(
                                          ordered[i].title,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            fontSize: 14,
                                            color: ordered[i].read
                                                ? p.muted
                                                : p.ink,
                                            fontWeight: ordered[i].read
                                                ? FontWeight.w400
                                                : FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                      if (ordered[i].downloaded)
                                        Icon(
                                          Icons.download_done_rounded,
                                          size: 17,
                                          color: p.deep,
                                        ),
                                      if (ordered[i].bookmarked) ...[
                                        const SizedBox(width: 6),
                                        Icon(
                                          Icons.bookmark_rounded,
                                          size: 17,
                                          color: p.deep,
                                        ),
                                      ],
                                      const SizedBox(width: 8),
                                      Text(
                                        ordered[i].dateLabel,
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: p.muted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// 阅读器：分页（PageView）/ 条漫（竖滚）双模式。
/// - 点按左/右 thirds 翻页（或上一/下一章），点中部切换顶底栏；
/// - 键盘 ←/→、空格翻页，Esc 由主壳层返回；
/// - 鼠标侧键后退/前进与 ←/→ 等价（分册 10 §10.3）。
class ReaderPage extends StatefulWidget {
  final MangaItem manga;
  final AetherRepository repo;
  final ChapterItem? chapter;
  final List<ChapterItem>? chapters;

  const ReaderPage({
    super.key,
    required this.manga,
    required this.repo,
    this.chapter,
    this.chapters,
  });

  @override
  State<ReaderPage> createState() => _ReaderPageState();
}

class _ReaderPageState extends State<ReaderPage> {
  List<ChapterItem> _chapters = const [];
  int _chapterIndex = 0;
  int _page = 0;
  bool _webtoon = true;
  bool _chrome = true;
  final PageController _pageController = PageController();
  final ScrollController _webtoonController = ScrollController();

  ChapterItem get _chapter {
    if (_chapters.isEmpty) {
      return widget.chapter ??
          ChapterItem(
            id: 'demo',
            mangaId: widget.manga.id,
            number: widget.manga.lastChapter,
            title: '第${widget.manga.lastChapter}话',
            dateLabel: '',
            read: false,
            downloaded: false,
            bookmarked: false,
            pageCount: 18,
          );
    }
    return _chapters[_chapterIndex.clamp(0, _chapters.length - 1)];
  }

  @override
  void initState() {
    super.initState();
    _webtoon =
        AetherScope.settingsOf(context).readerMode == ReaderDefaultMode.webtoon;
    final source = widget.chapters;
    if (source != null && source.isNotEmpty) {
      _chapters = source.reversed.toList(); // 升序：与翻章方向一致
      _chapterIndex = _indexOf(widget.chapter);
    } else {
      widget.repo.loadChapters(widget.manga.id).then((list) {
        if (!mounted) return;
        setState(() {
          _chapters = list.reversed.toList();
          _chapterIndex = _indexOf(widget.chapter);
        });
      });
    }
  }

  int _indexOf(ChapterItem? target) {
    if (target == null || _chapters.isEmpty) return _chapters.length - 1;
    final i = _chapters.indexWhere((c) => c.id == target.id);
    return i >= 0 ? i : _chapters.length - 1;
  }

  @override
  void dispose() {
    _pageController.dispose();
    _webtoonController.dispose();
    super.dispose();
  }

  void _nextPageOrChapter() {
    final total = _chapter.pageCount;
    if (!_webtoon && _page < total - 1) {
      _pageController.nextPage(
        duration: AetherMotion.fast,
        curve: AetherMotion.enterCurve,
      );
    } else if (_chapterIndex < _chapters.length - 1) {
      setState(() {
        _chapterIndex++;
        _page = 0;
      });
      _pageController.jumpToPage(0);
      toast(context, '下一章：${_chapter.title}');
    } else {
      toast(context, '已经是最后一页了');
    }
  }

  void _prevPageOrChapter() {
    if (!_webtoon && _page > 0) {
      _pageController.previousPage(
        duration: AetherMotion.fast,
        curve: AetherMotion.enterCurve,
      );
    } else if (_chapterIndex > 0) {
      setState(() {
        _chapterIndex--;
        _page = 0;
      });
      _pageController.jumpToPage(0);
      toast(context, '上一章：${_chapter.title}');
    } else {
      toast(context, '已经是第一页了');
    }
  }

  void _onTapZone(TapUpDetails details) {
    final w = context.size?.width ?? MediaQuery.sizeOf(context).width;
    final x = details.localPosition.dx;
    if (x < w / 3) {
      _prevPageOrChapter();
    } else if (x > w * 2 / 3) {
      _nextPageOrChapter();
    } else {
      setState(() => _chrome = !_chrome);
    }
  }

  KeyEventResult _onKey(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent) return KeyEventResult.ignored;
    final key = event.logicalKey;
    if (key == LogicalKeyboardKey.arrowRight ||
        key == LogicalKeyboardKey.space) {
      _nextPageOrChapter();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowLeft) {
      _prevPageOrChapter();
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    final p = pal(context);
    final chapter = _chapter;
    return Scaffold(
      backgroundColor: const Color(0xFF000000),
      body: Focus(
        autofocus: true,
        onKeyEvent: _onKey,
        child: Listener(
          onPointerDown: (event) {
            if (event.buttons == kBackMouseButton) _prevPageOrChapter();
            if (event.buttons == kForwardMouseButton) _nextPageOrChapter();
          },
          child: GestureDetector(
            onTapUp: _onTapZone,
            child: Column(
              children: [
                if (_chrome)
                  Container(
                    color: const Color(0xFF111111),
                    child: SafeArea(
                      bottom: false,
                      child: SizedBox(
                        height: 56,
                        child: Row(
                          children: [
                            IconButton(
                              icon: const Icon(
                                Icons.arrow_back_rounded,
                                color: Colors.white,
                              ),
                              tooltip: '返回 (Esc)',
                              onPressed: () => Navigator.maybePop(context),
                            ),
                            Expanded(
                              child: Text(
                                '${widget.manga.title} · ${chapter.title}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                            SizedBox(
                              width: 170,
                              child: Padding(
                                padding: const EdgeInsets.only(right: 8),
                                child: AetherSegmented(
                                  labels: const ['分页', '条漫'],
                                  index: _webtoon ? 1 : 0,
                                  onChanged: (i) =>
                                      setState(() => _webtoon = i == 1),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                Expanded(
                  child: _webtoon
                      ? _buildWebtoon(chapter)
                      : _buildPaged(chapter),
                ),
                if (_chrome)
                  Container(
                    color: const Color(0xFF111111),
                    child: SafeArea(
                      top: false,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
                        child: Row(
                          children: [
                            IconButton(
                              icon: const Icon(
                                Icons.skip_previous_rounded,
                                color: Colors.white,
                              ),
                              tooltip: '上一章',
                              onPressed: _chapterIndex > 0
                                  ? _prevPageOrChapter
                                  : null,
                            ),
                            Expanded(
                              child: Text(
                                _webtoon
                                    ? '${chapter.title}（条漫滚动）'
                                    : '第 ${_page + 1} / ${chapter.pageCount} 页',
                                textAlign: TextAlign.center,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: Colors.white70,
                                ),
                              ),
                            ),
                            Text(
                              '${_chapterIndex + 1}/${_chapters.isEmpty ? 1 : _chapters.length}',
                              style: TextStyle(fontSize: 12, color: p.muted),
                            ),
                            IconButton(
                              icon: const Icon(
                                Icons.skip_next_rounded,
                                color: Colors.white,
                              ),
                              tooltip: '下一章',
                              onPressed:
                                  _chapters.isEmpty ||
                                      _chapterIndex < _chapters.length - 1
                                  ? _nextPageOrChapter
                                  : null,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPaged(ChapterItem chapter) {
    return PageView.builder(
      controller: _pageController,
      itemCount: chapter.pageCount,
      onPageChanged: (i) => setState(() => _page = i),
      itemBuilder: (context, i) => _pagePanel(chapter, i, paged: true),
    );
  }

  Widget _buildWebtoon(ChapterItem chapter) {
    return ListView.builder(
      controller: _webtoonController,
      itemCount: chapter.pageCount,
      itemBuilder: (context, i) =>
          SizedBox(height: 430, child: _pagePanel(chapter, i)),
    );
  }

  /// 演示页：分镜框占位，正式版替换为真实页面图（图片组件圆角 12）。
  Widget _pagePanel(ChapterItem chapter, int page, {bool paged = false}) {
    final seed = chapter.number * 31 + page * 7;
    final tones = <Color>[
      const Color(0xFFE8E4DA),
      const Color(0xFFD9DEE2),
      const Color(0xFFE4DCD2),
      const Color(0xFFDDE3DC),
    ];
    final base = tones[seed.abs() % tones.length];
    return Padding(
      padding: EdgeInsets.fromLTRB(10, paged ? 12 : 6, 10, paged ? 12 : 6),
      child: Container(
        decoration: BoxDecoration(
          color: base,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Stack(
          children: [
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                children: [
                  Expanded(flex: 3, child: _panelBox(seed, taller: true)),
                  const SizedBox(height: 12),
                  Expanded(
                    flex: 2,
                    child: Row(
                      children: [
                        Expanded(child: _panelBox(seed + 1)),
                        const SizedBox(width: 12),
                        Expanded(child: _panelBox(seed + 2)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Positioned(
              right: 12,
              bottom: 10,
              child: Text(
                'P${page + 1}',
                style: TextStyle(
                  fontSize: 12,
                  color: Colors.black.withValues(alpha: 0.45),
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _panelBox(int seed, {bool taller = false}) {
    final fills = <Color>[
      const Color(0xFF9FB6C3),
      const Color(0xFFB7C9A8),
      const Color(0xFFC3B2A0),
      const Color(0xFFA8B8C9),
    ];
    return Container(
      decoration: BoxDecoration(
        color: fills[seed.abs() % fills.length].withValues(
          alpha: taller ? 0.85 : 0.65,
        ),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Colors.black.withValues(alpha: 0.12)),
      ),
      child: Center(
        child: Icon(
          Icons.image_outlined,
          color: Colors.black.withValues(alpha: 0.25),
          size: 26,
        ),
      ),
    );
  }
}
