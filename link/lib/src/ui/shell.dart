import 'package:flutter/material.dart';

import '../controller.dart';
import '../model.dart';
import 'chat_page.dart';
import 'nav_bar.dart';
import 'settings_page.dart';
import 'transfer_page.dart';
import 'widgets.dart';

/// 应用外壳：三个主模块（聊天 / 传输 / 设置）+ 全局接收确认弹窗。
/// 竖屏：底部悬浮栏；横屏：贴边侧栏（可放左或右）。两种布局之间有平滑过渡。
class LinkShell extends StatefulWidget {
  const LinkShell({super.key, required this.controller});

  final LinkController controller;

  @override
  State<LinkShell> createState() => _LinkShellState();
}

const List<NavItem> _navItems = [
  NavItem(Icons.chat_bubble_outline, Icons.chat_bubble, '聊天'),
  NavItem(Icons.swap_horiz_outlined, Icons.swap_horiz_rounded, '传输'),
  NavItem(Icons.tune_outlined, Icons.tune_rounded, '设置'),
];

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
    final tab = widget.controller.takePendingTab();
    if (tab != null && mounted && tab != _index) setState(() => _index = tab);
    if (_dialogOpen || !mounted) return;
    final offer = widget.controller.currentOffer;
    if (offer == null) return;
    _dialogOpen = true;
    showAppDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => _OfferDialog(controller: widget.controller, offer: offer),
    ).then((_) {
      _dialogOpen = false;
      _maybeShowOffer();
    });
  }

  void _select(int i) => setState(() => _index = i);

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final pages = <Widget>[
      ChatPage(controller: c),
      TransferPage(controller: c),
      SettingsPage(controller: c),
    ];

    return LayoutBuilder(
      builder: (context, constraints) {
        final s = c.settings;
        final landscape =
            s.orientation == 'landscape' || (s.orientation == 'auto' && constraints.maxWidth > constraints.maxHeight);
        final right = s.sideBarOnRight;

        return TweenAnimationBuilder<double>(
          tween: Tween<double>(end: landscape ? 1.0 : 0.0),
          duration: kSlow,
          curve: Curves.easeInOutCubic,
          builder: (context, t, _) {
            // t：0 竖屏，1 横屏。侧栏宽度与底栏高度按 t 插值，切换方向时布局平滑过渡。
            final railW = AppSideBar.width * t;
            final barH = AppBottomBar.height * (1 - t);
            final mq = MediaQuery.of(context);
            return Scaffold(
              body: Stack(
                children: [
                  // 内容延伸到底栏下方；底栏高度作为底部 padding 注入，
                  // 让列表滚动到可见区域上方，输入框等固定控件不被遮挡（与 书忆 一致）。
                  Positioned(
                    top: 0,
                    bottom: 0,
                    left: right ? 0 : railW,
                    right: right ? railW : 0,
                    child: MediaQuery(
                      data: mq.copyWith(
                        padding: mq.padding.copyWith(bottom: mq.padding.bottom + barH),
                      ),
                      child: SafeArea(
                        bottom: false,
                        child: _PageStack(index: _index, pages: pages),
                      ),
                    ),
                  ),
                  Positioned(
                    top: 0,
                    bottom: 0,
                    left: right ? null : 0,
                    right: right ? 0 : null,
                    width: railW,
                    child: IgnorePointer(
                      ignoring: t < 0.5,
                      child: Opacity(
                        opacity: t,
                        child: SafeArea(
                          right: right,
                          left: !right,
                          child: AppSideBar(items: _navItems, index: _index, onChanged: _select),
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: -AppBottomBar.height * t,
                    height: AppBottomBar.height,
                    child: IgnorePointer(
                      ignoring: t > 0.5,
                      child: Opacity(
                        opacity: 1 - t,
                        child: AppBottomBar(items: _navItems, index: _index, onChanged: _select),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}

/// 三个页面同时保留在树中（状态不丢失）。
/// 手机：淡入加 0.025 位移（280 毫秒）；电脑：Offstage 即时切换，不做淡入，避免大窗口掉帧。
class _PageStack extends StatelessWidget {
  const _PageStack({required this.index, required this.pages});

  final int index;
  final List<Widget> pages;

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        for (var i = 0; i < pages.length; i++)
          Positioned.fill(
            child: kDesktopUi
                ? Offstage(
                    offstage: i != index,
                    child: TickerMode(enabled: i == index, child: RepaintBoundary(child: pages[i])),
                  )
                : IgnorePointer(
                    ignoring: i != index,
                    child: AnimatedOpacity(
                      opacity: i == index ? 1 : 0,
                      duration: kMid,
                      curve: Curves.easeOut,
                      child: AnimatedSlide(
                        // 方向性切换：目标页从右侧滑入（前进）或左侧滑入（后退），离开的页反向滑出。
                        offset: i == index
                            ? Offset.zero
                            : (i < index ? const Offset(-1, 0) : const Offset(1, 0)),
                        duration: kMid,
                        curve: Curves.easeOutCubic,
                        child: pages[i],
                      ),
                    ),
                  ),
          ),
      ],
    );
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
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        // 返回键 = 拒绝，并关闭弹窗；否则弹窗关闭后请求仍在队列中，会立即重新弹出
        controller.resolveOffer(offer, false);
        Navigator.of(context).pop();
      },
      child: AlertDialog(
      icon: const DeviceAvatar(type: 'desktop', size: 56),
      title: Text('${offer.from.alias} 想发送文件'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('共 ${offer.records.length} 个，${formatBytes(offer.totalBytes)}'),
          const SizedBox(height: 8),
          Text('$names$more', style: const TextStyle(fontSize: 14, height: 1.5)),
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
      ),
    );
  }
}
