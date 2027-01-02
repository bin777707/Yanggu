import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../app_info.dart';
import '../controller.dart';
import '../desktop_shell.dart';
import '../diagnostics.dart';
import '../model.dart';
import '../net_utils.dart';
import '../netinfo.dart';
import '../nearby.dart';
import '../theme.dart';
import '../window_keeper.dart';
import 'nearby_sheet.dart';
import 'transfer_page.dart';
import 'widgets.dart';

/// 设置：身份、保存位置、连接引擎开关、手动连接、网络诊断与连接方式说明。
class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key, required this.controller});

  final LinkController controller;

  void _snack(BuildContext context, String text) {
    showAppToast(context, text);
  }

  Future<void> _editAlias(BuildContext context) async {
    final input = TextEditingController(text: controller.settings.alias);
    final value = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('设备名称'),
        content: TextField(
          controller: input,
          autofocus: true,
          maxLength: 32,
          decoration: const InputDecoration(hintText: '其他设备上看到的名字'),
          onSubmitted: (v) => Navigator.of(ctx).pop(v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(input.text), child: const Text('保存')),
        ],
      ),
    );
    if (value == null || value.trim().isEmpty) return;
    await controller.updateSettings(alias: value);
  }

  Future<void> _pickSaveDir(BuildContext context) async {
    final dir = await FilePicker.platform.getDirectoryPath(dialogTitle: '选择接收文件的保存位置');
    if (dir == null) return;
    await controller.updateSettings(saveDir: dir);
    if (context.mounted) _snack(context, '保存位置已更改');
  }

  Future<void> _showDiagnostics(BuildContext context) {
    return showDialog<void>(
      context: context,
      builder: (ctx) => _DiagnosticsDialog(controller: controller),
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = controller.settings;
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final scheme = Theme.of(context).colorScheme;
        return ListView(
          // 底部留白读取实际底栏高度（底栏半透明浮在内容上方），确保“关于”等末尾内容能完整滑出。
          padding: EdgeInsets.fromLTRB(16, 12, 16, 32 + MediaQuery.paddingOf(context).bottom),
          children: [
            const SectionTitle('身份'),
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.badge_outlined),
                    title: const Text('设备名称'),
                    subtitle: Text(s.alias),
                    trailing: const Icon(Icons.edit_outlined),
                    onTap: () => _editAlias(context),
                  ),
                  ListTile(
                    leading: const Icon(Icons.fingerprint_rounded),
                    title: const Text('设备 ID'),
                    subtitle: Text(s.deviceId),
                  ),
                ],
              ),
            ),
            const SectionTitle('外观'),
            _AppearanceCard(controller: controller),
            const SectionTitle('接收'),
            Card(
              child: ListTile(
                leading: const Icon(Icons.folder_outlined),
                title: const Text('保存位置'),
                subtitle: Text(s.saveDir, maxLines: 2, overflow: TextOverflow.ellipsis),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _pickSaveDir(context),
              ),
            ),
            if (DesktopShell.supported) ...[
              const SectionTitle('桌面'),
              _DesktopCard(controller: controller),
            ],
            const SectionTitle('连接方式'),
            Card(
              child: Column(
                children: [
                  SwitchListTile(
                    secondary: const Icon(Icons.hub_outlined),
                    title: const Text('Link 原生连接（推荐）'),
                    subtitle: const Text('Link 之间互传文件和消息，支持多文件与取消'),
                    value: s.nativeEnabled,
                    onChanged: (v) => controller.updateSettings(nativeEnabled: v),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  SwitchListTile(
                    secondary: const Icon(Icons.send_to_mobile_outlined),
                    title: const Text('LocalSend 兼容'),
                    subtitle: const Text('与 LocalSend 设备互传文件（不支持聊天）'),
                    value: s.localSendEnabled,
                    onChanged: (v) => controller.updateSettings(localSendEnabled: v),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  SwitchListTile(
                    secondary: const Icon(Icons.travel_explore_rounded),
                    title: const Text('子网扫描（找不到设备时开启）'),
                    subtitle: const Text('逐个检查本机所在网段，耗电较多，仅在自动发现失败时使用'),
                    value: s.scanEnabled,
                    onChanged: (v) => controller.updateSettings(scanEnabled: v),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  SwitchListTile(
                    secondary: const Icon(Icons.vpn_lock_rounded),
                    title: const Text('虚拟局域网 / VPN 兼容'),
                    subtitle: const Text('在 ZeroTier、Tailscale、WireGuard 等虚拟网卡上也探测（两台设备需在同一虚拟网络）'),
                    value: s.vpnCompat,
                    onChanged: (v) => controller.updateSettings(vpnCompat: v),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  ListTile(
                    leading: const Icon(Icons.sort_rounded),
                    title: const Text('协议优先级'),
                    subtitle: Text(
                      s.protocolOrder.map(protocolBadge).join(' → '),
                    ),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => _editProtocolOrder(context, controller),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  ListTile(
                    leading: const Icon(Icons.lan_outlined),
                    title: const Text('自定义扫描网段'),
                    subtitle: Text(s.extraSubnets.isEmpty
                        ? '未设置，格式 192.168.5.0/24'
                        : s.extraSubnets.join('  ·  ')),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () async {
                      final result = await showListEditor(
                        context,
                        title: '自定义扫描网段',
                        description: '填写 a.b.c.d/nn（16 到 30 位），例如 10.147.17.0/24。',
                        hint: '10.147.17.0/24',
                        initial: s.extraSubnets,
                        validate: (v) => parseCidr(v) == null ? '格式不正确，例如 10.147.17.0/24' : null,
                      );
                      if (result != null) await controller.updateSettings(extraSubnets: result);
                    },
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  ListTile(
                    leading: const Icon(Icons.bookmark_outline_rounded),
                    title: const Text('常用地址'),
                    subtitle: Text(s.savedPeers.isEmpty
                        ? '保存对方的 IP，每次探测时直接检查'
                        : s.savedPeers.join('  ·  ')),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () async {
                      final result = await showListEditor(
                        context,
                        title: '常用地址',
                        description: '填写对方的 IP（可加 :端口）。不受“子网扫描”开关影响，每次探测都会检查。',
                        hint: '192.168.1.23',
                        initial: s.savedPeers,
                        validate: (v) => parseHostPort(v) == null ? '地址格式不正确' : null,
                      );
                      if (result != null) await controller.updateSettings(savedPeers: result);
                    },
                  ),
                ],
              ),
            ),
            const SectionTitle('聊天记录'),
            _HistoryCard(controller: controller),
            const SectionTitle('连通性'),
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.add_link_rounded),
                    title: const Text('手动连接'),
                    subtitle: const Text('输入对方 IP（可加端口），直接探测并添加'),
                    onTap: () => showManualConnectDialog(context, controller),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  ListTile(
                    leading: const Icon(Icons.health_and_safety_outlined),
                    title: const Text('网络诊断'),
                    subtitle: const Text('检查组播、广播、HTTP 自检与引擎状态'),
                    onTap: () => _showDiagnostics(context),
                  ),
                ],
              ),
            ),
            const SectionTitle('近场连接'),
            Card(
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.wifi_tethering_rounded),
                    title: const Text('热点直连与蓝牙'),
                    subtitle: const Text('Android 可开启热点，绕开 AP 隔离；蓝牙仅交换地址线索'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => showNearbySheet(context, controller),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  SwitchListTile(
                    secondary: const Icon(Icons.bluetooth_searching_rounded),
                    title: const Text('蓝牙近场发现'),
                    subtitle: const Text('仅 Android：交换地址线索，数据仍走 Wi-Fi'),
                    value: controller.bleEnabled,
                    onChanged: NearbyBridge.supported
                        ? (v) async {
                            final msg = await controller.setBluetoothDiscovery(v);
                            if (!context.mounted) return;
                            showAppToastVia(ScaffoldMessenger.maybeOf(context), msg);
                          }
                        : null,
                  ),
                ],
              ),
            ),
            const SectionTitle('关于'),
            Card(
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 20, bottom: 4),
                    child: Center(
                      child: Container(
                        width: 72,
                        height: 72,
                        clipBehavior: Clip.antiAlias,
                        decoration: BoxDecoration(
                          // 背景：深色模式黑、浅色模式白；字形跟随主题色。
                          color: Theme.of(context).brightness == Brightness.dark
                              ? Colors.black
                              : Colors.white,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Image.asset(
                            'assets/icon/app_glyph_mask.png',
                            color: scheme.primary,
                            colorBlendMode: BlendMode.srcIn,
                            fit: BoxFit.contain,
                          ),
                        ),
                      ),
                    ),
                  ),
                  ListTile(
                    leading: const Icon(Icons.info_outline_rounded),
                    title: Text('版本 $kAppVersion（$kAppBuild）'),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  const ListTile(
                    leading: Icon(Icons.person_outline_rounded),
                    title: Text('制作者'),
                    subtitle: Text('bin777707'),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  const ListTile(
                    title: Text('产品介绍'),
                    subtitle: Text(
                      '涟 Link 是一款开源的局域网点对点工具，用于在电脑与手机之间传输文件、收发消息，不经过任何服务器。'
                      '兼容 LocalSend 设备。',
                    ),
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}

class _DiagnosticsDialog extends StatelessWidget {
  const _DiagnosticsDialog({required this.controller});

  final LinkController controller;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('网络诊断'),
      content: SizedBox(
        width: 460,
        child: FutureBuilder<List<DiagItem>>(
          future: runDiagnostics(
            engines: controller.engines,
            localIps: controller.localIps,
            scanEnabled: controller.settings.scanEnabled,
          ),
          builder: (context, snap) {
            if (!snap.hasData) {
              return const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              );
            }
            final scheme = Theme.of(context).colorScheme;
            return SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final item in snap.data!)
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        item.ok == null
                            ? Icons.info_outline_rounded
                            : item.ok!
                                ? Icons.check_circle_rounded
                                : Icons.error_rounded,
                        color: item.ok == null
                            ? scheme.outline
                            : item.ok!
                                ? const Color(0xFF22C55E)
                                : scheme.error,
                      ),
                      title: Text(item.title),
                      subtitle: Text(item.detail),
                    ),
                ],
              ),
            );
          },
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('关闭')),
      ],
    );
  }
}

/// 聊天记录设置：开关、保留策略、占用与清空。
/// 电脑版：关闭到托盘与开机自启。
class _DesktopCard extends StatefulWidget {
  const _DesktopCard({required this.controller});

  final LinkController controller;

  @override
  State<_DesktopCard> createState() => _DesktopCardState();
}

class _DesktopCardState extends State<_DesktopCard> {
  bool? _autoStart;
  bool? _sendMenu;
  bool? _sendTo;

  @override
  void initState() {
    super.initState();
    _loadAutoStart();
    _loadSendItems();
  }

  Future<void> _loadAutoStart() async {
    final v = await gDesktopShell?.isAutoStartEnabled() ?? false;
    if (mounted) setState(() => _autoStart = v);
  }

  Future<void> _loadSendItems() async {
    final shell = gDesktopShell;
    final menu = await shell?.isSendMenuEnabled() ?? false;
    final sendTo = await shell?.isSendToEnabled() ?? false;
    if (!mounted) return;
    setState(() {
      _sendMenu = menu;
      _sendTo = sendTo;
    });
  }

  Future<void> _toggleSendMenu(bool v) async {
    final ok = await gDesktopShell?.setSendMenuEnabled(v) ?? false;
    if (!mounted) return;
    if (ok) {
      setState(() => _sendMenu = v);
    } else {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('设置右键菜单失败')));
    }
  }

  Future<void> _toggleSendTo(bool v) async {
    final ok = await gDesktopShell?.setSendToEnabled(v) ?? false;
    if (!mounted) return;
    if (ok) {
      setState(() => _sendTo = v);
    } else {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('创建“发送到”快捷方式失败')));
    }
  }

  Future<void> _toggleAutoStart(bool v) async {
    final ok = await gDesktopShell?.setAutoStart(v) ?? false;
    if (!mounted) return;
    if (ok) {
      setState(() => _autoStart = v);
    } else {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('设置开机自启失败')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.controller.settings;
    return Card(
      child: Column(
        children: [
          SwitchListTile(
            secondary: const Icon(Icons.minimize_rounded),
            title: const Text('关闭窗口时最小化到托盘'),
            subtitle: const Text('程序继续在后台接收连接；点击托盘图标即可打开，收到消息时会自动弹出'),
            value: s.closeToTray,
            onChanged: (v) => widget.controller.updateSettings(closeToTray: v),
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          SwitchListTile(
            secondary: const Icon(Icons.power_settings_new_rounded),
            title: const Text('开机自启'),
            subtitle: const Text('登录 Windows 后直接进入托盘，等待其他设备连接'),
            value: _autoStart ?? s.launchAtLogin,
            onChanged: _autoStart == null ? null : _toggleAutoStart,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          SwitchListTile(
            secondary: const Icon(Icons.minimize_rounded),
            title: const Text('启动时最小化到任务栏'),
            subtitle: const Text('手动打开程序时不弹出窗口，直接最小化到任务栏'),
            value: s.startMinimized,
            onChanged: (v) => widget.controller.updateSettings(startMinimized: v),
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          SwitchListTile(
            secondary: const Icon(Icons.ios_share_rounded),
            title: const Text('资源管理器右键“用涟 Link 发送”'),
            subtitle: const Text('选中文件或文件夹后右键发送；程序未运行时会自动启动，内容进入待发送列表'),
            value: _sendMenu ?? false,
            onChanged: _sendMenu == null ? null : _toggleSendMenu,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          SwitchListTile(
            secondary: const Icon(Icons.send_rounded),
            title: const Text('“发送到”菜单中添加涟 Link'),
            subtitle: const Text('在资源管理器右键 → 发送到 → 用涟 Link 发送'),
            value: _sendTo ?? false,
            onChanged: _sendTo == null ? null : _toggleSendTo,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          const ListTile(
            leading: Icon(Icons.info_outline_rounded),
            title: Text('拖入窗口发送'),
            subtitle: Text('把文件或文件夹直接拖到涟 Link 窗口，会加入“待发送”列表，再点选设备即可'),
          ),
        ],
      ),
    );
  }
}

class _HistoryCard extends StatefulWidget {
  const _HistoryCard({required this.controller});

  final LinkController controller;

  @override
  State<_HistoryCard> createState() => _HistoryCardState();
}

class _HistoryCardState extends State<_HistoryCard> {
  static const _retentionChoices = <int, String>{
    7: '最近 7 天',
    30: '最近 30 天',
    90: '最近 90 天',
    0: '永久保留',
  };
  static const _limitChoices = <int>[200, 500, 1000, 2000];

  late Future<int> _bytes = widget.controller.historyBytes();

  void _refresh() {
    setState(() => _bytes = widget.controller.historyBytes());
  }

  String _fmtBytes(int b) {
    if (b < 1024) return '$b B';
    if (b < 1024 * 1024) return '${(b / 1024).toStringAsFixed(1)} KB';
    return '${(b / 1024 / 1024).toStringAsFixed(2)} MB';
  }

  Future<void> _pickRetention() async {
    final picked = await showDialog<int>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('保留时长'),
        children: [
          for (final e in _retentionChoices.entries)
            ListTile(
              title: Text(e.value),
              trailing: widget.controller.settings.retentionDays == e.key
                  ? const Icon(Icons.check_rounded)
                  : null,
              onTap: () => Navigator.of(ctx).pop(e.key),
            ),
        ],
      ),
    );
    if (picked != null) {
      await widget.controller.updateSettings(retentionDays: picked);
      _refresh();
    }
  }

  Future<void> _pickLimit() async {
    final picked = await showDialog<int>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('每个会话保留条数'),
        children: [
          for (final n in _limitChoices)
            ListTile(
              title: Text('$n 条'),
              trailing: widget.controller.settings.maxMessagesPerConv == n
                  ? const Icon(Icons.check_rounded)
                  : null,
              onTap: () => Navigator.of(ctx).pop(n),
            ),
        ],
      ),
    );
    if (picked != null) {
      await widget.controller.updateSettings(maxMessagesPerConv: picked);
      _refresh();
    }
  }

  Future<void> _clear() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('清空聊天记录？'),
        content: const Text('只删除本机保存的聊天与传输记录，已接收的文件不会被删除。'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('清空')),
        ],
      ),
    );
    if (ok == true) {
      await widget.controller.clearHistory();
      _refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.controller.settings;
    return Card(
      child: Column(
        children: [
          SwitchListTile(
            secondary: const Icon(Icons.history_rounded),
            title: const Text('在本机保存聊天记录'),
            subtitle: const Text('关闭后不再保存新记录，已有记录可手动清空'),
            value: s.keepHistory,
            onChanged: (v) async {
              await widget.controller.updateSettings(keepHistory: v);
              _refresh();
            },
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          ListTile(
            leading: const Icon(Icons.schedule_rounded),
            title: const Text('保留时长'),
            subtitle: Text(_retentionChoices[s.retentionDays] ?? '${s.retentionDays} 天'),
            trailing: const Icon(Icons.chevron_right_rounded),
            enabled: s.keepHistory,
            onTap: _pickRetention,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          ListTile(
            leading: const Icon(Icons.format_list_numbered_rounded),
            title: const Text('每个会话保留条数'),
            subtitle: Text('${s.maxMessagesPerConv} 条，超出后删除最早的消息'),
            trailing: const Icon(Icons.chevron_right_rounded),
            enabled: s.keepHistory,
            onTap: _pickLimit,
          ),
          const Divider(height: 1, indent: 16, endIndent: 16),
          ListTile(
            leading: const Icon(Icons.storage_rounded),
            title: const Text('占用空间'),
            subtitle: FutureBuilder<int>(
              future: _bytes,
              builder: (ctx, snap) => Text(
                snap.hasData ? '${_fmtBytes(snap.data!)} · ${widget.controller.historyMessageCount} 条消息' : '计算中…',
              ),
            ),
            trailing: TextButton(onPressed: _clear, child: const Text('清空')),
          ),
        ],
      ),
    );
  }
}


/// 外观：配色、明暗模式、纯黑、屏幕方向、横屏侧栏位置、桌面图标同步。
class _AppearanceCard extends StatelessWidget {
  const _AppearanceCard({required this.controller});

  final LinkController controller;

  @override
  Widget build(BuildContext context) {
    final s = controller.settings;
    final scheme = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 只显示当前生效模式对应的一组配色，不同时列出浅色与深色。
            ...(() {
              final platformDark = MediaQuery.platformBrightnessOf(context) == Brightness.dark;
              final useDark = s.themeMode == 'dark' || (s.themeMode == 'system' && platformDark);
              return useDark
                  ? [
                      Text('深色配色', style: TextStyle(fontWeight: FontWeight.w600, color: scheme.onSurface)),
                      const SizedBox(height: 10),
                      _PaletteCollapsible(
                        selectedId: s.darkTheme,
                        palettes: [for (final p in kPalettes) if (p.dark) p],
                        onSelect: (id) => controller.updateAppearance(darkTheme: id),
                      ),
                    ]
                  : [
                      Text('浅色配色', style: TextStyle(fontWeight: FontWeight.w600, color: scheme.onSurface)),
                      const SizedBox(height: 10),
                      _PaletteCollapsible(
                        selectedId: s.theme,
                        palettes: [for (final p in kPalettes) if (!p.dark) p],
                        onSelect: (id) => controller.updateAppearance(theme: id),
                      ),
                    ];
            })(),
            const SizedBox(height: 16),
            Text('明暗', style: TextStyle(fontWeight: FontWeight.w600, color: scheme.onSurface)),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'system', label: Text('跟随系统')),
                  ButtonSegment(value: 'light', label: Text('浅色')),
                  ButtonSegment(value: 'dark', label: Text('深色')),
                ],
                selected: {s.themeMode},
                onSelectionChanged: (v) => controller.updateAppearance(themeMode: v.first),
              ),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('纯黑背景'),
              subtitle: const Text('深色模式下使用纯黑，适合 AMOLED 屏幕'),
              value: s.pureBlack,
              onChanged: (v) => controller.updateAppearance(pureBlack: v),
            ),
            const Divider(height: 24),
            Text('屏幕方向', style: TextStyle(fontWeight: FontWeight.w600, color: scheme.onSurface)),
            const SizedBox(height: 8),
            SizedBox(
              width: double.infinity,
              child: SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'auto', label: Text('自动')),
                  ButtonSegment(value: 'landscape', label: Text('横屏')),
                  ButtonSegment(value: 'portrait', label: Text('竖屏')),
                ],
                selected: {s.orientation},
                onSelectionChanged: (v) => controller.updateAppearance(orientation: v.first),
              ),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('横屏侧栏放在右侧'),
              value: s.sideBarOnRight,
              onChanged: (v) => controller.updateAppearance(sideBarOnRight: v),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('桌面图标跟随配色'),
              subtitle: const Text('仅 Android；切换后在应用退到后台时生效'),
              value: s.iconSync,
              onChanged: (v) => controller.updateAppearance(iconSync: v),
            ),
            if (kDesktopUi) ...[
              const Divider(height: 24),
              Text('窗口', style: TextStyle(fontWeight: FontWeight.w600, color: scheme.onSurface)),
              const SizedBox(height: 4),
              Text(
                '横屏与竖屏分别记住窗口大小与位置。',
                style: TextStyle(fontSize: 12.5, color: scheme.outline),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () => gWindowKeeper?.resetToDefault(),
                icon: const Icon(Icons.restart_alt_rounded),
                label: const Text('一键复原默认比例'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// 配色面板：默认折叠，只显示当前配色；展开时高度动画 460 毫秒，列出全部 19 套。
class _PaletteCollapsible extends StatefulWidget {
  const _PaletteCollapsible({required this.selectedId, required this.palettes, required this.onSelect});

  final String selectedId;
  final List<AppPalette> palettes;
  final ValueChanged<String> onSelect;

  @override
  State<_PaletteCollapsible> createState() => _PaletteCollapsibleState();
}

class _PaletteCollapsibleState extends State<_PaletteCollapsible> {
  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final current = paletteById(widget.selectedId);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(
            children: [
              Container(
                width: 22,
                height: 22,
                decoration: BoxDecoration(color: current.primary, shape: BoxShape.circle),
              ),
              const SizedBox(width: 10),
              Text(current.name, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
              const Spacer(),
              Text('${widget.palettes.length} 套', style: TextStyle(fontSize: 12.5, color: scheme.outline)),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 10,
          runSpacing: 10,
          children: [
            for (final p in widget.palettes)
              _PaletteChip(
                palette: p,
                selected: p.id == widget.selectedId,
                onTap: () => widget.onSelect(p.id),
              ),
          ],
        ),
      ],
    );
  }
}

class _PaletteChip extends StatelessWidget {
  const _PaletteChip({required this.palette, required this.selected, required this.onTap});

  final AppPalette palette;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return PressScale(
      onTap: onTap,
      child: AnimatedContainer(
        duration: kFast,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? palette.primary.withValues(alpha: 0.14) : Colors.transparent,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: selected ? palette.primary : scheme.outlineVariant,
            width: selected ? 1.6 : 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            AnimatedContainer(
              duration: kFast,
              width: 20,
              height: 20,
              decoration: BoxDecoration(
                color: palette.primary,
                shape: BoxShape.circle,
                border: Border.all(color: palette.bg, width: 2),
              ),
            ),
            const SizedBox(width: 8),
            Text(
              palette.name,
              style: TextStyle(fontSize: 14, fontWeight: selected ? FontWeight.w700 : FontWeight.w400),
            ),
          ],
        ),
      ),
    );
  }
}

/// 协议优先级：同一设备有多个连接方式时，按从上到下的顺序尝试，失败后换下一个。
Future<void> _editProtocolOrder(BuildContext context, LinkController c) async {
  // LanChat 已并入 Link，不在列表中显示（设置读取时已折叠为 Link）。
  final order = c.settings.protocolOrder.where((p) => p != kProtoLanChat).toList();
  final result = await showDialog<List<String>>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setD) => AlertDialog(
        title: const Text('协议优先级'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('同一设备有多个连接方式时，按从上到下的顺序优先尝试；失败后自动换下一个。'),
            const SizedBox(height: 8),
            for (var i = 0; i < order.length; i++)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: CircleAvatar(
                  radius: 14,
                  child: Text('${i + 1}', style: const TextStyle(fontSize: 12)),
                ),
                title: Text(protocolBadge(order[i])),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      tooltip: '上移',
                      onPressed: i == 0
                          ? null
                          : () => setD(() {
                                final t = order.removeAt(i);
                                order.insert(i - 1, t);
                              }),
                      icon: const Icon(Icons.arrow_upward_rounded),
                    ),
                    IconButton(
                      tooltip: '下移',
                      onPressed: i == order.length - 1
                          ? null
                          : () => setD(() {
                                final t = order.removeAt(i);
                                order.insert(i + 1, t);
                              }),
                      icon: const Icon(Icons.arrow_downward_rounded),
                    ),
                  ],
                ),
              ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('取消')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(order), child: const Text('保存')),
        ],
      ),
    ),
  );
  if (result != null) await c.updateSettings(protocolOrder: result);
}

/// 通用的字符串列表编辑框：添加（经过校验）、删除。点保存返回新列表，取消返回 null。
Future<List<String>?> showListEditor(
  BuildContext context, {
  required String title,
  required String description,
  required String hint,
  required List<String> initial,
  required String? Function(String value) validate,
}) {
  return showDialog<List<String>>(
    context: context,
    builder: (_) => _ListEditorDialog(
      title: title,
      description: description,
      hint: hint,
      initial: initial,
      validate: validate,
    ),
  );
}

class _ListEditorDialog extends StatefulWidget {
  const _ListEditorDialog({
    required this.title,
    required this.description,
    required this.hint,
    required this.initial,
    required this.validate,
  });

  final String title;
  final String description;
  final String hint;
  final List<String> initial;
  final String? Function(String value) validate;

  @override
  State<_ListEditorDialog> createState() => _ListEditorDialogState();
}

class _ListEditorDialogState extends State<_ListEditorDialog> {
  late final List<String> _items = List<String>.from(widget.initial);
  final TextEditingController _input = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  void _add() {
    final v = _input.text.trim();
    if (v.isEmpty) return;
    final err = widget.validate(v);
    if (err != null) {
      setState(() => _error = err);
      return;
    }
    setState(() {
      if (!_items.contains(v)) _items.add(v);
      _input.clear();
      _error = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return AlertDialog(
      title: Text(widget.title),
      content: SizedBox(
        width: 340,
        height: 360,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.description, style: TextStyle(fontSize: 12, color: scheme.outline)),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _input,
                    decoration: InputDecoration(hintText: widget.hint, errorText: _error),
                    onSubmitted: (_) => _add(),
                  ),
                ),
                IconButton(
                  tooltip: '添加',
                  onPressed: _add,
                  icon: const Icon(Icons.add_rounded),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Expanded(
              child: _items.isEmpty
                  ? Center(child: Text('还没有添加', style: TextStyle(color: scheme.outline)))
                  : ListView(
                      children: [
                        for (final item in _items)
                          ListTile(
                            dense: true,
                            contentPadding: EdgeInsets.zero,
                            title: Text(item),
                            trailing: IconButton(
                              tooltip: '删除',
                              icon: const Icon(Icons.close_rounded),
                              onPressed: () => setState(() => _items.remove(item)),
                            ),
                          ),
                      ],
                    ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('取消')),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(List<String>.from(_items)),
          child: const Text('保存'),
        ),
      ],
    );
  }
}
