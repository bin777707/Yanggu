import 'theme.dart';

/// 日记
class Diary {
  Diary({
    required this.id,
    required this.date,
    this.time = '',
    this.content = '',
    this.mood = 'happy',
    this.weather = 'sunny',
    this.category = '日常',
    List<String>? tags,
    List<String>? images,
    this.favorite = false,
    this.location = '',
    int? updatedAt,
    this.kind = 'diary',
    List<Map<String, dynamic>>? blocks,
  })  : tags = tags ?? <String>[],
        images = images ?? <String>[],
        blocks = blocks ?? <Map<String, dynamic>>[],
        updatedAt = updatedAt ?? DateTime.now().millisecondsSinceEpoch;

  String id;
  String date; // yyyy-MM-dd
  String time; // HH:mm
  String content;
  String mood;
  String weather;
  String category;
  List<String> tags;
  List<String> images; // 本地文件路径
  bool favorite;
  String location;
  int updatedAt;
  String kind; // 'diary' 日记 / 'note' 笔记
  List<Map<String, dynamic>> blocks; // 笔记段落：{'t':'x','v':文字} 或 {'t':'i','i':照片索引}

  int get charCount => content.replaceAll(RegExp(r'\s'), '').runes.length;

  bool get isNote => kind == 'note';
  /// 参与心情统计的记录：笔记没有心情，日记的心情也可以不选
  bool get countsForMood => !isNote && mood.isNotEmpty;

  Map<String, dynamic> toJson() => {
        'id': id,
        'date': date,
        'time': time,
        'content': content,
        'mood': mood,
        'weather': weather,
        'category': category,
        'tags': tags,
        'images': images,
        'favorite': favorite,
        'location': location,
        'updatedAt': updatedAt,
        'kind': kind,
        'blocks': blocks,
      };

  factory Diary.fromJson(Map<String, dynamic> j) {
    final d = Diary._fromJsonRaw(j);
    d.upgradeBlocks();
    return d;
  }

  /// 旧版记录升级为段落格式（导入备份与读取本机数据时自动执行，重复执行结果不变）：
  /// - 没有段落数据的旧记录：正文成为第一段，照片依次接在后面；
  /// - 已有段落数据：去掉越界或重复的照片引用，补上没有被引用的照片；
  /// - 段落总以文字段结束，方便继续输入；笔记的正文同步为纯文字（用于列表与搜索）。
  void upgradeBlocks() {
    final hasBlocks = blocks.isNotEmpty;
    if (!hasBlocks && content.trim().isEmpty && images.isEmpty) return; // 空的日记保持原样
    final out = <Map<String, dynamic>>[];
    final seen = <int>{};
    if (!hasBlocks) {
      if (content.trim().isNotEmpty) out.add({'t': 'x', 'v': content});
    } else {
      for (final b in blocks) {
        if (b['t'] == 'i') {
          final k = (b['i'] as num?)?.toInt();
          if (k == null || k < 0 || k >= images.length || !seen.add(k)) continue;
          out.add({'t': 'i', 'i': k});
        } else {
          out.add({'t': 'x', 'v': '${b['v'] ?? ''}'});
        }
      }
    }
    for (var i = 0; i < images.length; i++) {
      if (seen.add(i)) out.add({'t': 'i', 'i': i});
    }
    if (out.isEmpty || out.last['t'] == 'i') out.add({'t': 'x', 'v': ''});
    blocks = out;
    if (kind == 'note') {
      content = [for (final b in out) if (b['t'] == 'x') '${b['v']}'.trim()].where((t) => t.isNotEmpty).join('\n');
    }
  }

  factory Diary._fromJsonRaw(Map<String, dynamic> j) => Diary(
        id: '${j['id'] ?? ''}',
        date: '${j['date'] ?? dayKey(DateTime.now())}',
        time: '${j['time'] ?? ''}',
        content: '${j['content'] ?? ''}',
        mood: '${j['mood'] ?? 'happy'}',
        weather: '${j['weather'] ?? 'sunny'}',
        category: '${j['category'] ?? '日常'}',
        tags: List<String>.from((j['tags'] ?? []) as List),
        images: List<String>.from((j['images'] ?? []) as List),
        favorite: j['favorite'] == true,
        location: '${j['location'] ?? ''}',
        updatedAt: (j['updatedAt'] as num?)?.toInt(),
        kind: '${j['kind'] ?? 'diary'}',
        blocks: [for (final b in ((j['blocks'] ?? []) as List)) Map<String, dynamic>.from(b as Map)],
      );
}

/// 时光胶囊（可封存文字与图片，开启前不显示）
class Capsule {
  Capsule({required this.id, required this.content, required this.createdAt, required this.unlockAt, this.opened = false, List<String>? images})
      : images = images ?? <String>[];
  String id;
  String content;
  int createdAt;
  String unlockAt; // yyyy-MM-dd
  bool opened;
  List<String> images; // 本地文件路径

  bool get locked => parseDay(unlockAt).isAfter(DateTime.now());

  Map<String, dynamic> toJson() => {
        'id': id,
        'content': content,
        'createdAt': createdAt,
        'unlockAt': unlockAt,
        'opened': opened,
        'images': images,
      };

  factory Capsule.fromJson(Map<String, dynamic> j) => Capsule(
        id: '${j['id'] ?? ''}',
        content: '${j['content'] ?? ''}',
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
        unlockAt: '${j['unlockAt'] ?? dayKey(DateTime.now())}',
        opened: j['opened'] == true,
        images: List<String>.from((j['images'] ?? []) as List),
      );
}

/// 心愿
class WishItem {
  WishItem({required this.text, this.done = false});
  String text;
  bool done;
  Map<String, dynamic> toJson() => {'text': text, 'done': done};
  factory WishItem.fromJson(Map<String, dynamic> j) => WishItem(text: '${j['text'] ?? ''}', done: j['done'] == true);
}

class Wish {
  Wish({required this.id, required this.title, List<WishItem>? items}) : items = items ?? <WishItem>[];
  String id;
  String title;
  List<WishItem> items;

  Map<String, dynamic> toJson() => {'id': id, 'title': title, 'items': items.map((e) => e.toJson()).toList()};
  factory Wish.fromJson(Map<String, dynamic> j) => Wish(
        id: '${j['id'] ?? ''}',
        title: '${j['title'] ?? ''}',
        items: ((j['items'] ?? []) as List).map((e) => WishItem.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
      );
}

/// 树洞条目：标题明文可见，正文以树洞密码加密（cipher）
class Leaf {
  Leaf({required this.id, required this.createdAt, this.title = '', this.cipher = '', this.legacyText = '', List<String>? responses})
      : responses = responses ?? <String>[];
  String id;
  int createdAt;
  String title;
  String cipher; // 加密后的正文（base64）
  String legacyText; // 旧版明文正文，设置密码时会被加密并清空
  List<String> responses;

  Map<String, dynamic> toJson() => {
        'id': id,
        'createdAt': createdAt,
        'title': title,
        'cipher': cipher,
        'legacyText': legacyText,
        'responses': responses,
      };

  factory Leaf.fromJson(Map<String, dynamic> j) => Leaf(
        id: '${j['id'] ?? ''}',
        createdAt: (j['createdAt'] as num?)?.toInt() ?? 0,
        title: '${j['title'] ?? ''}',
        cipher: '${j['cipher'] ?? ''}',
        legacyText: '${j['legacyText'] ?? j['text'] ?? ''}',
        responses: List<String>.from((j['responses'] ?? []) as List),
      );
}

/// 导入的字体文件（保存在应用私有目录，不随备份迁移）
class FontEntry {
  FontEntry({required this.id, required this.label, required this.path});

  final String id;
  final String label;
  final String path;

  Map<String, dynamic> toJson() => {'id': id, 'label': label, 'path': path};

  factory FontEntry.fromJson(Map<String, dynamic> j) => FontEntry(
        id: '${j['id'] ?? ''}',
        label: '${j['label'] ?? ''}',
        path: '${j['path'] ?? ''}',
      );
}

class Settings {
  Settings({
    this.theme = 'shuyi',
    this.font = 'system',
    this.latinFont = '',
    this.digitFont = '',
    this.webdavUrl = '',
    this.webdavUser = '',
    this.webdavPass = '',
    this.lastCategory = '日常',
    List<FontEntry>? fonts,
    this.treeholeSalt = '',
    this.treeholeVerifier = '',
    this.iconBackground = 'system',
    this.iconLocked = false,
    this.pureBlack = false,
    this.sideBarOnRight = true,
    this.orientation = 'auto',
    this.winLandscape,
    this.winPortrait,
    this.winLastMode = 'portrait',
    this.diaryReminderOn = false,
    this.diaryReminderTime = '21:00',
  }) : fonts = fonts ?? <FontEntry>[];

  String theme;
  String font; // system / song / hand / cute / grass / custom:<编号>（中文）
  String latinFont; // 英文字母字体，空表示跟随中文
  String digitFont; // 数字字体，空表示跟随英文
  String webdavUrl;
  String webdavUser;
  String webdavPass;
  String lastCategory;
  List<FontEntry> fonts; // 已导入的字体
  String treeholeSalt; // 树洞密码的盐（base64），空表示未设置
  String treeholeVerifier; // 用于校验树洞密码的密文
  String iconBackground; // 桌面图标背景：system 跟随系统 / white 白 / black 黑
  bool iconLocked; // 锁定桌面图标：不再随主题与系统变化
  bool pureBlack; // 纯黑模式（独立于配色）：深色配色的背景改为纯黑，AMOLED 省电
  bool sideBarOnRight; // 横屏时侧栏位置：true 放右侧，false 放左侧
  String orientation; // 屏幕方向：auto 跟随 / landscape 横屏 / portrait 竖屏
  // 电脑版窗口记忆：[x, y, 宽, 高]；null 表示使用默认比例
  List<int>? winLandscape;
  List<int>? winPortrait;
  String winLastMode; // 上次使用的窗口方向：landscape / portrait
  bool diaryReminderOn; // 写日记提醒开关
  String diaryReminderTime; // 写日记提醒时间 HH:mm

  Map<String, dynamic> toJson() => {
        'theme': theme,
        'winLandscape': winLandscape,
        'winPortrait': winPortrait,
        'winLastMode': winLastMode,
        'font': font,
        'latinFont': latinFont,
        'digitFont': digitFont,
        'webdavUrl': webdavUrl,
        'webdavUser': webdavUser,
        'webdavPass': webdavPass,
        'lastCategory': lastCategory,
        'fonts': fonts.map((f) => f.toJson()).toList(),
        'treeholeSalt': treeholeSalt,
        'treeholeVerifier': treeholeVerifier,
        'iconBackground': iconBackground,
        'iconLocked': iconLocked,
        'pureBlack': pureBlack,
        'sideBarOnRight': sideBarOnRight,
        'orientation': orientation,
        'diaryReminderOn': diaryReminderOn,
        'diaryReminderTime': diaryReminderTime,
      };

  factory Settings.fromJson(Map<String, dynamic> j) {
    final fonts = ((j['fonts'] ?? []) as List).map((e) => FontEntry.fromJson(Map<String, dynamic>.from(e as Map))).toList();
    var font = normalizeFontId('${j['font'] ?? 'system'}');
    // 旧版只支持一个自定义字体，迁移为字体列表中的一项
    final legacyPath = '${j['customFontPath'] ?? ''}';
    if (legacyPath.isNotEmpty && fonts.isEmpty) {
      fonts.add(FontEntry(id: 'legacy', label: '${j['customFontLabel'] ?? '自定义字体'}', path: legacyPath));
    }
    if (font == 'custom') font = fonts.isNotEmpty ? 'custom:${fonts.first.id}' : 'system';
    return Settings(
      theme: '${j['theme'] ?? 'shuyi'}',
      font: font,
      latinFont: normalizeFontId('${j['latinFont'] ?? ''}'),
      digitFont: normalizeFontId('${j['digitFont'] ?? ''}'),
      webdavUrl: '${j['webdavUrl'] ?? ''}',
      webdavUser: '${j['webdavUser'] ?? ''}',
      webdavPass: '${j['webdavPass'] ?? ''}',
      lastCategory: '${j['lastCategory'] ?? '日常'}',
      fonts: fonts,
      treeholeSalt: '${j['treeholeSalt'] ?? ''}',
      treeholeVerifier: '${j['treeholeVerifier'] ?? ''}',
      iconBackground: '${j['iconBackground'] ?? 'system'}',
      iconLocked: j['iconLocked'] as bool? ?? false,
      pureBlack: j['pureBlack'] as bool? ?? false,
      sideBarOnRight: j['sideBarOnRight'] as bool? ?? true,
      orientation: const ['auto', 'landscape', 'portrait'].contains(j['orientation']) ? '${j['orientation']}' : 'auto',
      winLandscape: _rectOf(j['winLandscape']),
      winPortrait: _rectOf(j['winPortrait']),
      winLastMode: j['winLastMode'] == 'landscape' ? 'landscape' : 'portrait',
      diaryReminderOn: j['diaryReminderOn'] == true,
      diaryReminderTime: RegExp(r'^\d{2}:\d{2}$').hasMatch('${j['diaryReminderTime'] ?? ''}') ? '${j['diaryReminderTime']}' : '21:00',
    );
  }
}

const List<String> defaultCategories = ['日常', '生活', '旅行', '工作', '学习', '心情', '随笔', '读书', '美食', '运动', '家人', '梦想'];

class AppData {
  AppData({List<Diary>? diaries, List<Capsule>? capsules, List<Wish>? wishes, List<Leaf>? leaves, List<String>? categories, Settings? settings})
      : diaries = diaries ?? <Diary>[],
        capsules = capsules ?? <Capsule>[],
        wishes = wishes ?? <Wish>[],
        leaves = leaves ?? <Leaf>[],
        categories = categories ?? List<String>.from(defaultCategories),
        settings = settings ?? Settings();

  List<Diary> diaries;
  List<Capsule> capsules;
  List<Wish> wishes;
  List<Leaf> leaves;
  List<String> categories;
  Settings settings;

  Map<String, dynamic> toJson() => {
        'app': '书忆',
        'schema': 3, // 3：笔记/日记使用段落格式；旧版数据读取时自动升级
        'version': '3.3.0',
        'exportedAt': DateTime.now().millisecondsSinceEpoch,
        'diaries': diaries.map((e) => e.toJson()).toList(),
        'capsules': capsules.map((e) => e.toJson()).toList(),
        'wishes': wishes.map((e) => e.toJson()).toList(),
        'leaves': leaves.map((e) => e.toJson()).toList(),
        'categories': categories,
        'settings': settings.toJson(),
      };

  factory AppData.fromJson(Map<String, dynamic> j) => AppData(
        diaries: ((j['diaries'] ?? []) as List).map((e) => Diary.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        capsules: ((j['capsules'] ?? []) as List).map((e) => Capsule.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        wishes: ((j['wishes'] ?? []) as List).map((e) => Wish.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        leaves: ((j['leaves'] ?? []) as List).map((e) => Leaf.fromJson(Map<String, dynamic>.from(e as Map))).toList(),
        categories: List<String>.from((j['categories'] ?? defaultCategories) as List),
        settings: j['settings'] == null ? Settings() : Settings.fromJson(Map<String, dynamic>.from(j['settings'] as Map)),
      );

  /// 按 id 合并远端数据：同 id 的日记以较新的 updatedAt 为准，其余按 id 补齐。
  void mergeFrom(AppData remote) {
    for (final r in remote.diaries) {
      final i = diaries.indexWhere((d) => d.id == r.id);
      if (i < 0) {
        diaries.add(r);
      } else if (r.updatedAt > diaries[i].updatedAt) {
        diaries[i] = r;
      }
    }
    for (final r in remote.capsules) {
      if (!capsules.any((c) => c.id == r.id)) capsules.add(r);
    }
    for (final r in remote.wishes) {
      if (!wishes.any((w) => w.id == r.id)) wishes.add(r);
    }
    for (final r in remote.leaves) {
      if (!leaves.any((l) => l.id == r.id)) leaves.add(r);
    }
    for (final c in remote.categories) {
      if (!categories.contains(c)) categories.add(c);
    }
  }

}

/// 解析窗口记忆 [x, y, 宽, 高]；格式不对时返回 null
List<int>? _rectOf(Object? v) {
  if (v is! List || v.length != 4) return null;
  final out = <int>[];
  for (final e in v) {
    if (e is! num) return null;
    out.add(e.round());
  }
  if (out[2] < 200 || out[3] < 200) return null;
  return out;
}
