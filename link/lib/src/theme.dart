import 'package:flutter/material.dart';

/// 配色（全局主题）。字段语义与书忆的设计说明一致：
/// - bg：页面底色；card：卡片、底栏、对话框底；
/// - primary：强调色（选中态、主按钮、图标）；deep：文字链接与选中文字（亮色中更深，暗色中更亮）；
/// - soft：浅底、分隔线、滑块底（不用于文字）；ink：正文；muted：次要文字。
/// 亮暗跟随配色。浅色配色在"深色"模式下会派生一套深色底（见 _deriveDark）。
class AppPalette {
  const AppPalette({
    required this.id,
    required this.name,
    required this.primary,
    required this.deep,
    required this.bg,
    required this.card,
    required this.soft,
    required this.ink,
    required this.muted,
    this.dark = false,
  });

  final String id;
  final String name;
  final Color primary;
  final Color deep;
  final Color bg;
  final Color card;
  final Color soft;
  final Color ink;
  final Color muted;
  final bool dark;
}

// 默认配色：涟青（Link 品牌色，与图标一致）。
const AppPalette palTeal = AppPalette(
  id: 'teal',
  name: '涟青',
  primary: Color(0xFF0E9F9A),
  deep: Color(0xFF0B7C78),
  bg: Color(0xFFF4F7F8),
  card: Color(0xFFFFFFFF),
  soft: Color(0xFFDDEFEE),
  ink: Color(0xFF17302F),
  muted: Color(0xFF7A8C8B),
);

// 以下 18 套来自设计说明（书忆 技术指南 04 章），去掉了书忆自己的"青纸墨绿"。
const AppPalette palAutumn = AppPalette(
  id: 'autumn', name: '暮秋暖橙',
  primary: Color(0xFFE2A48E), deep: Color(0xFFD48265), bg: Color(0xFFFCF7F2), card: Color(0xFFFFFFFF),
  soft: Color(0xFFF7EBDD), ink: Color(0xFF3D2C2A), muted: Color(0xFF9A8A84),
);
const AppPalette palNight = AppPalette(
  id: 'night', name: '深墨夜鸮',
  primary: Color(0xFF6E947B), deep: Color(0xFF9CB597), bg: Color(0xFF161A18), card: Color(0xFF202622),
  soft: Color(0xFF2A332D), ink: Color(0xFFE2E7E2), muted: Color(0xFF8C958E), dark: true,
);
const AppPalette palPure = AppPalette(
  id: 'pure', name: '极简素白',
  primary: Color(0xFF333333), deep: Color(0xFF111111), bg: Color(0xFFF7F7F7), card: Color(0xFFFFFFFF),
  soft: Color(0xFFEBEBEB), ink: Color(0xFF111111), muted: Color(0xFF8A8A8A),
);
const AppPalette palMist = AppPalette(
  id: 'mist', name: '雨后青雾',
  primary: Color(0xFF6E9A96), deep: Color(0xFF4E7874), bg: Color(0xFFF4F8F7), card: Color(0xFFFFFFFF),
  soft: Color(0xFFE3F0EE), ink: Color(0xFF263A38), muted: Color(0xFF7F9391),
);
const AppPalette palMorandi = AppPalette(
  id: 'morandi', name: '莫兰迪雾蓝',
  primary: Color(0xFF8FA3B5), deep: Color(0xFF5F7587), bg: Color(0xFFF6F8FA), card: Color(0xFFFFFFFF),
  soft: Color(0xFFE4EAF0), ink: Color(0xFF2E3A46), muted: Color(0xFF8A96A0),
);
const AppPalette palSakura = AppPalette(
  id: 'sakura', name: '樱花粉雾',
  primary: Color(0xFFE8A0B4), deep: Color(0xFFC9708A), bg: Color(0xFFFFF8FA), card: Color(0xFFFFFFFF),
  soft: Color(0xFFFBE4EA), ink: Color(0xFF4A2B36), muted: Color(0xFFA08890),
);
const AppPalette palMatcha = AppPalette(
  id: 'matcha', name: '抹茶清露',
  primary: Color(0xFF9DB88C), deep: Color(0xFF6D8C5E), bg: Color(0xFFF8FAF4), card: Color(0xFFFFFFFF),
  soft: Color(0xFFE6EFDB), ink: Color(0xFF2F3C26), muted: Color(0xFF889480),
);
const AppPalette palLavender = AppPalette(
  id: 'lavender', name: '薰衣草梦',
  primary: Color(0xFFA99BD0), deep: Color(0xFF7D6DAE), bg: Color(0xFFFAF8FD), card: Color(0xFFFFFFFF),
  soft: Color(0xFFECE8F5), ink: Color(0xFF332B45), muted: Color(0xFF908AA0),
);
const AppPalette palOcean = AppPalette(
  id: 'ocean', name: '海盐蓝',
  primary: Color(0xFF5FA8C8), deep: Color(0xFF3C7FA0), bg: Color(0xFFF5FAFC), card: Color(0xFFFFFFFF),
  soft: Color(0xFFDFEEF5), ink: Color(0xFF22384A), muted: Color(0xFF7F98A6),
);
const AppPalette palLatte = AppPalette(
  id: 'latte', name: '拿铁暖棕',
  primary: Color(0xFFC8A07A), deep: Color(0xFF98704C), bg: Color(0xFFFBF7F2), card: Color(0xFFFFFFFF),
  soft: Color(0xFFF3E7D9), ink: Color(0xFF3E2F22), muted: Color(0xFF9C8A7A),
);
const AppPalette palMidnight = AppPalette(
  id: 'midnight', name: '午夜蓝',
  primary: Color(0xFF5C7FB0), deep: Color(0xFF9AB8E0), bg: Color(0xFF121A26), card: Color(0xFF1B2635),
  soft: Color(0xFF243347), ink: Color(0xFFE3EAF5), muted: Color(0xFF8D9AAE), dark: true,
);
const AppPalette palGraphite = AppPalette(
  id: 'graphite', name: '石墨灰',
  primary: Color(0xFF9AA7B4), deep: Color(0xFFC4CDD6), bg: Color(0xFF1C1C1E), card: Color(0xFF2A2A2D),
  soft: Color(0xFF33363B), ink: Color(0xFFE8EAEE), muted: Color(0xFF8D939B), dark: true,
);
const AppPalette palPeach = AppPalette(
  id: 'peach', name: '蜜桃奶油',
  primary: Color(0xFFF0A77E), deep: Color(0xFFD9825A), bg: Color(0xFFFFF6EE), card: Color(0xFFFFFFFF),
  soft: Color(0xFFFCE6D8), ink: Color(0xFF4A2F22), muted: Color(0xFFA88B7B),
);
const AppPalette palDusk = AppPalette(
  id: 'dusk', name: '暮色紫',
  primary: Color(0xFFA99BD0), deep: Color(0xFFC4B8E6), bg: Color(0xFF1A1624), card: Color(0xFF241F33),
  soft: Color(0xFF2C2640), ink: Color(0xFFE9E4F5), muted: Color(0xFF8E88A3), dark: true,
);
const AppPalette palForest = AppPalette(
  id: 'forest', name: '深林墨绿',
  primary: Color(0xFF7CB08C), deep: Color(0xFFA6D2B3), bg: Color(0xFF101A15), card: Color(0xFF182620),
  soft: Color(0xFF1F3128), ink: Color(0xFFE3EEE6), muted: Color(0xFF86998D), dark: true,
);
const AppPalette palEmber = AppPalette(
  id: 'ember', name: '炭火橙',
  primary: Color(0xFFE2A48E), deep: Color(0xFFF0C2B0), bg: Color(0xFF1C1714), card: Color(0xFF27201C),
  soft: Color(0xFF352A24), ink: Color(0xFFF3E8E2), muted: Color(0xFF9A8A84), dark: true,
);
const AppPalette palSlate = AppPalette(
  id: 'slate', name: '石板青',
  primary: Color(0xFF6FB3C4), deep: Color(0xFF9ACFDB), bg: Color(0xFF132026), card: Color(0xFF1B2D35),
  soft: Color(0xFF223840), ink: Color(0xFFE1EEF2), muted: Color(0xFF8097A0), dark: true,
);
const AppPalette palCoal = AppPalette(
  id: 'coal', name: '煤黑',
  primary: Color(0xFFC9C9C9), deep: Color(0xFFE6E6E6), bg: Color(0xFF161616), card: Color(0xFF202020),
  soft: Color(0xFF2A2A2A), ink: Color(0xFFEDEDED), muted: Color(0xFF8A8A8A), dark: true,
);

/// 可选配色，共 19 套：亮色 11 套在前，暗色 8 套在后（与设计说明一致）。
const List<AppPalette> kPalettes = [
  palTeal, palAutumn, palMist, palSakura, palMatcha, palMorandi,
  palLavender, palOcean, palLatte, palPeach, palPure,
  palNight, palMidnight, palGraphite, palDusk, palForest, palEmber, palSlate, palCoal,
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
      deep: r.deep,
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

/// 浅色配色切到深色：沿用主色的色相，底色与卡片逐级变亮，层次靠颜色差而不是阴影。
AppPalette _deriveDark(AppPalette p) {
  final hsl = HSLColor.fromColor(p.primary);
  Color tone(double l) => HSLColor.fromAHSL(1, hsl.hue, hsl.saturation * 0.5, l).toColor();
  return AppPalette(
    id: p.id,
    name: p.name,
    primary: p.primary,
    deep: tone(0.78),
    bg: tone(0.09),
    card: tone(0.14),
    soft: tone(0.22),
    ink: const Color(0xFFEDF2F0),
    muted: const Color(0xFF9AA5A2),
    dark: true,
  );
}

/// 字号层级（设计说明 05 章）：品牌 22 / 页面标题 19 / 区块标题 17 / 正文 15 / 小标题 14 / 说明 12.5 / 注释 12 / 标签 11。
TextTheme _textTheme(AppPalette p) {
  final base = (p.dark ? ThemeData.dark() : ThemeData.light()).textTheme;
  final ink = p.ink;
  final muted = p.muted;
  return base
      .apply(bodyColor: ink, displayColor: ink)
      .copyWith(
        titleLarge: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: ink, height: 1.3),
        titleMedium: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: ink, height: 1.3),
        titleSmall: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: ink, height: 1.4),
        bodyLarge: TextStyle(fontSize: 15, color: ink, height: 1.6),
        bodyMedium: TextStyle(fontSize: 14, color: ink, height: 1.5),
        bodySmall: TextStyle(fontSize: 12.5, color: muted, height: 1.5),
        labelLarge: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: ink),
        labelSmall: TextStyle(fontSize: 11, color: muted),
      );
}

/// 根据配色生成 Material 主题。卡片没有描边，用轻投影；圆角与设计说明一致（卡片 20、对话框 26、输入框 14）。
ThemeData buildAppTheme(AppPalette p) {
  final brightness = p.dark ? Brightness.dark : Brightness.light;
  final onPrimary = p.primary.computeLuminance() > 0.5 ? const Color(0xFF111111) : Colors.white;
  final scheme = ColorScheme.fromSeed(seedColor: p.primary, brightness: brightness).copyWith(
    primary: p.primary,
    onPrimary: onPrimary,
    secondary: p.deep,
    surface: p.bg,
    onSurface: p.ink,
    surfaceContainerHigh: p.soft,
    outline: p.muted,
    outlineVariant: p.soft,
  );
  final text = _textTheme(p);
  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    textTheme: text,
    scaffoldBackgroundColor: p.bg,
    extensions: [PaletteTheme(p)],
    appBarTheme: AppBarTheme(
      backgroundColor: p.bg,
      foregroundColor: p.ink,
      centerTitle: false,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: text.titleLarge,
      toolbarHeight: 64,
    ),
    cardTheme: CardThemeData(
      elevation: 2,
      shadowColor: const Color(0x14000000),
      surfaceTintColor: Colors.transparent,
      color: p.card,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(kRadiusCard)),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: p.card,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(kRadiusDialog)),
      titleTextStyle: text.titleMedium,
      contentTextStyle: text.bodyMedium,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        shape: const StadiumBorder(),
        padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: p.card,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(kRadiusInner), borderSide: BorderSide.none),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(kRadiusInner), borderSide: BorderSide.none),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(kRadiusInner),
        borderSide: BorderSide(color: p.primary, width: 1.2),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: p.ink,
      contentTextStyle: TextStyle(color: p.bg, fontSize: 13),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(kRadiusInner)),
    ),
    dividerColor: p.soft,
  );
}

/// 配色随 ThemeData 下发：组件用 context.pal / context.brand 读取，切换配色时自动重建。
/// 圆角token（对齐书忆 06-布局与尺寸）：全局只用这几个值。
const double kRadiusPill = 999; // 底栏、分段、输入框、徽标
const double kRadiusCard = 20; // 卡片
const double kRadiusControl = 16; // 气泡、选项块、分段内部
const double kRadiusInner = 14; // 文件卡片、输入框、提示条
const double kRadiusDialog = 26; // 对话框、底部弹层

class PaletteTheme extends ThemeExtension<PaletteTheme> {
  const PaletteTheme(this.p);

  final AppPalette p;

  @override
  PaletteTheme copyWith({AppPalette? p}) => PaletteTheme(p ?? this.p);

  @override
  PaletteTheme lerp(ThemeExtension<PaletteTheme>? other, double t) => this;
}

extension PaletteContext on BuildContext {
  AppPalette get pal => Theme.of(this).extension<PaletteTheme>()?.p ?? palTeal;

  Color get brand => pal.primary;
}
