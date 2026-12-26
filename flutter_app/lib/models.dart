import 'theme.dart';

/// 日记
/// 演示版构建开关：flutter build apk --dart-define=SHUYI_DEMO=true
const bool kDemoMode = bool.fromEnvironment('SHUYI_DEMO');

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
  })  : tags = tags ?? <String>[],
        images = images ?? <String>[],
        updatedAt = updatedAt ?? DateTime.now().millisecondsSinceEpoch;

  String id;
  String date; // yyyy-MM-dd
  String time; // HH:mm
  String content;
  String mood;
  String weather;
  String category;
  List<String> tags;
  List<String> images; // 本地文件路径，或 asset:文件名（示例数据）
  bool favorite;
  String location;
  int updatedAt;

  int get charCount => content.replaceAll(RegExp(r'\s'), '').runes.length;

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
      };

  factory Diary.fromJson(Map<String, dynamic> j) => Diary(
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
    );
  }
}

const List<String> defaultCategories = ['日常', '生活', '旅行', '工作', '学习', '心情', '随笔'];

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
        'schema': 2,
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

  /// 首次启动的初始数据：正式版为空白；演示版（--dart-define=SHUYI_DEMO=true）写入示例内容
  factory AppData.initial() => kDemoMode ? AppData.demo() : AppData();

  /// 首次启动的示例数据（仅演示版使用，与原版截图一致的文案与配图）
  factory AppData.demo() {
    final now = DateTime.now();
    final t = now.millisecondsSinceEpoch;
    return AppData(
      diaries: [
        Diary(
          id: 'demo-1',
          date: dayKey(now),
          time: '21:05',
          content: '买到喜欢的冷饮，耳机里循环喜欢的歌。\n生活的幸福感，从来都是这些不起眼的小事拼凑起来的。',
          mood: 'happy',
          weather: 'cloudy',
          category: '日常',
          tags: ['冷饮', '音乐'],
          images: ['asset:demo-drink.jpg'],
          favorite: true,
          updatedAt: t,
        ),
        Diary(
          id: 'demo-2',
          date: dayKey(now.subtract(const Duration(days: 1))),
          time: '19:40',
          content: '傍晚吹着晚风散步，路边的树影子软软的。\n没有繁杂琐事的一天，安安静静属于自己。\n把落日和影子都收进今天的小口袋里，慢慢走回家。',
          mood: 'happy',
          weather: 'sunny',
          category: '生活',
          tags: ['散步', '晚风'],
          images: ['asset:demo-sunset.jpg'],
          updatedAt: t,
        ),
        Diary(
          id: 'demo-3',
          date: dayKey(now.subtract(const Duration(days: 4))),
          time: '16:12',
          content: '窗外下起细细的雨，泡了一杯热茶，翻几页旧书。\n不赶时间，也不急着成为谁，只是安静地待着。',
          mood: 'calm',
          weather: 'rainy',
          category: '日常',
          tags: ['雨天', '读书'],
          images: ['asset:demo-rain.jpg'],
          updatedAt: t,
        ),
      ],
      capsules: [
        Capsule(id: 'cap-1', content: '给一年后的自己：记得保持这份温柔。', createdAt: t, unlockAt: '2027-06-01'),
      ],
      wishes: [
        Wish(id: 'wish-1', title: '今年的小愿望', items: [WishItem(text: '去海边看一次日出', done: true), WishItem(text: '学会做一道新菜'), WishItem(text: '读完三本旧书')]),
      ],
      leaves: [
        Leaf(id: 'leaf-1', legacyText: '有些话，想悄悄放进树洞里。', createdAt: t),
      ],
    );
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
