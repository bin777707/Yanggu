import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../controller.dart';
import '../diagnostics.dart';
import 'transfer_page.dart';
import 'widgets.dart';

/// 设置：身份、保存位置、连接引擎开关、手动连接、网络诊断与连接方式说明。
class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key, required this.controller});

  final LinkController controller;

  void _snack(BuildContext context, String text) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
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
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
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
            const SectionTitle('连接引擎'),
            Card(
              child: Column(
                children: [
                  SwitchListTile(
                    secondary: const Icon(Icons.hub_outlined),
                    title: const Text('引擎 A · Link 原生'),
                    subtitle: const Text('组播发现 + HTTP 接口，文件先确认后传输，支持多文件'),
                    value: s.nativeEnabled,
                    onChanged: (v) => controller.updateSettings(nativeEnabled: v),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  SwitchListTile(
                    secondary: const Icon(Icons.forum_outlined),
                    title: const Text('引擎 B · LanChat 兼容'),
                    subtitle: const Text('UDP 广播 + TCP 45678/45679/45681，与 LanChat 设备互通'),
                    value: s.lanchatEnabled,
                    onChanged: (v) => controller.updateSettings(lanchatEnabled: v),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  SwitchListTile(
                    secondary: const Icon(Icons.send_to_mobile_outlined),
                    title: const Text('引擎 D · LocalSend 兼容'),
                    subtitle: const Text('与 LocalSend 设备互传文件（不支持文字聊天）'),
                    value: s.localSendEnabled,
                    onChanged: (v) => controller.updateSettings(localSendEnabled: v),
                  ),
                  const Divider(height: 1, indent: 16, endIndent: 16),
                  SwitchListTile(
                    secondary: const Icon(Icons.travel_explore_rounded),
                    title: const Text('引擎 C · 子网探测兜底'),
                    subtitle: const Text('组播与广播都被拦截时，逐个探测本机 /24 网段'),
                    value: s.scanEnabled,
                    onChanged: (v) => controller.updateSettings(scanEnabled: v),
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
            const SectionTitle('连接方式'),
            const Card(
              child: Column(
                children: [
                  _MethodTile(
                    icon: Icons.wifi_rounded,
                    title: '同一 Wi-Fi / 有线局域网',
                    desc: '默认方式，自动发现（组播 + 广播）',
                    status: '已实现',
                  ),
                  Divider(height: 1, indent: 16, endIndent: 16),
                  _MethodTile(
                    icon: Icons.travel_explore_rounded,
                    title: '子网探测 / 手动 IP',
                    desc: '适用于路由器过滤组播和广播的网络',
                    status: '已实现',
                  ),
                  Divider(height: 1, indent: 16, endIndent: 16),
                  _MethodTile(
                    icon: Icons.settings_input_antenna_rounded,
                    title: 'Wi-Fi 热点直连',
                    desc: '一台设备开热点，另一台连入；可绕开 AP 隔离',
                    status: '规划中',
                  ),
                  Divider(height: 1, indent: 16, endIndent: 16),
                  _MethodTile(
                    icon: Icons.qr_code_2_rounded,
                    title: '二维码配对',
                    desc: '扫码获取对方地址，适合公共网络',
                    status: '规划中',
                  ),
                  Divider(height: 1, indent: 16, endIndent: 16),
                  _MethodTile(
                    icon: Icons.bluetooth_searching_rounded,
                    title: '蓝牙 BLE 近场发现',
                    desc: '用于交换地址信息，实际数据仍走 Wi-Fi',
                    status: '规划中',
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            Center(
              child: Text(
                '涟 Link · 点对点局域网传输，不经过任何服务器',
                style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.outline),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _MethodTile extends StatelessWidget {
  const _MethodTile({required this.icon, required this.title, required this.desc, required this.status});

  final IconData icon;
  final String title;
  final String desc;
  final String status;

  @override
  Widget build(BuildContext context) {
    final done = status == '已实现';
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      leading: Icon(icon),
      title: Text(title),
      subtitle: Text(desc),
      trailing: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: (done ? kBrand : scheme.outline).withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(status, style: TextStyle(fontSize: 11, color: done ? kBrand : scheme.outline)),
      ),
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

