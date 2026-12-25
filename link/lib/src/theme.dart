import 'package:flutter/material.dart';

/// 配色（全局主题）。
/// - 浅色配色（dark: false）在深色模式下会自动派生一套深色背景，主色保持不变；
/// - 深色配色（dark: true）始终是深色。
/// 主色在明暗模式之间保持一致，所以桌面图标与品牌色不会因为系统明暗切换而变化。
class AppPalette {
  const AppPalette({
    required this.id,
    required this.name,
    required this.primary,
    required this.bg,
    required this.card,
    required this.soft,
    required this.ink,
    required this.muted,
    this.dark = false,
  });

  final String id;
  final String name;

  /// 主色：按钮、选中态、气泡与图标强调色。
  final Color primary;
  final Color bg;
  final Color card;

  /// 柔和底色：选中背景、分割线、边框。
  final Color soft;
  final Color ink;
  final Color muted;
  final bool dark;
}

const AppPalette palTeal = AppPalette(
  id: 'teal',
  name: '涟青',
  primary: Color(0xFF0E9F9A),
  bg: Color(0xFFF4F7F8),
  card: Color(0xFFFFFFFF),
  soft: Color(0xFFDDEFEE),
  ink: Color(0xFF17302F),
  muted: Color(0xFF7A8C8B),
);

const AppPalette palAutumn = AppPalette(
  id: 'autumn',
  name: '暮秋',
  primary: Color(0xFFC9704A),
  bg: Color(0xFFFCF7F2),
  card: Color(0xFFFFFFFF),
  soft: Color(0xFFF7EBDD),
  ink: Color(0xFF3D2C2A),
  muted: Color(0xFF9A8A84),
);

const AppPalette palSakura = AppPalette(
  id: 'sakura',
  name: '樱花',
  primary: Color(0xFFD9809A),
  bg: Color(0xFFFFF8FA),
  card: Color(0xFFFFFFFF),
  soft: Color(0xFFFBE4EA),
  ink: Color(0xFF4A2B36),
  muted: Color(0xFFA08890),
);

const AppPalette palMatcha = AppPalette(
  id: 'matcha',
  name: '抹茶',
  primary: Color(0xFF6D8C5E),
  bg: Color(0xFFF8FAF4),
  card: Color(0xFFFFFFFF),
  soft: Color(0xFFE6EFDB),
  ink: Color(0xFF2F3C26),
  muted: Color(0xFF889480),
);

const AppPalette palMorandi = AppPalette(
  id: 'morandi',
  name: '雾蓝',
  primary: Color(0xFF5F7587),
  bg: Color(0xFFF6F8FA),
  card: Color(0xFFFFFFFF),
  soft: Color(0xFFE4EAF0),
  ink: Color(0xFF2E3A46),
  muted: Color(0xFF8A96A0),
);

const AppPalette palOcean = AppPalette(
  id: 'ocean',
  name: '海盐',
  primary: Color(0xFF3C7FA0),
  bg: Color(0xFFF5FAFC),
  card: Color(0xFFFFFFFF),
  soft: Color(0xFFDFEEF5),
  ink: Color(0xFF22384A),
  muted: Color(0xFF7F98A6),
);

const AppPalette palGraphite = AppPalette(
  id: 'graphite',
  name: '石墨',
  primary: Color(0xFFA9B4C0),
  bg: Color(0xFF1C1C1E),
  card: Color(0xFF2A2A2D),
  soft: Color(0xFF33363B),
  ink: Color(0xFFE8EAEE),
  muted: Color(0xFF8D939B),
  dark: true,
);

const AppPalette palMidnight = AppPalette(
  id: 'midnight',
  name: '午夜',
  primary: Color(0xFF7FA3D6),
  bg: Color(0xFF121A26),
  card: Color(0xFF1B2635),
  soft: Color(0xFF243347),
  ink: Color(0xFFE3EAF5),
  muted: Color(0xFF8D9AAE),
  dark: true,
);

/// 可选配色（设置页与图标切换都按此顺序）。
const List<AppPalette> kPalettes = [
  palTeal,
  palAutumn,
  palSakura,
  palMatcha,
  palMorandi,
  palOcean,
  palGraphite,
  palMidnight,
];

AppPalette paletteById(String id) {
  for (final p in kPalettes) {
    if (p.id == id) return p;
  }
  return palTeal;
}

/// 按明暗与纯黑设置得到实际使用的配色。
AppPalette resolvePalette(AppPalette p, {required bool dark, required bool pureBlack}) {
  var r = p;
  if (dark && !p.dark) r = _deriveDark(p);
  if (r.dark && pureBlack) {
    r = AppPalette(
      id: r.id,
      name: r.name,
      primary: r.primary,
      bg: const Color(0xFF000000),
      card: const Color(0xFF0E0E0E),
      soft: r.soft,
      ink: r.ink,
      muted: r.muted,
      dark: true,
    );
  }
  return r;
}

AppPalette _deriveDark(AppPalette p) {
  final hsl = HSLColor.fromColor(p.primary);
  Color tone(double l) => HSLColor.fromAHSL(1, hsl.hue, hsl.saturation * 0.5, l).toColor();
  return AppPalette(
    id: p.id,
    name: p.name,
    primary: p.primary,
    bg: tone(0.09),
    card: tone(0.14),
    soft: tone(0.22),
    ink: const Color(0xFFEDF2F0),
    muted: const Color(0xFF9AA5A2),
    dark: true,
  );
}

/// 根据配色生成 Material 主题。
ThemeData buildAppTheme(AppPalette p) {
  final brightness = p.dark ? Brightness.dark : Brightness.light;
  final onPrimary = p.primary.computeLuminance() > 0.5 ? const Color(0xFF111111) : Colors.white;
  final scheme = ColorScheme.fromSeed(seedColor: p.primary, brightness: brightness).copyWith(
    primary: p.primary,
    onPrimary: onPrimary,
    surface: p.bg,
    onSurface: p.ink,
    surfaceContainerHigh: p.soft,
    outline: p.muted,
    outlineVariant: p.soft,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: p.bg,
    appBarTheme: AppBarTheme(
      backgroundColor: p.bg,
      foregroundColor: p.ink,
      centerTitle: false,
      elevation: 0,
      scrolledUnderElevation: 0,
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: p.card,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: p.soft),
      ),
    ),
    dividerColor: p.soft,
  );
}
