/// UI 层数据模型（对齐现 Android 领域概念的子集）。
/// 正式接入时由 Kotlin 桥接层把 parsers / DB 的结果映射到这些类型。
library;

class MangaItem {
  final String id;
  final String title;
  final String author;
  final String sourceName;
  final String status; // 连载中 / 已完结 / 暂停
  final String intro;
  final List<String> categories;
  final int unreadChapters;
  final int lastChapter;
  final String updatedLabel;
  final int coverSeed; // 演示封面渐变种子（正式版由真实封面替换）

  const MangaItem({
    required this.id,
    required this.title,
    required this.author,
    required this.sourceName,
    required this.status,
    required this.intro,
    required this.categories,
    required this.unreadChapters,
    required this.lastChapter,
    required this.updatedLabel,
    required this.coverSeed,
  });
}

class ChapterItem {
  final String id;
  final String mangaId;
  final int number;
  final String title;
  final String dateLabel;
  final bool read;
  final bool downloaded;
  final bool bookmarked;
  final int pageCount;

  const ChapterItem({
    required this.id,
    required this.mangaId,
    required this.number,
    required this.title,
    required this.dateLabel,
    required this.read,
    required this.downloaded,
    required this.bookmarked,
    required this.pageCount,
  });
}

class SourceItem {
  final String id;
  final String name;
  final String languageLabel;
  final bool installed;
  final bool pinned;
  final bool supportsLatest;

  const SourceItem({
    required this.id,
    required this.name,
    required this.languageLabel,
    required this.installed,
    required this.pinned,
    required this.supportsLatest,
  });

  SourceItem copyWith({bool? pinned}) => SourceItem(
    id: id,
    name: name,
    languageLabel: languageLabel,
    installed: installed,
    pinned: pinned ?? this.pinned,
    supportsLatest: supportsLatest,
  );
}

class UpdateGroup {
  final String dateLabel;
  final List<ChapterItem> chapters;
  const UpdateGroup({required this.dateLabel, required this.chapters});
}

class HistoryEntry {
  final MangaItem manga;
  final int chapterNumber;
  final String timeLabel;
  final double progress; // 0..1 章节内进度
  const HistoryEntry({
    required this.manga,
    required this.chapterNumber,
    required this.timeLabel,
    required this.progress,
  });
}
