import 'package:flutter/material.dart';

/// 配色：原版还原色 + 常见的莫兰迪、樱花、抹茶等温和配色
class Palette {
  const Palette({
    required this.id,
    required this.name,
    required this.bg,
    required this.card,
    required this.primary,
    required this.deep,
    required this.soft,
    required this.ink,
    required this.muted,
    this.dark = false,
  });

  final String id;
  final String name;
  final Color bg;
  final Color card;
  final Color primary;
  final Color deep;
  final Color soft;
  final Color ink;
  final Color muted;
  final bool dark;
}

const Palette palShuyi = Palette(
  id: 'shuyi', name: '青纸墨绿',
  bg: Color(0xFFFBF9F5), card: Color(0xFFFFFFFF), primary: Color(0xFF7A9A72),
  deep: Color(0xFF5D7A68), soft: Color(0xFFE2E7E2), ink: Color(0xFF2B3A29), muted: Color(0xFF8A908A),
);
const Palette palAutumn = Palette(
  id: 'autumn', name: '暮秋暖橙',
  bg: Color(0xFFFCF7F2), card: Color(0xFFFFFFFF), primary: Color(0xFFE2A48E),
  deep: Color(0xFFD48265), soft: Color(0xFFF7EBDD), ink: Color(0xFF3D2C2A), muted: Color(0xFF9A8A84),
);
const Palette palNight = Palette(
  id: 'night', name: '深墨夜鸮',
  bg: Color(0xFF161A18), card: Color(0xFF202622), primary: Color(0xFF6E947B),
  deep: Color(0xFF9CB597), soft: Color(0xFF2A332D), ink: Color(0xFFE2E7E2), muted: Color(0xFF8C958E), dark: true,
);
const Palette palPure = Palette(
  id: 'pure', name: '极简素白',
  bg: Color(0xFFF7F7F7), card: Color(0xFFFFFFFF), primary: Color(0xFF333333),
  deep: Color(0xFF111111), soft: Color(0xFFEBEBEB), ink: Color(0xFF111111), muted: Color(0xFF8A8A8A),
);
const Palette palMist = Palette(
  id: 'mist', name: '雨后青雾',
  bg: Color(0xFFF4F8F7), card: Color(0xFFFFFFFF), primary: Color(0xFF6E9A96),
  deep: Color(0xFF4E7874), soft: Color(0xFFE3F0EE), ink: Color(0xFF263A38), muted: Color(0xFF7F9391),
);
const Palette palMorandi = Palette(
  id: 'morandi', name: '莫兰迪雾蓝',
  bg: Color(0xFFF6F8FA), card: Color(0xFFFFFFFF), primary: Color(0xFF8FA3B5),
  deep: Color(0xFF5F7587), soft: Color(0xFFE4EAF0), ink: Color(0xFF2E3A46), muted: Color(0xFF8A96A0),
);
const Palette palSakura = Palette(
  id: 'sakura', name: '樱花粉雾',
  bg: Color(0xFFFFF8FA), card: Color(0xFFFFFFFF), primary: Color(0xFFE8A0B4),
  deep: Color(0xFFC9708A), soft: Color(0xFFFBE4EA), ink: Color(0xFF4A2B36), muted: Color(0xFFA08890),
);
const Palette palMatcha = Palette(
  id: 'matcha', name: '抹茶清露',
  bg: Color(0xFFF8FAF4), card: Color(0xFFFFFFFF), primary: Color(0xFF9DB88C),
  deep: Color(0xFF6D8C5E), soft: Color(0xFFE6EFDB), ink: Color(0xFF2F3C26), muted: Color(0xFF889480),
);
const Palette palLavender = Palette(
  id: 'lavender', name: '薰衣草梦',
  bg: Color(0xFFFAF8FD), card: Color(0xFFFFFFFF), primary: Color(0xFFA99BD0),
  deep: Color(0xFF7D6DAE), soft: Color(0xFFECE8F5), ink: Color(0xFF332B45), muted: Color(0xFF908AA0),
);
const Palette palOcean = Palette(
  id: 'ocean', name: '海盐蓝',
  bg: Color(0xFFF5FAFC), card: Color(0xFFFFFFFF), primary: Color(0xFF5FA8C8),
  deep: Color(0xFF3C7FA0), soft: Color(0xFFDFEEF5), ink: Color(0xFF22384A), muted: Color(0xFF7F98A6),
);
const Palette palLatte = Palette(
  id: 'latte', name: '拿铁暖棕',
  bg: Color(0xFFFBF7F2), card: Color(0xFFFFFFFF), primary: Color(0xFFC8A07A),
  deep: Color(0xFF98704C), soft: Color(0xFFF3E7D9), ink: Color(0xFF3E2F22), muted: Color(0xFF9C8A7A),
);
const Palette palMidnight = Palette(
  id: 'midnight', name: '午夜蓝',
  bg: Color(0xFF121A26), card: Color(0xFF1B2635), primary: Color(0xFF5C7FB0),
  deep: Color(0xFF9AB8E0), soft: Color(0xFF243347), ink: Color(0xFFE3EAF5), muted: Color(0xFF8D9AAE), dark: true,
);

/// 石墨灰（深色，偏冷）
const Palette palGraphite = Palette(
  id: 'graphite', name: '石墨灰',
  bg: Color(0xFF1C1C1E), card: Color(0xFF2A2A2D), primary: Color(0xFF9AA7B4),
  deep: Color(0xFFC4CDD6), soft: Color(0xFF33363B), ink: Color(0xFFE8EAEE), muted: Color(0xFF8D939B), dark: true,
);
/// 蜜桃奶油（浅色，暖调）
const Palette palPeach = Palette(
  id: 'peach', name: '蜜桃奶油',
  bg: Color(0xFFFFF6EE), card: Color(0xFFFFFFFF), primary: Color(0xFFF0A77E),
  deep: Color(0xFFD9825A), soft: Color(0xFFFCE6D8), ink: Color(0xFF4A2F22), muted: Color(0xFFA88B7B),
);

/// 暮色紫（深色）
const Palette palDusk = Palette(
  id: 'dusk', name: '暮色紫',
  bg: Color(0xFF1A1624), card: Color(0xFF241F33), primary: Color(0xFFA99BD0),
  deep: Color(0xFFC4B8E6), soft: Color(0xFF2C2640), ink: Color(0xFFE9E4F5), muted: Color(0xFF8E88A3), dark: true,
);
/// 深林墨绿（深色）
const Palette palForest = Palette(
  id: 'forest', name: '深林墨绿',
  bg: Color(0xFF101A15), card: Color(0xFF182620), primary: Color(0xFF7CB08C),
  deep: Color(0xFFA6D2B3), soft: Color(0xFF1F3128), ink: Color(0xFFE3EEE6), muted: Color(0xFF86998D), dark: true,
);
/// 炭火橙（深色）
const Palette palEmber = Palette(
  id: 'ember', name: '炭火橙',
  bg: Color(0xFF1C1714), card: Color(0xFF27201C), primary: Color(0xFFE2A48E),
  deep: Color(0xFFF0C2B0), soft: Color(0xFF352A24), ink: Color(0xFFF3E8E2), muted: Color(0xFF9A8A84), dark: true,
);
/// 石板青（深色）
const Palette palSlate = Palette(
  id: 'slate', name: '石板青',
  bg: Color(0xFF132026), card: Color(0xFF1B2D35), primary: Color(0xFF6FB3C4),
  deep: Color(0xFF9ACFDB), soft: Color(0xFF223840), ink: Color(0xFFE1EEF2), muted: Color(0xFF8097A0), dark: true,
);
/// 煤黑（深色，中性灰）
const Palette palCoal = Palette(
  id: 'coal', name: '煤黑',
  bg: Color(0xFF161616), card: Color(0xFF202020), primary: Color(0xFFC9C9C9),
  deep: Color(0xFFE6E6E6), soft: Color(0xFF2A2A2A), ink: Color(0xFFEDEDED), muted: Color(0xFF8A8A8A), dark: true,
);

/// 纯黑模式：深色配色的背景与卡片改为纯黑 / 近黑（AMOLED 屏幕省电）。仅对深色配色生效，是独立于配色的开关。
Palette pureBlackOf(Palette p) {
  if (!p.dark) return p;
  return Palette(
    id: p.id, name: p.name, dark: true,
    bg: const Color(0xFF000000), card: const Color(0xFF0E0E0E),
    primary: p.primary, deep: p.deep, soft: p.soft, ink: p.ink, muted: p.muted,
  );
}

final Map<String, Palette> palettes = {
  // 亮色在前，暗色在后（设定页与配色面板按此顺序展示）
  for (final p in [palShuyi, palAutumn, palMist, palSakura, palMatcha, palMorandi, palLavender, palOcean, palLatte, palPure, palPeach, palNight, palMidnight, palGraphite, palDusk, palForest, palEmber, palSlate, palCoal])
    p.id: p,
};

/// 当前配色（切换主题后由应用根组件刷新）
Palette pal = palShuyi;

/// 内置字体：id、名称、说明。自定义字体由设定页导入，id 为 custom:<导入编号>。
const List<List<String>> fontOptions = [
  ['system', '系统默认', '清晰易读，适合长文'],
  ['song', '宋体', '端庄清雅，书卷气息'],
  ['hand', '行楷手写', '温柔手写，提笔留念'],
  ['cute', '可爱圆体', '圆润可爱，活泼手账'],
  ['grass', '草书', '挥洒写意，随性记录'],
];

/// 已移除的字体别名：清新圆体与可爱圆体为同一字体文件，旧设置统一映射到可爱圆体
String normalizeFontId(String id) => id == 'yuan' ? 'cute' : id;

const Map<String, String> builtInFamilies = {
  'song': 'ZCOOLXiaoWei',
  'hand': 'MaShanZheng',
  'cute': 'ZCOOLKuaiLe',
  'grass': 'LongCang',
};

/// 已成功注册到引擎的导入字体族名
final Set<String> loadedFontFamilies = <String>{};

String customFamilyName(String fontId) => 'UserFont_$fontId';

/// 跨平台的中文回退字体：所选字体缺字时依次回退，避免 Windows 上落到不统一的系统字形
const List<String> kFontFallback = ['Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'Noto Sans SC', 'sans-serif'];

/// 三个字体槽位（由 applyFonts 刷新）
String? fontFamily; // 中文与符号（正文基础字体）
String? latinFamily; // 英文字母，null 表示跟随中文
String? digitFamily; // 数字，null 表示跟随英文

/// 根据设置刷新三个字体槽位。id 以 custom: 开头表示导入字体。
void applyFonts({
  required String font,
  required String latin,
  required String digit,
}) {
  String? familyOf(String id) {
    if (id.isEmpty || id == 'system') return null;
    if (id.startsWith('custom:')) {
      final fam = customFamilyName(id.substring(7));
      return loadedFontFamilies.contains(fam) ? fam : null;
    }
    return builtInFamilies[id];
  }

  fontFamily = familyOf(font);
  latinFamily = familyOf(latin);
  digitFamily = familyOf(digit);
}

/// 心情：icon 为 assets/emoji 下的 Fluent Emoji（flat）文件名，score 用于情绪温度计计算
class MoodInfo {
  const MoodInfo(this.id, this.label, this.icon, this.color, this.tip, this.score);
  final String id;
  final String label;
  final String icon;
  final Color color;
  final String tip;
  final double score;
}

const List<MoodInfo> moods = [
  MoodInfo('ecstasy', '狂喜', 'star-struck', Color(0xFFF1A80B), '这一阵子能量满满，记得把快乐分享给身边的人', 2),
  MoodInfo('excited', '兴奋', 'partying-face', Color(0xFFFF7043), '对什么事充满期待，给它留一点准备的时间', 1.8),
  MoodInfo('happy', '开心', 'smiling-face-with-smiling-eyes', Color(0xFF4CB050), '心情不错，保持这份好心情继续前行', 1),
  MoodInfo('grateful', '感恩', 'smiling-face-with-hearts', Color(0xFFEC407A), '心里有被爱和被善待的感觉，这很珍贵', 1),
  MoodInfo('calm', '平静', 'relieved-face', Color(0xFF2196F3), '内心平静安详，享受这份宁静时光', 0.3),
  MoodInfo('tired', '疲惫', 'sleeping-face', Color(0xFF8D8D9E), '身体或心里累了，允许自己慢下来、早点休息', -0.5),
  MoodInfo('anxious', '焦虑', 'anxious-face-with-sweat', Color(0xFFFFA000), '担心的事先写下来，把它从脑子里搬到纸上', -1),
  MoodInfo('gloomy', '阴郁', 'disappointed-face', Color(0xFF9C28B1), '有些低落的情绪，出去走走、晒晒太阳会好一些', -1),
  MoodInfo('lonely', '孤单', 'pensive-face', Color(0xFF5C6BC0), '想念与陪伴是很自然的需要，可以联系一个想念的人', -1),
  MoodInfo('angry', '生气', 'angry-face', Color(0xFFE53935), '生气说明在意，先深呼吸，再决定怎么表达', -1.2),
  MoodInfo('sad', '难过', 'crying-face', Color(0xFFE91E63), '这段时间辛苦了，给自己一个温暖的拥抱', -1.8),
  MoodInfo('hopeful', '充满希望', 'sunrise', Color(0xFFFFB300), '前方有光，把想做的事写下第一步', 1.3),
  MoodInfo('motivated', '干劲十足', 'person-running', Color(0xFF26A69A), '状态很好，记得也给身体留出休息', 1.5),
  MoodInfo('atease', '安心', 'herb', Color(0xFF26C6DA), '在熟悉的节奏里慢慢呼吸，这就很好', 0.6),
  MoodInfo('nostalgic', '怀念', 'fallen-leaf', Color(0xFFA1887F), '想起过去的人和事，珍惜这份回忆', 0.1),
  MoodInfo('confused', '迷茫', 'thinking-face', Color(0xFF78909C), '不确定的时候，先把问题一条条写下来', -0.4),
];

MoodInfo moodOf(String id) => moods.firstWhere((m) => m.id == id, orElse: () => moods[2]);

class WeatherInfo {
  const WeatherInfo(this.id, this.label, this.icon);
  final String id;
  final String label;
  final String icon;
}

const List<WeatherInfo> weathers = [
  WeatherInfo('sunny', '晴天', 'sun'),
  WeatherInfo('cloudy', '阴天', 'cloud'),
  WeatherInfo('rainy', '雨天', 'cloud-with-rain'),
  WeatherInfo('snowy', '雪天', 'snowflake'),
  WeatherInfo('windy', '有风', 'leaf-fluttering-in-wind'),
];

WeatherInfo weatherOf(String id) => weathers.firstWhere((w) => w.id == id, orElse: () => weathers[0]);

const List<String> weekNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

String two(int n) => n.toString().padLeft(2, '0');

String dayKey(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}';

DateTime parseDay(String s) {
  final p = s.split('-');
  return DateTime(int.parse(p[0]), int.parse(p[1]), int.parse(p[2]));
}

String nowTime() {
  final d = DateTime.now();
  return '${two(d.hour)}:${two(d.minute)}';
}

String cnDate(String day) {
  final d = parseDay(day);
  return '${d.month}月${d.day}日 ${weekNames[d.weekday - 1]}';
}

/// 正文字体样式（中文槽位；英文与数字由 ScriptText 按字符切换）
TextStyle bodyStyle({double size = 14.5, Color? color, FontWeight weight = FontWeight.w400, double height = 1.55}) {
  return TextStyle(
    fontSize: size,
    height: height,
    color: color ?? pal.ink,
    fontWeight: weight,
    fontFamily: fontFamily,
  );
}

/// 按行数截断正文：被截断时去掉省略处前的句末标点，避免「。…」重复。
String fitText(String s, TextStyle style, double width, int lines) {
  bool exceeds(String t) {
    final p = TextPainter(text: TextSpan(text: t, style: style), maxLines: lines, textDirection: TextDirection.ltr);
    p.layout(maxWidth: width);
    return p.didExceedMaxLines;
  }

  if (!exceeds(s)) return s;
  var lo = 0;
  var hi = s.length;
  while (lo < hi) {
    final mid = (lo + hi + 1) ~/ 2;
    final candidate = '${s.substring(0, mid).trimRight()}…';
    if (exceeds(candidate)) {
      hi = mid - 1;
    } else {
      lo = mid;
    }
  }
  final cut = s.substring(0, lo).replaceAll(RegExp(r'[\s。，、；：,.;:！？!?…]+$'), '');
  return '$cut…';
}
