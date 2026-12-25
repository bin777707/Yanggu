import 'package:flutter/material.dart';

import '../controller.dart';
import '../model.dart';
import 'chat_page.dart';
import 'settings_page.dart';
import 'transfer_page.dart';
import 'widgets.dart';

/// 应用外壳：三个主模块（聊天 / 传输 / 设置）+ 全局接收确认弹窗。
class LinkShell extends StatefulWidget {
  const LinkShell({super.key, required this.controller});

  final LinkController controller;

  @override
  State<LinkShell> createState() => _LinkShellState();
}

class _LinkShellState extends State<LinkShell> {
  int _index = 0;
  bool _dialogOpen = false;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_maybeShowOffer);
  }

  @override
  void dispose() {
    widget.controller.removeListener(_maybeShowOffer);
    super.dispose();
  }

  void _maybeShowOffer() {
    if (_dialogOpen || !mounted) return;
    final offer = widget.controller.currentOffer;
    if (offer == null) return;
    _dialogOpen = true;
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => _OfferDialog(controller: widget.controller, offer: offer),
    ).then((_) {
      _dialogOpen = false;
      _maybeShowOffer();
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final pages = <Widget>[
      ChatPage(controller: c),
      TransferPage(controller: c),
      SettingsPage(controller: c),
    ];
    final destinations = const [
      (Icons.chat_bubble_outline, Icons.chat_bubble, '聊天'),
      (Icons.swap_horiz_outlined, Icons.swap_horiz_rounded, '传输'),
      (Icons.tune_outlined, Icons.tune_rounded, '设置'),
    ];

    return LayoutBuilder(builder: (context, constraints) {
      final wide = constraints.maxWidth >= 760;
      final body = IndexedStack(index: _index, children: pages);
      if (wide) {
        return Scaffold(
          body: Row(
            children: [
              NavigationRail(
                selectedIndex: _index,
                labelType: NavigationRailLabelType.all,
                leading: const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text('涟', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: kBrand)),
                ),
                onDestinationSelected: (i) => setState(() => _index = i),
                destinations: [
                  for (final d in destinations)
                    NavigationRailDestination(
                      icon: Icon(d.$1),
                      selectedIcon: Icon(d.$2),
                      label: Text(d.$3),
                    ),
                ],
              ),
              const VerticalDivider(width: 1),
              Expanded(child: body),
            ],
          ),
        );
      }
      return Scaffold(
        body: SafeArea(bottom: false, child: body),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _index,
          onDestinationSelected: (i) => setState(() => _index = i),
          destinations: [
            for (final d in destinations)
              NavigationDestination(icon: Icon(d.$1), selectedIcon: Icon(d.$2), label: d.$3),
          ],
        ),
      );
    });
  }
}

class _OfferDialog extends StatelessWidget {
  const _OfferDialog({required this.controller, required this.offer});

  final LinkController controller;
  final IncomingOffer offer;

  @override
  Widget build(BuildContext context) {
    final names = offer.records.take(5).map((r) => '· ${r.fileName}（${formatBytes(r.totalBytes)}）').join('\n');
    final more = offer.records.length > 5 ? '\n…共 ${offer.records.length} 个文件' : '';
    return AlertDialog(
      icon: const DeviceAvatar(type: 'desktop', size: 56),
      title: Text('${offer.from.alias} 想发送文件'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('共 ${offer.records.length} 个，${formatBytes(offer.totalBytes)}'),
          const SizedBox(height: 8),
          Text('$names$more', style: const TextStyle(fontSize: 13)),
          const SizedBox(height: 8),
          Text(
            '保存到：${controller.saveDir}',
            style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.outline),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () {
            controller.resolveOffer(offer, false);
            Navigator.of(context).pop();
          },
          child: const Text('拒绝'),
        ),
        FilledButton(
          onPressed: () {
            controller.resolveOffer(offer, true);
            Navigator.of(context).pop();
          },
          child: const Text('接收'),
        ),
      ],
    );
  }
}
