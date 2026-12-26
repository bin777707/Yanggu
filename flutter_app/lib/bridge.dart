import 'dart:async';

import 'models.dart';

/// 数据桥接接口 —— UI 全局重做后的唯一数据入口。
///
/// 正式架构（见 README_FLUTTER_UI.md「数据源接入路线」）：
/// - Android：Flutter 宿主内通过 MethodChannel/EventChannel 调用保留的
///   Kotlin 层（parsers 1256 源 + DB + 下载），本文件方法一一对应通道方法。
/// - Windows：同一接口由 Dart 侧车实现（随附本地服务调用 JVM 解析层），
///   UI 代码不感知平台差异。
///
/// 当前交付：[MockAetherRepository] 提供可离线预览的演示数据，
/// 06 分册的「耗时的活放后台、界面立刻给反馈」原则在此同样成立：
/// 每个方法先让出一帧，再回数据。
abstract class AetherRepository {
  Future<List<MangaItem>> loadLibrary();
  Future<List<UpdateGroup>> loadUpdates();
  Future<List<HistoryEntry>> loadHistory();
  Future<List<SourceItem>> loadSources();
  Future<List<ChapterItem>> loadChapters(String mangaId);
  Future<List<MangaItem>> search(String query);
  Future<void> toggleFavorite(String mangaId);
  Future<void> removeHistory(String mangaId);
  Future<void> setSourcePinned(String sourceId, bool pinned);
}

const List<MangaItem> mockLibrary = [
  MangaItem(
    id: 'm1',
    title: '雾港夜话',
    author: '林晚舟',
    sourceName: '晨星漫画',
    status: '连载中',
    intro: '雾气笼罩的港口小镇，守灯人与归来的旧友之间，一段被潮汐改写的约定。',
    categories: ['剧情', '治愈'],
    unreadChapters: 3,
    lastChapter: 128,
    updatedLabel: '12月26日',
    coverSeed: 11,
  ),
  MangaItem(
    id: 'm2',
    title: '纸上星河',
    author: '顾青禾',
    sourceName: '纸飞机ACG',
    status: '连载中',
    intro: '天文台的实习生在旧手稿里读到尚未发生的星图，逐页追踪跨越百年的预言。',
    categories: ['科幻', '悬疑'],
    unreadChapters: 7,
    lastChapter: 64,
    updatedLabel: '12月26日',
    coverSeed: 23,
  ),
  MangaItem(
    id: 'm3',
    title: '山有灵兮',
    author: '沈砚',
    sourceName: '晨星漫画',
    status: '已完结',
    intro: '山神末裔与下山历练的少女，在四季轮换中守护一方水土的灵气。',
    categories: ['国漫', '奇幻'],
    unreadChapters: 0,
    lastChapter: 210,
    updatedLabel: '12月20日',
    coverSeed: 37,
  ),
  MangaItem(
    id: 'm4',
    title: '厨房里的四季',
    author: '唐小满',
    sourceName: '小岛食堂',
    status: '连载中',
    intro: '老街小馆的四季菜单，每道菜都藏着一位客人的小秘密。',
    categories: ['日常', '治愈'],
    unreadChapters: 1,
    lastChapter: 42,
    updatedLabel: '12月25日',
    coverSeed: 41,
  ),
  MangaItem(
    id: 'm5',
    title: '无声列车',
    author: '贺川',
    sourceName: '纸飞机ACG',
    status: '连载中',
    intro: '末班列车只载心事，乘务员每天倾听一个陌生人的故事。',
    categories: ['剧情', '单元剧'],
    unreadChapters: 12,
    lastChapter: 88,
    updatedLabel: '12月26日',
    coverSeed: 53,
  ),
  MangaItem(
    id: 'm6',
    title: '蓝莓雨季',
    author: '苏晴',
    sourceName: '晨星漫画',
    status: '连载中',
    intro: '雨季的南国果园，姐妹俩和一位远道而来的栽培师共度潮湿的夏天。',
    categories: ['日常', '青春'],
    unreadChapters: 0,
    lastChapter: 35,
    updatedLabel: '12月18日',
    coverSeed: 67,
  ),
  MangaItem(
    id: 'm7',
    title: '机关城夜巡',
    author: '陆衡',
    sourceName: '齿轮社',
    status: '暂停',
    intro: '蒸汽城的夜巡人穿梭齿轮巷道，追查每到午夜便响起的怀表声。',
    categories: ['悬疑', '奇幻'],
    unreadChapters: 0,
    lastChapter: 19,
    updatedLabel: '11月30日',
    coverSeed: 71,
  ),
  MangaItem(
    id: 'm8',
    title: '回信的人',
    author: '叶澄',
    sourceName: '小岛食堂',
    status: '已完结',
    intro: '海岛邮局的存信与失主，跨越二十年的往复书信。',
    categories: ['剧情', '治愈'],
    unreadChapters: 0,
    lastChapter: 56,
    updatedLabel: '12月10日',
    coverSeed: 83,
  ),
  MangaItem(
    id: 'm9',
    title: '星尘修补匠',
    author: '程一',
    sourceName: '齿轮社',
    status: '连载中',
    intro: '修理漂浮在轨道上的旧卫星的少年，回收每一颗坠落的星尘。',
    categories: ['科幻', '冒险'],
    unreadChapters: 5,
    lastChapter: 73,
    updatedLabel: '12月26日',
    coverSeed: 89,
  ),
  MangaItem(
    id: 'm10',
    title: '旧书街的猫',
    author: '沈砚',
    sourceName: '晨星漫画',
    status: '连载中',
    intro: '旧书街里一只会替人守摊的猫，见证每个淘书人的来历。',
    categories: ['日常', '治愈'],
    unreadChapters: 2,
    lastChapter: 97,
    updatedLabel: '12月24日',
    coverSeed: 97,
  ),
  MangaItem(
    id: 'm11',
    title: '潮汐图书馆',
    author: '顾青禾',
    sourceName: '纸飞机ACG',
    status: '连载中',
    intro: '只在退潮时开放的图书馆，归还的书会变成本不存在的记忆。',
    categories: ['奇幻', '悬疑'],
    unreadChapters: 9,
    lastChapter: 44,
    updatedLabel: '12月26日',
    coverSeed: 103,
  ),
  MangaItem(
    id: 'm12',
    title: '给山风的信',
    author: '苏晴',
    sourceName: '小岛食堂',
    status: '已完结',
    intro: '高山气象站与山下村庄的通信，纸短情长。',
    categories: ['剧情'],
    unreadChapters: 0,
    lastChapter: 28,
    updatedLabel: '12月01日',
    coverSeed: 109,
  ),
];

const List<SourceItem> mockSources = [
  SourceItem(
    id: 's1',
    name: '晨星漫画',
    languageLabel: '简体中文',
    installed: true,
    pinned: true,
    supportsLatest: true,
  ),
  SourceItem(
    id: 's2',
    name: '纸飞机ACG',
    languageLabel: '简体中文',
    installed: true,
    pinned: false,
    supportsLatest: true,
  ),
  SourceItem(
    id: 's3',
    name: '小岛食堂',
    languageLabel: '简体中文',
    installed: true,
    pinned: false,
    supportsLatest: false,
  ),
  SourceItem(
    id: 's4',
    name: '齿轮社',
    languageLabel: '简体中文',
    installed: true,
    pinned: false,
    supportsLatest: true,
  ),
  SourceItem(
    id: 's5',
    name: 'Harbor Books',
    languageLabel: 'English',
    installed: false,
    pinned: false,
    supportsLatest: true,
  ),
  SourceItem(
    id: 's6',
    name: '海港書庫',
    languageLabel: '繁體中文',
    installed: false,
    pinned: false,
    supportsLatest: false,
  ),
];

class MockAetherRepository implements AetherRepository {
  final List<SourceItem> _sources = List.of(mockSources);
  final Set<String> _removedHistory = {};

  Future<void> _yield() =>
      Future<void>.delayed(const Duration(milliseconds: 30));

  @override
  Future<List<MangaItem>> loadLibrary() async {
    await _yield();
    return mockLibrary;
  }

  @override
  Future<List<UpdateGroup>> loadUpdates() async {
    await _yield();
    ChapterItem ch(MangaItem m, int n, String date, {bool read = false}) =>
        ChapterItem(
          id: '${m.id}-c$n',
          mangaId: m.id,
          number: n,
          title: '第$n话',
          dateLabel: date,
          read: read,
          downloaded: n % 3 == 0,
          bookmarked: n % 5 == 0,
          pageCount: 18,
        );
    final byId = {for (final m in mockLibrary) m.id: m};
    return [
      UpdateGroup(
        dateLabel: '今天',
        chapters: [
          ch(byId['m1']!, 128, '今天'),
          ch(byId['m2']!, 64, '今天'),
          ch(byId['m5']!, 88, '今天'),
          ch(byId['m9']!, 73, '今天'),
          ch(byId['m11']!, 44, '今天'),
        ],
      ),
      UpdateGroup(
        dateLabel: '昨天',
        chapters: [ch(byId['m4']!, 42, '昨天'), ch(byId['m10']!, 97, '昨天')],
      ),
    ];
  }

  @override
  Future<List<HistoryEntry>> loadHistory() async {
    await _yield();
    final byId = {for (final m in mockLibrary) m.id: m};
    final raw = [
      HistoryEntry(
        manga: byId['m1']!,
        chapterNumber: 127,
        timeLabel: '1小时前',
        progress: 0.6,
      ),
      HistoryEntry(
        manga: byId['m3']!,
        chapterNumber: 210,
        timeLabel: '昨天 21:14',
        progress: 1.0,
      ),
      HistoryEntry(
        manga: byId['m5']!,
        chapterNumber: 86,
        timeLabel: '昨天 12:03',
        progress: 0.25,
      ),
      HistoryEntry(
        manga: byId['m8']!,
        chapterNumber: 56,
        timeLabel: '12月20日',
        progress: 1.0,
      ),
      HistoryEntry(
        manga: byId['m10']!,
        chapterNumber: 96,
        timeLabel: '12月19日',
        progress: 0.8,
      ),
    ];
    return raw.where((e) => !_removedHistory.contains(e.manga.id)).toList();
  }

  @override
  Future<List<SourceItem>> loadSources() async {
    await _yield();
    return List.unmodifiable(_sources);
  }

  @override
  Future<List<ChapterItem>> loadChapters(String mangaId) async {
    await _yield();
    final manga = mockLibrary.firstWhere(
      (m) => m.id == mangaId,
      orElse: () => mockLibrary.first,
    );
    return List.generate(manga.lastChapter, (i) {
      final n = manga.lastChapter - i;
      return ChapterItem(
        id: '${manga.id}-c$n',
        mangaId: manga.id,
        number: n,
        title: '第$n话',
        dateLabel: '12/${(n % 28) + 1}日',
        read: n <= manga.lastChapter - manga.unreadChapters,
        downloaded: n % 4 == 0,
        bookmarked: n == manga.lastChapter,
        pageCount: 16 + (n % 7),
      );
    });
  }

  @override
  Future<List<MangaItem>> search(String query) async {
    await _yield();
    final q = query.trim();
    if (q.isEmpty) return const [];
    return mockLibrary
        .where(
          (m) =>
              m.title.contains(q) ||
              m.author.contains(q) ||
              m.categories.any((c) => c.contains(q)),
        )
        .toList();
  }

  @override
  Future<void> toggleFavorite(String mangaId) async => _yield();

  @override
  Future<void> removeHistory(String mangaId) async {
    _removedHistory.add(mangaId);
    await _yield();
  }

  @override
  Future<void> setSourcePinned(String sourceId, bool pinned) async {
    final i = _sources.indexWhere((s) => s.id == sourceId);
    if (i >= 0) _sources[i] = _sources[i].copyWith(pinned: pinned);
    await _yield();
  }
}

/// 本地演示数据里也保留「本地目录 / 书签」两个现导航入口（NavItem.LOCAL/BOOKMARKS），
/// 它们在 Flutter 版收入探索页而非占用底部标签（见 README 的 IA 对照表）。
MangaItem mangaById(String id) =>
    mockLibrary.firstWhere((m) => m.id == id, orElse: () => mockLibrary.first);
