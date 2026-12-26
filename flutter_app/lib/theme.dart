import 'package:flutter/material.dart';

/// Aether 语义配色（9 字段职责制，移植自《工具类软件-设计总结分册》04）。
///
/// 设计规则：颜色只按职责使用，不跨用途借用。
/// - [bg] 页面底 / [card] 卡片底 / [soft] 浅底（分隔、滑块底、描边）
/// - [primary] 强调（选中图形、主按钮）/ [deep] 深强调（需要文字对比时的强调色）
/// - [ink] 正文 / [muted] 次要（只用于次要信息）/ [dark] 明暗标记
class AetherPalette {
  final String id;
  final String name;
  final bool dark;
  final Color bg;
  final Color card;
  final Color primary;
  final Color deep;
  final Color soft;
  final Color ink;
  final Color muted;
  final Color outline;
  final Color error;
  final Color tertiary;

  const AetherPalette({
    required this.id,
    required this.name,
    required this.dark,
    required this.bg,
    required this.card,
    required this.primary,
    required this.deep,
    required this.soft,
    required this.ink,
    required this.muted,
    required this.outline,
    required this.error,
    required this.tertiary,
  });

  /// 纯黑模式是独立开关，不是配色（分册 04 §4.3）。
  /// 仅对暗色配色生效：底色纯黑、卡片 #0E0E0E，方便 AMOLED 省电。
  AetherPalette pureBlackOf() {
    if (!dark) return this;
    return AetherPalette(
      id: '$id-pureblack',
      name: name,
      dark: dark,
      bg: const Color(0xFF000000),
      card: const Color(0xFF0E0E0E),
      primary: primary,
      deep: deep,
      soft: soft,
      ink: ink,
      muted: muted,
      outline: outline,
      error: error,
      tertiary: tertiary,
    );
  }

  Color get onPrimary => primary.computeLuminance() > 0.42
      ? const Color(0xFF111111)
      : Colors.white;

  ColorScheme toColorScheme() {
    final brightness = dark ? Brightness.dark : Brightness.light;
    final primaryContainer = Color.lerp(primary, card, 0.78) ?? primary;
    return ColorScheme(
      brightness: brightness,
      primary: primary,
      onPrimary: onPrimary,
      primaryContainer: primaryContainer,
      onPrimaryContainer: deep,
      secondary: muted,
      onSecondary: card,
      secondaryContainer: soft,
      onSecondaryContainer: ink,
      tertiary: tertiary,
      onTertiary: onPrimary,
      tertiaryContainer: soft,
      onTertiaryContainer: ink,
      error: error,
      onError: Colors.white,
      errorContainer: Color.lerp(error, card, 0.82) ?? error,
      onErrorContainer: ink,
      surface: bg,
      onSurface: ink,
      surfaceContainerHighest: soft,
      onSurfaceVariant: muted,
      outline: outline,
      outlineVariant: soft,
      surfaceTint: Colors.transparent,
    );
  }

  ThemeData toThemeData() {
    final scheme = toColorScheme();
    final textTheme = aetherTextTheme(ink, muted);
    return ThemeData(
      colorScheme: scheme,
      scaffoldBackgroundColor: bg,
      canvasColor: bg,
      cardColor: card,
      dividerColor: soft,
      textTheme: textTheme,
      primaryTextTheme: textTheme,
      iconTheme: IconThemeData(color: ink),
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.transparent,
        foregroundColor: ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: textTheme.titleLarge,
      ),
      cardTheme: CardThemeData(
        color: card,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AetherDimens.cardRadius),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: card,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AetherDimens.dialogRadius),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: Colors.transparent,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: Colors.transparent,
      ),
      chipTheme: ChipThemeData(
        backgroundColor: soft,
        selectedColor: primary,
        labelStyle: textTheme.labelMedium,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
        side: BorderSide.none,
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return onPrimary;
          return muted;
        }),
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return primary;
          return soft;
        }),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: primary,
        circularTrackColor: soft,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: primary,
          foregroundColor: onPrimary,
          minimumSize: const Size(44, 44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AetherDimens.buttonRadius),
          ),
          textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: deep,
          side: BorderSide(color: outline),
          minimumSize: const Size(44, 44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AetherDimens.buttonRadius),
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: soft.withValues(alpha: 0.55),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AetherDimens.fieldRadius),
          borderSide: BorderSide.none,
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AetherDimens.fieldRadius),
          borderSide: BorderSide.none,
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AetherDimens.fieldRadius),
          borderSide: BorderSide(color: primary, width: 1.6),
        ),
        hintStyle: TextStyle(color: muted, fontSize: 15),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 14,
          vertical: 12,
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: inverseSurfaceFor(this),
        contentTextStyle: TextStyle(color: bg, fontSize: 14),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AetherDimens.dialogRadius),
        ),
      ),
    );
  }
}

Color inverseSurfaceFor(AetherPalette p) => p.dark ? p.card : p.ink;

/// 字号层级（分册 05 §5.5）：品牌 22 / 页面 19 / 区块 17 / 正文 15 / 说明 12.5–13 / 标签 11。
/// 全应用最多复用这 5 级，不另起字号。
TextTheme aetherTextTheme(Color ink, Color muted) {
  const base = TextStyle(
    fontFamilyFallback: ['Noto Sans SC', 'Microsoft YaHei'],
  );
  return TextTheme(
    displaySmall: base.copyWith(
      fontSize: 26,
      fontWeight: FontWeight.w800,
      color: ink,
      height: 1.2,
    ),
    headlineSmall: base.copyWith(
      fontSize: 22,
      fontWeight: FontWeight.w800,
      color: ink,
      height: 1.25,
    ),
    titleLarge: base.copyWith(
      fontSize: 19,
      fontWeight: FontWeight.w800,
      color: ink,
      height: 1.3,
    ),
    titleMedium: base.copyWith(
      fontSize: 17,
      fontWeight: FontWeight.w800,
      color: ink,
      height: 1.35,
    ),
    titleSmall: base.copyWith(
      fontSize: 15,
      fontWeight: FontWeight.w700,
      color: ink,
      height: 1.4,
    ),
    bodyLarge: base.copyWith(fontSize: 15, color: ink, height: 1.6),
    bodyMedium: base.copyWith(fontSize: 14, color: ink, height: 1.55),
    bodySmall: base.copyWith(fontSize: 12.5, color: muted, height: 1.5),
    labelLarge: base.copyWith(
      fontSize: 15,
      fontWeight: FontWeight.w700,
      color: ink,
    ),
    labelMedium: base.copyWith(
      fontSize: 13,
      fontWeight: FontWeight.w600,
      color: ink,
    ),
    labelSmall: base.copyWith(fontSize: 11, color: muted, height: 1.3),
  );
}

/// 动效令牌（分册 09 §9.1）。全应用只用这几个时长，新增页面不得另起时长。
abstract final class AetherMotion {
  static const fast = Duration(milliseconds: 180); // 颜色/图标/小尺寸
  static const mid = Duration(milliseconds: 280); // 分段滑块、标签切换（手机淡入）
  static const desktopMid = Duration(milliseconds: 220); // 电脑整宽轮播
  static const press = Duration(milliseconds: 120); // 按压反馈
  static const pageIn = Duration(milliseconds: 320); // 页面推入
  static const pageOut = Duration(milliseconds: 260); // 页面返回
  static const dialogIn = Duration(milliseconds: 260);
  static const dialogOut = Duration(milliseconds: 180);
  static const sheetIn = Duration(milliseconds: 260);
  static const sheetOut = Duration(milliseconds: 200);
  static const orientation = Duration(milliseconds: 420); // 横竖屏/底栏↔侧栏互换
  static const listIn = Duration(milliseconds: 520); // 列表入场（一次性）
  static const snap = Duration(milliseconds: 280); // 底栏滑块吸附（分册 V15 已核定）
  static const toastFadeAt = Duration(milliseconds: 1900);
  static const toastRemoveAt = Duration(milliseconds: 2200);

  static const enterCurve = Curves.easeOutCubic;
  static const exitCurve = Curves.easeInCubic;
  static const orientCurve = Curves.easeInOutCubic;
  static const backCurve = Curves.easeOutBack;
  static const pressCurve = Curves.easeOut;
}

/// 尺寸令牌（分册 06 + 现有 Android dimens 融合）。
abstract final class AetherDimens {
  static const screenPadding = 16.0;
  static const topBarHeight = 64.0;
  static const bottomBarHeight = 96.0;
  static const bottomBarCapsuleHeight = 64.0;
  static const cardRadius = 20.0; // 内容卡片（分册）；漫画封面用 coverRadius
  static const coverRadius = 12.0; // 沿用现 Android list_selector_corner
  static const dialogRadius = 26.0;
  static const fieldRadius = 14.0;
  static const buttonRadius = 16.0;
  static const segmentedHeight = 38.0;
  static const listRowHeight = 120.0; // manga_list_details_item_height
  static const chapterRowHeight = 48.0; // chapter_list_item_height
  static const minTap = 44.0;
  static const railWidth = 92.0;
  static const railInnerWidth = 76.0;
  static const railTabHeight = 58.0;
  static const railGap = 8.0;
  static const preferredGridWidth = 120.0;
}

/// 页面底部留白：16 + 悬浮底栏预留（分册 V16 的核定值）。
/// 内容从栏下方穿过，靠这一段留白保证最后一项完整滑出。
double bottomBarSpace(BuildContext context, {required bool railVisible}) {
  final insets = MediaQuery.paddingOf(context);
  if (railVisible) return 16 + insets.bottom;
  return AetherDimens.bottomBarHeight + 16 + insets.bottom;
}

/// 全局设置（纯 Dart 状态，无额外状态库依赖）。
enum OrientationMode { auto, portrait, landscape }

enum ReaderDefaultMode { paged, webtoon }

class AetherSettings {
  final String paletteId;
  final bool pureBlack;
  final OrientationMode orientationMode;
  final bool sideBarOnRight;
  final ReaderDefaultMode readerMode;

  const AetherSettings({
    required this.paletteId,
    this.pureBlack = false,
    this.orientationMode = OrientationMode.auto,
    this.sideBarOnRight = true,
    this.readerMode = ReaderDefaultMode.webtoon,
  });

  AetherPalette get palette =>
      paletteById(paletteId).let((p) => pureBlack ? p.pureBlackOf() : p);

  AetherSettings copyWith({
    String? paletteId,
    bool? pureBlack,
    OrientationMode? orientationMode,
    bool? sideBarOnRight,
    ReaderDefaultMode? readerMode,
  }) {
    return AetherSettings(
      paletteId: paletteId ?? this.paletteId,
      pureBlack: pureBlack ?? this.pureBlack,
      orientationMode: orientationMode ?? this.orientationMode,
      sideBarOnRight: sideBarOnRight ?? this.sideBarOnRight,
      readerMode: readerMode ?? this.readerMode,
    );
  }
}

extension<T> on T {
  R let<R>(R Function(T) f) => f(this);
}

/// 依据系统亮暗取默认配色对（之后以用户选定为准，不跟随系统切换）。
String initialPaletteId(Brightness brightness) =>
    brightness == Brightness.dark ? 'aether_dark' : 'aether_light';

AetherPalette paletteById(String id) => aetherPalettes.firstWhere(
  (p) => p.id == id,
  orElse: () => aetherPalettes.first,
);

Color _c(int v) => Color(v);

// 颜色值逐项移植自现 Android 工程：
// - values/colors_aether.xml + values-night/colors_aether.xml（默认 Aether）
// - values/colors_themed.xml + values-night/colors_themed.xml（9 套命名主题）
// - 《设计总结分册》04 的「青纸墨绿 / 深墨夜鸮」作为新增纸墨套（保留书忆默认气质）
// 语义映射：bg=background/surface，card=最低层容器（亮）/容器层（暗需亮一级），
// soft=surfaceVariant，deep=onPrimaryContainer（两个暗色例外见注释）。
final List<AetherPalette> aetherPalettes = [
  // ---- Aether 默认 ----
  AetherPalette(
    id: 'aether_light',
    name: 'Aether 默认',
    dark: false,
    bg: _c(0xFFFEFBFF),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF0059C8),
    deep: _c(0xFF001944),
    soft: _c(0xFFE1E2EC),
    ink: _c(0xFF1B1B1F),
    muted: _c(0xFF44464F),
    outline: _c(0xFF757780),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF725573),
  ),
  AetherPalette(
    id: 'aether_dark',
    name: 'Aether 默认',
    dark: true,
    bg: _c(0xFF121316),
    card: _c(0xFF1F1F23),
    primary: _c(0xFFABC7FF),
    deep: _c(0xFFD7E3FF),
    soft: _c(0xFF44474E),
    ink: _c(0xFFC7C6CA),
    muted: _c(0xFFC4C6D0),
    outline: _c(0xFF8E9099),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFDDBCE0),
  ),
  // ---- Totoro ----
  AetherPalette(
    id: 'totoro_light',
    name: 'Totoro',
    dark: false,
    bg: _c(0xFFF9F9FF),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF3C6090),
    deep: _c(0xFF224876),
    soft: _c(0xFFE0E2EC),
    ink: _c(0xFF191C20),
    muted: _c(0xFF43474E),
    outline: _c(0xFF74777F),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF6E5676),
  ),
  AetherPalette(
    id: 'totoro_dark',
    name: 'Totoro',
    dark: true,
    bg: _c(0xFF111318),
    card: _c(0xFF1D2024),
    primary: _c(0xFFA6C8FF),
    deep: _c(0xFFD4E3FF),
    soft: _c(0xFF43474E),
    ink: _c(0xFFE1E2E9),
    muted: _c(0xFFC3C6CF),
    outline: _c(0xFF8D9199),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFDABDE2),
  ),
  // ---- Asuka ----
  AetherPalette(
    id: 'asuka_light',
    name: 'Asuka',
    dark: false,
    bg: _c(0xFFFFF8F6),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF904A40),
    deep: _c(0xFF73342B),
    soft: _c(0xFFF5DDDA),
    ink: _c(0xFF231918),
    muted: _c(0xFF534341),
    outline: _c(0xFF857370),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF705C2E),
  ),
  AetherPalette(
    id: 'asuka_dark',
    name: 'Asuka',
    dark: true,
    bg: _c(0xFF1A1110),
    card: _c(0xFF271D1C),
    primary: _c(0xFFFFB4A8),
    deep: _c(0xFFFFDAD5),
    soft: _c(0xFF534341),
    ink: _c(0xFFF1DEDC),
    muted: _c(0xFFD8C2BE),
    outline: _c(0xFFA08C89),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFDEC38C),
  ),
  // ---- Itsuka（暗色 deep 取 primaryContainer 亮橙，否则文字对比不足）----
  AetherPalette(
    id: 'itsuka_light',
    name: 'Itsuka',
    dark: false,
    bg: _c(0xFFFFF8F5),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF974800),
    deep: _c(0xFF6B3100),
    soft: _c(0xFFF9DDCE),
    ink: _c(0xFF231A14),
    muted: _c(0xFF554338),
    outline: _c(0xFF897366),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF5D6300),
  ),
  AetherPalette(
    id: 'itsuka_dark',
    name: 'Itsuka',
    dark: true,
    bg: _c(0xFF1A110C),
    card: _c(0xFF271E18),
    primary: _c(0xFFFFBA8F),
    deep: _c(0xFFFE9245),
    soft: _c(0xFF554338),
    ink: _c(0xFFF1DFD5),
    muted: _c(0xFFDCC1B3),
    outline: _c(0xFFA48C7F),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFC8D14D),
  ),
  // ---- Kanade（亮色 onPrimaryContainer 为白色，deep 改用 primary 保证可读）----
  AetherPalette(
    id: 'kanade_light',
    name: 'Kanade',
    dark: false,
    bg: _c(0xFFFCF8F9),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF353543),
    deep: _c(0xFF353543),
    soft: _c(0xFFE4E1E8),
    ink: _c(0xFF111112),
    muted: _c(0xFF36363B),
    outline: _c(0xFF535258),
    error: _c(0xFF740006),
    tertiary: _c(0xFF333737),
  ),
  AetherPalette(
    id: 'kanade_dark',
    name: 'Kanade',
    dark: true,
    bg: _c(0xFF141314),
    card: _c(0xFF282829),
    primary: _c(0xFFFFFFFF),
    deep: _c(0xFFE3E1F3),
    soft: _c(0xFF47464C),
    ink: _c(0xFFFFFFFF),
    muted: _c(0xFFDEDBE2),
    outline: _c(0xFFB3B1B7),
    error: _c(0xFFFFD2CC),
    tertiary: _c(0xFFDADDDD),
  ),
  // ---- Mamimi ----
  AetherPalette(
    id: 'mamimi_light',
    name: 'Mamimi',
    dark: false,
    bg: _c(0xFFFAF8FF),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF465D91),
    deep: _c(0xFF2D4578),
    soft: _c(0xFFE1E2EC),
    ink: _c(0xFF1A1B20),
    muted: _c(0xFF44464F),
    outline: _c(0xFF757780),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF725572),
  ),
  AetherPalette(
    id: 'mamimi_dark',
    name: 'Mamimi',
    dark: true,
    bg: _c(0xFF121318),
    card: _c(0xFF1E1F25),
    primary: _c(0xFFAFC6FF),
    deep: _c(0xFFD9E2FF),
    soft: _c(0xFF44464F),
    ink: _c(0xFFE2E2E9),
    muted: _c(0xFFC5C6D0),
    outline: _c(0xFF8F9099),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFDFBBDE),
  ),
  // ---- Miku（暗色 deep 取 primaryContainer，否则深青文字不可读）----
  AetherPalette(
    id: 'miku_light',
    name: 'Miku',
    dark: false,
    bg: _c(0xFFF5FAFA),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF00696D),
    deep: _c(0xFF004C4F),
    soft: _c(0xFFD8E5E5),
    ink: _c(0xFF171D1D),
    muted: _c(0xFF3D4949),
    outline: _c(0xFF6D797A),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF744E92),
  ),
  AetherPalette(
    id: 'miku_dark',
    name: 'Miku',
    dark: true,
    bg: _c(0xFF0F1415),
    card: _c(0xFF1B2121),
    primary: _c(0xFF6FDDE2),
    deep: _c(0xFF50C1C6),
    soft: _c(0xFF3D4949),
    ink: _c(0xFFDEE3E3),
    muted: _c(0xFFBCC9C9),
    outline: _c(0xFF879393),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFE4BEFF),
  ),
  // ---- Mion ----
  AetherPalette(
    id: 'mion_light',
    name: 'Mion',
    dark: false,
    bg: _c(0xFFF7FBF1),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF3B693A),
    deep: _c(0xFF235024),
    soft: _c(0xFFDEE5D8),
    ink: _c(0xFF191D17),
    muted: _c(0xFF424940),
    outline: _c(0xFF72796F),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF316A42),
  ),
  AetherPalette(
    id: 'mion_dark',
    name: 'Mion',
    dark: true,
    bg: _c(0xFF10140F),
    card: _c(0xFF1D211B),
    primary: _c(0xFFA1D39A),
    deep: _c(0xFFBCF0B4),
    soft: _c(0xFF424940),
    ink: _c(0xFFE0E4DB),
    muted: _c(0xFFC2C9BD),
    outline: _c(0xFF8C9388),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFF98D4A4),
  ),
  // ---- Rikka ----
  AetherPalette(
    id: 'rikka_light',
    name: 'Rikka',
    dark: false,
    bg: _c(0xFFFEF7FF),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF68548D),
    deep: _c(0xFF503C74),
    soft: _c(0xFFE7E0EB),
    ink: _c(0xFF1D1B20),
    muted: _c(0xFF49454E),
    outline: _c(0xFF7A757F),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF755B0B),
  ),
  AetherPalette(
    id: 'rikka_dark',
    name: 'Rikka',
    dark: true,
    bg: _c(0xFF151218),
    card: _c(0xFF211F24),
    primary: _c(0xFFD3BBFD),
    deep: _c(0xFFEBDCFF),
    soft: _c(0xFF49454E),
    ink: _c(0xFFE7E0E8),
    muted: _c(0xFFCBC4CF),
    outline: _c(0xFF948F99),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFE6C36C),
  ),
  // ---- Sakura ----
  AetherPalette(
    id: 'sakura_light',
    name: 'Sakura',
    dark: false,
    bg: _c(0xFFFFF8F8),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF8C4A60),
    deep: _c(0xFF703348),
    soft: _c(0xFFF5E4E7),
    ink: _c(0xFF22191C),
    muted: _c(0xFF514347),
    outline: _c(0xFF837377),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF2C638B),
  ),
  AetherPalette(
    id: 'sakura_dark',
    name: 'Sakura',
    dark: true,
    bg: _c(0xFF191113),
    card: _c(0xFF261D20),
    primary: _c(0xFFFFB1C8),
    deep: _c(0xFFFFD9E2),
    soft: _c(0xFF514347),
    ink: _c(0xFFEFE0E1),
    muted: _c(0xFFD5C2C6),
    outline: _c(0xFF9E8C90),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFF99CCFA),
  ),
  // ---- 青纸墨绿（设计分册新增套，低饱和米白默认气质）----
  AetherPalette(
    id: 'shuyi_light',
    name: '青纸墨绿',
    dark: false,
    bg: _c(0xFFFBF9F5),
    card: _c(0xFFFFFFFF),
    primary: _c(0xFF7A9A72),
    deep: _c(0xFF5D7A68),
    soft: _c(0xFFE2E7E2),
    ink: _c(0xFF2B3A29),
    muted: _c(0xFF8A908A),
    outline: _c(0xFF9AA79B),
    error: _c(0xFFBA1A1A),
    tertiary: _c(0xFF7D6DAE),
  ),
  AetherPalette(
    id: 'shuyi_dark',
    name: '深墨夜鸮',
    dark: true,
    bg: _c(0xFF161A18),
    card: _c(0xFF202622),
    primary: _c(0xFF6E947B),
    deep: _c(0xFF9CB597),
    soft: _c(0xFF2A332D),
    ink: _c(0xFFE2E7E2),
    muted: _c(0xFF8C958E),
    outline: _c(0xFF6F7A72),
    error: _c(0xFFFFB4AB),
    tertiary: _c(0xFFC4B8E6),
  ),
];

/// 全局设置作用域：根组件持有 [ValueNotifier]，改设置即整树换肤（分册 13「颜色切换刷新」）。
class AetherScope extends InheritedNotifier<ValueNotifier<AetherSettings>> {
  const AetherScope({super.key, required super.notifier, required super.child});

  static ValueNotifier<AetherSettings> notifierOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<AetherScope>()!.notifier!;

  static AetherSettings settingsOf(BuildContext context) =>
      notifierOf(context).value;

  static AetherPalette paletteOf(BuildContext context) =>
      settingsOf(context).palette;

  static void update(
    BuildContext context,
    AetherSettings Function(AetherSettings s) fn,
  ) {
    final n = notifierOf(context);
    n.value = fn(n.value);
  }
}
