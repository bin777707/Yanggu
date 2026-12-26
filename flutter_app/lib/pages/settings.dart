import 'package:flutter/material.dart';

import '../theme.dart';
import '../widgets.dart';
import '../window_service.dart';

/// 设定页：外观（配色/纯黑/方向/侧栏）、阅读默认、窗口与键盘（仅桌面）、关于。
/// 配色与纯黑切换即时生效（全局换肤），不跟随系统亮暗（分册 04 §4.4）。
class SettingsPage extends StatelessWidget {
  final bool railVisible;

  const SettingsPage({super.key, required this.railVisible});

  @override
  Widget build(BuildContext context) {
    final settings = AetherScope.settingsOf(context);
    final p = pal(context);
    final light = aetherPalettes.where((x) => !x.dark).toList();
    final dark = aetherPalettes.where((x) => x.dark).toList();
    return Column(
      children: [
        const AetherTopBar(title: '设定'),
        Expanded(
          child: ListView(
            padding: EdgeInsets.fromLTRB(
              16,
              4,
              16,
              bottomBarSpace(context, railVisible: railVisible),
            ),
            children: [
              _section(context, '外观', Icons.palette_outlined, [
                Text('亮色配色', style: Theme.of(context).textTheme.labelMedium),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final palette in light)
                      AetherChoiceChip(
                        label: palette.name,
                        icon: Icons.circle,
                        active: settings.paletteId == palette.id,
                        onTap: () => AetherScope.update(
                          context,
                          (s) => s.copyWith(paletteId: palette.id),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 14),
                Text('暗色配色', style: Theme.of(context).textTheme.labelMedium),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final palette in dark)
                      AetherChoiceChip(
                        label: palette.name,
                        icon: Icons.circle,
                        active: settings.paletteId == palette.id,
                        onTap: () => AetherScope.update(
                          context,
                          (s) => s.copyWith(paletteId: palette.id),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 6),
                _switchRow(
                  context,
                  icon: Icons.contrast_rounded,
                  title: '纯黑模式（AMOLED）',
                  subtitle: '深色配色背景改为纯黑，仅作用于暗色配色',
                  value: settings.pureBlack,
                  onChanged: (v) => AetherScope.update(
                    context,
                    (s) => s.copyWith(pureBlack: v),
                  ),
                ),
              ]),
              const SizedBox(height: 18),
              _section(context, '导航与布局', Icons.dashboard_outlined, [
                Text('屏幕方向', style: Theme.of(context).textTheme.labelMedium),
                const SizedBox(height: 8),
                AetherSegmented(
                  labels: const ['跟随', '竖屏', '横屏'],
                  index: settings.orientationMode.index,
                  onChanged: (i) => AetherScope.update(
                    context,
                    (s) =>
                        s.copyWith(orientationMode: OrientationMode.values[i]),
                  ),
                ),
                const SizedBox(height: 6),
                _switchRow(
                  context,
                  icon: Icons.view_sidebar_rounded,
                  title: '横屏侧栏在右',
                  subtitle: '横屏/桌面窄窗口外的宽窗口使用侧栏导航',
                  value: settings.sideBarOnRight,
                  onChanged: (v) => AetherScope.update(
                    context,
                    (s) => s.copyWith(sideBarOnRight: v),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '窄窗贴左边栏、宽窗换底栏；窗口宽度跨过阈值时自动切换（420ms 插值过渡）。',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ]),
              const SizedBox(height: 18),
              _section(context, '阅读', Icons.auto_stories_rounded, [
                Text('默认阅读模式', style: Theme.of(context).textTheme.labelMedium),
                const SizedBox(height: 8),
                AetherSegmented(
                  labels: const ['条漫', '分页'],
                  index: settings.readerMode == ReaderDefaultMode.webtoon
                      ? 0
                      : 1,
                  onChanged: (i) => AetherScope.update(
                    context,
                    (s) => s.copyWith(
                      readerMode: i == 0
                          ? ReaderDefaultMode.webtoon
                          : ReaderDefaultMode.paged,
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  '分页：左右点按/翻页；条漫：竖向滚动。阅读器内可随时切换。',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ]),
              const SizedBox(height: 18),
              _section(context, '数据桥接', Icons.cable_rounded, [
                _infoRow(context, '界面数据源', '演示数据（Mock）'),
                _infoRow(
                  context,
                  '正式接入',
                  'Android 走 MethodChannel 调 Kotlin 解析层；Windows 走本地桥接，UI 不分叉',
                ),
                _infoRow(context, '离线能力', '本地书库为默认；联网更新/同步为可选功能'),
              ]),
              if (kDesktopUi) ...[
                const SizedBox(height: 18),
                _section(context, '窗口', Icons.web_asset_outlined, [
                  _infoRow(
                    context,
                    '默认窗口',
                    '竖屏 432×768 / 横屏 1024×576，最小 360×540',
                  ),
                  const SizedBox(height: 10),
                  AetherButton(
                    label: '一键复原默认比例',
                    icon: Icons.restart_alt_rounded,
                    ghost: true,
                    onTap: () async {
                      final size = MediaQuery.sizeOf(context);
                      await WindowService.resetToDefault(
                        landscape: size.width > size.height,
                      );
                      if (context.mounted) toast(context, '窗口已复原并居中');
                    },
                  ),
                ]),
                const SizedBox(height: 18),
                _section(context, '键盘与鼠标', Icons.keyboard_rounded, [
                  _shortcutRow(
                    context,
                    'Ctrl + 1 … 5',
                    '切换书库 / 更新 / 历史 / 探索 / 设定',
                  ),
                  _shortcutRow(context, 'Ctrl + ,', '设定页'),
                  _shortcutRow(
                    context,
                    'Ctrl + Tab / Shift + Tab',
                    '下一个 / 上一个标签',
                  ),
                  _shortcutRow(context, 'Ctrl + F', '打开搜索'),
                  _shortcutRow(context, '← / →', '书库切换视图；阅读器翻页'),
                  _shortcutRow(context, 'Esc', '返回上一页（已在顶层时回到书库）'),
                  _shortcutRow(context, '鼠标侧键', '后退 / 前进，与 ← / → 等价'),
                ]),
              ],
              const SizedBox(height: 18),
              _section(context, '关于', Icons.info_outline_rounded, [
                _infoRow(context, '应用', 'Aether · 全局 Flutter UI（双平台原型）'),
                _infoRow(context, '版本', '0.1.0（UI 层）'),
                _infoRow(
                  context,
                  '设计基线',
                  '现 Android Material 配色 + 《工具类软件-设计总结分册》动效/尺寸令牌',
                ),
              ]),
              const SizedBox(height: 18),
              Text(
                '配色不跟随系统亮暗；选中配色的亮暗即为应用亮暗。',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 6),
              Text(
                '长按无操作：正式版系统栏图标明暗由配色的 dark 标记决定（Android）。',
                style: Theme.of(context).textTheme.bodySmall,
              ),
              const SizedBox(height: 4),
              Builder(
                builder: (context) {
                  final bright = p.dark ? Brightness.light : Brightness.dark;
                  return TextButton.icon(
                    icon: const Icon(Icons.brightness_6_outlined, size: 16),
                    label: Text(
                      '状态栏图标将为${bright == Brightness.light ? '浅' : '深'}色（${p.name}）',
                    ),
                    onPressed: null,
                  );
                },
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _section(
    BuildContext context,
    String title,
    IconData icon,
    List<Widget> children,
  ) {
    final p = pal(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, size: 20, color: p.deep),
            const SizedBox(width: 8),
            Text(title, style: Theme.of(context).textTheme.titleMedium),
          ],
        ),
        const SizedBox(height: 10),
        CardBox(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: children,
          ),
        ),
      ],
    );
  }

  Widget _switchRow(
    BuildContext context, {
    required IconData icon,
    required String title,
    required String subtitle,
    required bool value,
    required ValueChanged<bool> onChanged,
  }) {
    final p = pal(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: p.soft,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, size: 19, color: p.deep),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: p.ink,
                  ),
                ),
                const SizedBox(height: 2),
                Text(subtitle, style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
          ),
          AetherSwitch(value: value, onChanged: onChanged),
        ],
      ),
    );
  }

  Widget _infoRow(BuildContext context, String label, String value) {
    final p = pal(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 84,
            child: Text(
              label,
              style: TextStyle(
                fontSize: 13,
                color: p.muted,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(fontSize: 14, color: p.ink, height: 1.45),
            ),
          ),
        ],
      ),
    );
  }

  Widget _shortcutRow(BuildContext context, String keys, String desc) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        children: [
          SoftPill(keys, fg: pal(context).deep),
          const SizedBox(width: 10),
          Expanded(
            child: Text(desc, style: Theme.of(context).textTheme.bodyMedium),
          ),
        ],
      ),
    );
  }
}
