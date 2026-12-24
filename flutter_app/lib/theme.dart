import 'package:flutter/material.dart';

/// 配色（来自原版对象池还原的色值，见 docs/REUSED_ORIGINAL_SPEC.md）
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

final Map<String, Palette> palettes = {
  'shuyi': palShuyi,
  'autumn': palAutumn,
  'night': palNight,
  'pure': palPure,
  'mist': palMist,
};

/// 当前配色（切换主题后由应用根组件刷新）
Palette pal = palShuyi;

/// 内置字体：id、名称、说明。自定义字体由设定页导入，id 为 custom。
const List<List<String>> fontOptions = [
  ['system', '系统默认', '清晰易读，适合长文'],
  ['song', '宋体', '端庄清雅，书卷气息'],
  ['hand', '行楷手写', '温柔手写，提笔留念'],
  ['cute', '可爱圆体', '圆润可爱，活泼手账'],
  ['yuan', '清新圆体', '轻盈清雅，信纸风格'],
  ['grass', '草书', '挥洒写意，随性记录'],
];

/// 当前正文字体族（null 表示系统默认）
String? fontFamily;

/// 切换字体。custom 时使用导入字体注册的族名。
void applyFont(String id, {String? customFamily}) {
  if (id == 'custom') {
    fontFamily = customFamily;
    return;
  }
  const families = <String, String>{
    'song': 'ZCOOLXiaoWei',
    'hand': 'MaShanZheng',
    'cute': 'ZCOOLKuaiLe',
    'yuan': 'ZCOOLKuaiLe',
    'grass': 'LongCang',
  };
  fontFamily = families[id];
}

/// 心情：icon 为 assets/emoji 下的 Fluent Emoji（flat）文件名
class MoodInfo {
  const MoodInfo(this.id, this.label, this.icon, this.color, this.tip);
  final String id;
  final String label;
  final String icon;
  final Color color;
  final String tip;
}

const List<MoodInfo> moods = [
  MoodInfo('ecstasy', '狂喜', 'star-struck', Color(0xFFF1A80B), '这个月你能量满满！记得分享快乐给身边的人'),
  MoodInfo('happy', '开心', 'smiling-face-with-smiling-eyes', Color(0xFF4CB050), '这个月心情不错，保持这份好心情继续前行'),
  MoodInfo('calm', '平静', 'relieved-face', Color(0xFF2196F3), '这个月内心平静安详，享受这份宁静时光'),
  MoodInfo('gloomy', '阴郁', 'disappointed-face', Color(0xFF9C28B1), '这个月有些小情绪，不妨出去走走散散心'),
  MoodInfo('sad', '难过', 'crying-face', Color(0xFFE91E63), '这个月辛苦了，给自己一个温暖的拥抱'),
];

MoodInfo moodOf(String id) => moods.firstWhere((m) => m.id == id, orElse: () => moods[1]);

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

/// 正文字体样式（随设置切换字体）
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
