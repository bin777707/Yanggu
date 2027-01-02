import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:flutter_markdown_plus_latex/flutter_markdown_plus_latex.dart';
import 'package:markdown/markdown.dart' as md;

import '../controller.dart';
import '../model.dart';
import '../theme.dart';
import 'widgets.dart';

/// 聊天模式（主模式）：左侧会话列表，右侧聊天区。窄屏时点击进入独立页面。
class ChatPage extends StatelessWidget {
  const ChatPage({super.key, required this.controller});

  final LinkController controller;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final wide = MediaQuery.sizeOf(context).width >= 760;
        void open(String conv) {
          controller.selectConversation(conv);
          if (wide) return;
          Navigator.of(context).push(LinkRoute<void>(
            builder: (_) => Scaffold(
              body: SafeArea(
                child: ChatRoomView(controller: controller, conv: conv, showBack: true),
              ),
            ),
          ));
        }

        final list = _ConversationList(controller: controller, onOpen: open);
        if (!wide) {
          return Scaffold(
            appBar: AppBar(title: const Text('聊天'), actions: [_clearAllAction(context, controller)]),
            body: list,
          );
        }
        return Row(
          children: [
            SizedBox(
              width: 300,
              child: Scaffold(
                appBar: AppBar(title: const Text('聊天'), actions: [_clearAllAction(context, controller)]),
                body: list,
              ),
            ),
            const VerticalDivider(width: 1),
            Expanded(
              child: ChatRoomView(
                key: ValueKey(controller.selectedConversation),
                controller: controller,
                conv: controller.selectedConversation,
              ),
            ),
          ],
        );
      },
    );
  }
}

class _ConversationList extends StatelessWidget {
  const _ConversationList({required this.controller, required this.onOpen});

  final LinkController controller;
  final void Function(String conv) onOpen;

  @override
  Widget build(BuildContext context) {
    final c = controller;
    final devices = c.devices;
    final now = DateTime.now();
    final onlineCount = devices.where((d) => d.isOnline(now)).length;
    final scheme = Theme.of(context).colorScheme;

    return ListView(
      padding: const EdgeInsets.symmetric(vertical: 8),
      children: [
        _tile(
          context,
          conv: kGroupId,
          leading: CircleAvatar(
            backgroundColor: context.brand.withValues(alpha: 0.14),
            child: Icon(Icons.groups_rounded, color: context.brand),
          ),
          title: '群聊',
          subtitle: _preview(kGroupId, '$onlineCount 台在线设备'),
        ),
        if (devices.isNotEmpty) const Divider(indent: 16, endIndent: 16),
        for (final d in devices)
          _tile(
            context,
            conv: c.peerKeyOf(d),
            leading: DeviceAvatar(type: d.deviceType, online: d.isOnline(now), size: 40),
            title: d.alias,
            subtitle: _preview(c.peerKeyOf(d), d.ip),
            trailing: ProtocolChip(protocol: d.protocol),
          ),
        if (devices.isEmpty)
          Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              '还没有发现设备。\n请确认与对方在同一 Wi-Fi，或到“传输”页使用手动连接。',
              textAlign: TextAlign.center,
              style: TextStyle(color: scheme.outline),
            ),
          ),
      ],
    );
  }

  String _preview(String conv, String fallback) {
    final last = controller.lastMessageFor(conv);
    if (last == null) return fallback;
    if (last.type == 'file') return '${last.outgoing ? '你' : last.senderName} 发送了文件 ${last.fileName ?? ''}';
    final who = last.outgoing ? '我: ' : (conv == kGroupId ? '${last.senderName}: ' : '');
    return '$who${last.text ?? ''}';
  }

  Widget _tile(
    BuildContext context, {
    required String conv,
    required Widget leading,
    required String title,
    required String subtitle,
    Widget? trailing,
  }) {
    final c = controller;
    final last = c.lastMessageFor(conv);
    final unread = c.unreadFor(conv);
    final selected = c.selectedConversation == conv;
    final scheme = Theme.of(context).colorScheme;
    return PressScale(
      onTap: () => onOpen(conv),
      child: ListTile(
      selected: selected,
      selectedTileColor: context.brand.withValues(alpha: 0.08),
      leading: leading,
      title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: TextStyle(fontWeight: unread > 0 ? FontWeight.w700 : FontWeight.w600)),
      subtitle: Text(subtitle, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: TextStyle(color: scheme.outline)),
      trailing: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.end,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (last != null) Text(formatTime(last.createdAt), style: TextStyle(fontSize: 11, color: scheme.outline)),
          const SizedBox(height: 4),
          if (unread > 0)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
              decoration: BoxDecoration(color: scheme.error, borderRadius: BorderRadius.circular(kRadiusPill)),
              child: Text('$unread', style: TextStyle(color: scheme.onError, fontSize: 11)),
            )
          else if (trailing != null)
            trailing,
        ],
      ),
      ),
    );
  }
}

/// 单个会话的聊天界面。
class ChatRoomView extends StatefulWidget {
  const ChatRoomView({
    super.key,
    required this.controller,
    required this.conv,
    this.showBack = false,
  });

  final LinkController controller;
  final String conv;
  final bool showBack;

  @override
  State<ChatRoomView> createState() => _ChatRoomViewState();
}

class _ChatRoomViewState extends State<ChatRoomView> {
  final TextEditingController _input = TextEditingController();
  final FocusNode _inputFocus = FocusNode();
  bool _sending = false;
  bool _selecting = false;
  final Set<String> _selected = {};

  LinkController get _c => widget.controller;

  bool get _isGroup => widget.conv == kGroupId;

  @override
  void dispose() {
    _input.dispose();
    _inputFocus.dispose();
    super.dispose();
  }

  void _snack(String text) {
    if (!mounted) return;
    showAppToast(context, text);
  }

  Future<void> _send() async {
    final text = _input.text;
    if (text.trim().isEmpty) return;
    _input.clear();
    // 发送后保持焦点，方便连续输入；发送不阻塞输入，消息会先以“发送中”状态出现在列表里。
    _inputFocus.requestFocus();
    setState(() => _sending = true);
    try {
      await _c.sendText(widget.conv, text);
    } catch (e) {
      _snack('发送失败：$e');
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  /// 手动重发失败的消息；找不到可用连接时提示。
  Future<void> _retry(ChatMessage m) async {
    final ok = await _c.retryMessage(m);
    if (!ok) _snack('对方仍不可用，稍后再试');
  }

  Future<void> _attach(Device d) async {
    final result = await FilePicker.platform.pickFiles(allowMultiple: true);
    if (result == null) return;
    final files = [
      for (final f in result.files)
        if (f.path != null) OutgoingFile(path: f.path!, name: f.name, size: f.size),
    ];
    if (files.isEmpty) return;
    try {
      await _c.sendFiles(d, files);
    } catch (e) {
      _snack('$e');
    }
  }

  void _enterSelect(String? firstId) {
    setState(() {
      _selecting = true;
      _selected.clear();
      if (firstId != null) _selected.add(firstId);
    });
  }

  void _exitSelect() {
    setState(() {
      _selecting = false;
      _selected.clear();
    });
  }

  void _toggleSelect(String id) {
    setState(() {
      if (!_selected.remove(id)) _selected.add(id);
    });
  }

  Future<void> _deleteSelected() async {
    final ok = await _confirmChat(
      context,
      title: '删除聊天记录',
      body: '确定删除选中的 ${_selected.length} 条消息吗？文件传输记录会保留。',
    );
    if (!ok) return;
    await _c.deleteMessages(Set<String>.of(_selected));
    _exitSelect();
  }

  Future<void> _clearConversation() async {
    final ok = await _confirmChat(
      context,
      title: '清空聊天记录',
      body: '确定清空此会话的所有消息吗？文件传输记录会保留。',
    );
    if (!ok) return;
    await _c.clearConversation(widget.conv);
    _exitSelect();
  }

  /// 选择模式下替换顶部栏：取消、计数、全选、删除。
  Widget _selectionBar(List<ChatMessage> messages) {
    final scheme = Theme.of(context).colorScheme;
    final allSelected = messages.isNotEmpty && _selected.length == messages.length;
    return Row(
      children: [
        IconButton(
          tooltip: '取消',
          icon: const Icon(Icons.close_rounded),
          onPressed: _exitSelect,
        ),
        Expanded(
          child: Text(
            '已选择 ${_selected.length} 条',
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
          ),
        ),
        TextButton(
          onPressed: () => setState(() {
            _selected
              ..clear()
              ..addAll(allSelected ? const <String>[] : messages.map((m) => m.id));
          }),
          child: Text(allSelected ? '取消全选' : '全选'),
        ),
        IconButton(
          tooltip: '删除',
          icon: Icon(Icons.delete_outline_rounded, color: scheme.error),
          onPressed: _selected.isEmpty ? null : _deleteSelected,
        ),
      ],
    );
  }

  Widget _moreMenu(List<ChatMessage> messages) {
    return PopupMenuButton<String>(
      tooltip: '更多',
      icon: const Icon(Icons.more_vert_rounded),
      enabled: messages.isNotEmpty,
      onSelected: (v) {
        if (v == 'sync') _syncNow();
        if (v == 'select') _enterSelect(null);
        if (v == 'clear') _clearConversation();
      },
      itemBuilder: (_) => const [
        PopupMenuItem(value: 'sync', child: Text('同步消息')),
        PopupMenuItem(value: 'select', child: Text('多选删除')),
        PopupMenuItem(value: 'clear', child: Text('清空此会话记录')),
      ],
    );
  }

  /// 手工同步：私聊同步该设备；群聊同步所有在线 Link 设备。双向核对，包括历史消息。
  Future<void> _syncNow() async {
    final now = DateTime.now();
    final targets = _isGroup
        ? _c.devices.where((d) => d.protocol == kProtoLink && d.isOnline(now)).toList()
        : [if (_c.deviceByKey(widget.conv) case final d?) d];
    if (targets.isEmpty) {
      _snack('没有可同步的在线 Link 设备');
      return;
    }
    final progress = ValueNotifier<String>('准备中…');
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        content: Row(
          children: [
            const SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(strokeWidth: 2.5),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: ValueListenableBuilder<String>(
                valueListenable: progress,
                builder: (_, text, _) => Text(text),
              ),
            ),
          ],
        ),
      ),
    );
    final results = <String>[];
    for (var i = 0; i < targets.length; i++) {
      progress.value = '正在同步 ${i + 1}/${targets.length}：${targets[i].alias}';
      results.add(await _c.syncChatWith(targets[i]));
    }
    if (!mounted) return;
    Navigator.of(context, rootNavigator: true).pop();
    _snack(results.join('\n'));
  }

  /// 单条消息：长按进入多选并选中；选择模式下点击切换选中。
  /// 选择模式下每条消息前显示勾选圈，选中的消息加主色底与边框，未选中的略微淡化。
  Widget _selectableRow(ChatMessage m) {
    final selected = _selected.contains(m.id);
    final brand = context.brand;
    final scheme = Theme.of(context).colorScheme;
    final radius = BorderRadius.circular(14);
    // 新消息按发送方向进场：自己发的从右滑入，对方发的从左滑入；历史消息直接显示。
    final recent = DateTime.now().difference(m.createdAt) < const Duration(seconds: 4);
    return KeyedSubtree(
      key: ValueKey(m.id),
      child: AnimatedOpacity(
      duration: const Duration(milliseconds: 180),
      opacity: _selecting && !selected ? 0.72 : 1,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        margin: const EdgeInsets.symmetric(vertical: 2),
        decoration: BoxDecoration(
          color: selected ? brand.withValues(alpha: 0.14) : Colors.transparent,
          borderRadius: radius,
          border: Border.all(color: selected ? brand : Colors.transparent, width: 2),
        ),
        child: Material(
          color: Colors.transparent,
          borderRadius: radius,
          child: InkWell(
            borderRadius: radius,
            onTap: _selecting ? () => _toggleSelect(m.id) : null,
            onLongPress: _selecting ? null : () => _enterSelect(m.id),
            child: Row(
              children: [
                if (_selecting)
                  Padding(
                    padding: const EdgeInsets.only(left: 8),
                    child: Icon(
                      selected ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded,
                      size: 22,
                      color: selected ? brand : scheme.outline,
                    ),
                  ),
                Expanded(
                  child: IgnorePointer(
                    ignoring: _selecting,
                    child: DirectionalIn(
                      animate: recent,
                      from: Offset(m.outgoing ? 0.12 : -0.12, 0),
                      child: _Bubble(
                        controller: _c,
                        message: m,
                        showSender: _isGroup,
                        selecting: _selecting,
                        onRetry: () => _retry(m),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _c,
      builder: (context, _) {
        final device = _isGroup ? null : _c.deviceByKey(widget.conv);
        final now = DateTime.now();
        final online = _isGroup ? _c.devices.any((d) => d.isOnline(now)) : (device?.isOnline(now) ?? false);
        final messages = _c.messagesFor(widget.conv);
        final scheme = Theme.of(context).colorScheme;

        if (widget.conv != kGroupId && device == null) {
          return const Center(child: Text('该设备已不可用'));
        }

        return Column(
          children: [
            Container(
              padding: const EdgeInsets.fromLTRB(8, 10, 8, 10),
              decoration: BoxDecoration(
                color: scheme.surface,
                border: Border(bottom: BorderSide(color: scheme.outlineVariant)),
              ),
              child: _selecting
                  ? _selectionBar(messages)
                  : Row(
                children: [
                  if (widget.showBack)
                    IconButton(
                      icon: const Icon(Icons.arrow_back_rounded),
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                  if (_isGroup)
                    CircleAvatar(
                      backgroundColor: context.brand.withValues(alpha: 0.12),
                      child: Icon(Icons.groups_rounded, color: context.brand),
                    )
                  else
                    DeviceAvatar(type: device!.deviceType, online: online, size: 40),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(_isGroup ? '群聊' : device!.alias,
                            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                        Text(
                          _isGroup
                              ? '消息会发送给所有在线设备'
                              : '${device!.ip} · ${online ? '在线' : '离线'}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12, color: scheme.outline),
                        ),
                      ],
                    ),
                  ),
                  if (device != null) ProtocolChip(protocol: device.protocol),
                  _moreMenu(messages),
                ],
              ),
            ),
            Expanded(
              child: messages.isEmpty
                  ? Center(
                      child: RiseIn(child: Text('还没有消息，打个招呼吧 👋', style: TextStyle(color: scheme.outline))),
                    )
                  : ListView.builder(
                      reverse: true,
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
                      itemCount: messages.length,
                      itemBuilder: (context, i) {
                        final m = messages[messages.length - 1 - i];
                        return _selectableRow(m);
                      },
                    ),
            ),
            SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
                decoration: BoxDecoration(
                  color: scheme.surface,
                  border: Border(top: BorderSide(color: scheme.outlineVariant)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    if (!_isGroup)
                      IconButton(
                        tooltip: '发送文件',
                        icon: const Icon(Icons.attach_file_rounded),
                        onPressed: online ? () => _attach(device!) : null,
                      ),
                    Expanded(
                      child: CallbackShortcuts(
                        bindings: {
                          const SingleActivator(LogicalKeyboardKey.enter, control: true): _send,
                        },
                        child: TextField(
                        focusNode: _inputFocus,
                        controller: _input,
                        keyboardType: TextInputType.multiline,
                        minLines: 1,
                        maxLines: 4,
                        textInputAction: TextInputAction.send,
                        onSubmitted: (_) => _send(),
                        decoration: InputDecoration(
                          hintText: _isGroup ? '发送到群聊…' : '发送给 ${device!.alias}…',
                          filled: true,
                          isDense: true,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(kRadiusPill),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    IconButton.filled(
                      tooltip: '发送',
                      onPressed: _send,
                      icon: AnimatedSwitcher(
                        duration: kFast,
                        switchInCurve: Curves.easeOutBack,
                        switchOutCurve: Curves.easeIn,
                        transitionBuilder: (child, anim) => ScaleTransition(
                          scale: anim,
                          child: FadeTransition(opacity: anim, child: child),
                        ),
                        child: _sending
                            ? const SizedBox(
                                key: ValueKey('sending'),
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              )
                            : const Icon(Icons.send_rounded, key: ValueKey('send')),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({
    required this.controller,
    required this.message,
    required this.showSender,
    this.selecting = false,
    this.onRetry,
  });

  final LinkController controller;
  final ChatMessage message;
  final bool showSender;
  final bool selecting;

  /// 发送失败时点击红点触发的手动重发。
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final m = message;
    final scheme = Theme.of(context).colorScheme;
    final maxWidth = (MediaQuery.sizeOf(context).width * 0.72).clamp(200.0, 520.0).toDouble();
    final mine = m.outgoing;

    final content = m.type == 'file' ? _fileCard(context) : _textBubble(context);

    final column = Column(
      crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
      children: [
        if (showSender && !mine)
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 2),
            child: Text(m.senderName, style: TextStyle(fontSize: 12, color: scheme.outline)),
          ),
        content,
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 2, 4, 8),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(formatTime(m.createdAt), style: TextStyle(fontSize: 11, color: scheme.outline)),
              if (mine && m.delivery == 'failed')
                Tooltip(
                  message: '发送失败，点击重发',
                  child: _BreathingDot(color: scheme.error, onTap: onRetry),
                ),
            ],
          ),
        ),
      ],
    );

    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: column,
      ),
    );
  }

  Widget _textBubble(BuildContext context) {
    final mine = message.outgoing;
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: mine ? context.brand : scheme.surfaceContainerHigh,
        borderRadius: BorderRadius.only(
          topLeft: const Radius.circular(kRadiusControl),
          topRight: const Radius.circular(kRadiusControl),
          bottomLeft: Radius.circular(mine ? 16 : 4),
          bottomRight: Radius.circular(mine ? 4 : 16),
        ),
      ),
      child: _markdownBody(context, mine),
    );
  }

  /// 文字消息按 Markdown 渲染，$...$ / $$...$$ 与 \(...\) / \[...\] 渲染为 LaTeX 公式。
  /// 聊天里的单个换行保留为换行，而不是被 Markdown 合并成空格。
  Widget _markdownBody(BuildContext context, bool mine) {
    final fg = mine ? Colors.white : Theme.of(context).colorScheme.onSurface;
    final base = MarkdownStyleSheet.fromTheme(Theme.of(context));
    final text = (message.text ?? '').replaceAll('\n', '  \n');
    return MarkdownBody(
      data: text,
      selectable: true,
      shrinkWrap: true,
      builders: {
        'latex': LatexElementBuilder(textStyle: TextStyle(color: fg, fontSize: 15)),
      },
      extensionSet: md.ExtensionSet(
        [...md.ExtensionSet.gitHubFlavored.blockSyntaxes, LatexBlockSyntax()],
        [...md.ExtensionSet.gitHubFlavored.inlineSyntaxes, LatexInlineSyntax()],
      ),
      styleSheet: base.copyWith(
        p: TextStyle(color: fg, fontSize: 15, height: 1.5),
        strong: TextStyle(color: fg, fontWeight: FontWeight.w700),
        em: TextStyle(color: fg, fontStyle: FontStyle.italic),
        a: TextStyle(color: fg, decoration: TextDecoration.underline),
        code: TextStyle(
          color: fg,
          fontSize: 13.5,
          fontFamily: 'monospace',
          backgroundColor: fg.withValues(alpha: 0.12),
        ),
        codeblockDecoration: BoxDecoration(
          color: fg.withValues(alpha: 0.10),
          borderRadius: BorderRadius.circular(8),
        ),
        blockquoteDecoration: BoxDecoration(
          border: Border(left: BorderSide(color: fg.withValues(alpha: 0.5), width: 3)),
        ),
        listBullet: TextStyle(color: fg, fontSize: 15),
      ),
    );
  }

  Widget _fileCard(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final record = message.transferId == null ? null : controller.transferById(message.transferId!);
    final mine = message.outgoing;
    final failed = record != null &&
        (record.state == TransferState.failed || record.state == TransferState.rejected);
    // 已完成的接收文件可点击，用系统默认应用打开（与传输页一致）。
    // 已完成的文件可点击：接收的用保存路径，发出的用原文件路径。
    final openPath = !selecting && record?.state == TransferState.done
        ? (mine ? record?.localPath : record?.savedPath)
        : null;
    final imagePath = openPath != null && _isImageName(message.fileName) && File(openPath).existsSync()
        ? openPath
        : null;
    final card = Container(
      width: 280,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: mine ? context.brand.withValues(alpha: 0.12) : scheme.surfaceContainerHigh,
        borderRadius: BorderRadius.circular(kRadiusInner),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (imagePath != null) ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(kRadiusControl),
              child: Image.file(
                File(imagePath),
                width: double.infinity,
                height: 160,
                fit: BoxFit.cover,
                cacheWidth: 560,
                errorBuilder: (ctx, err, st) => const SizedBox.shrink(),
              ),
            ),
            const SizedBox(height: 8),
          ],
          Row(
            children: [
              Icon(Icons.insert_drive_file_rounded, color: failed ? scheme.error : context.brand),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(message.fileName ?? '文件',
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text(formatBytes(message.fileSize ?? 0),
                        style: TextStyle(fontSize: 12, color: scheme.outline)),
                  ],
                ),
              ),
            ],
          ),
          if (record != null) ...[
            const SizedBox(height: 8),
            Text(transferStateLabel(record),
                style: TextStyle(fontSize: 12, color: failed ? scheme.error : scheme.outline)),
            if (record.active) ...[
              const SizedBox(height: 6),
              LinearProgressIndicator(value: record.state == TransferState.waiting ? null : record.progress),
            ],
          ],
        ],
      ),
    );
    if (openPath == null) return card;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(kRadiusInner),
        onTap: () => openReceivedFile(context, openPath),
        child: card,
      ),
    );
  }
}

Future<bool> _confirmChat(
  BuildContext context, {
  required String title,
  required String body,
}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(body),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
        FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('删除')),
      ],
    ),
  );
  return ok == true;
}

Widget _clearAllAction(BuildContext context, LinkController controller) {
  return IconButton(
    tooltip: '清空全部聊天记录',
    icon: const Icon(Icons.delete_sweep_rounded),
    onPressed: controller.chatMessageCount == 0
        ? null
        : () async {
            final ok = await _confirmChat(
              context,
              title: '清空全部聊天记录',
              body: '将删除所有会话的消息，文件传输记录会保留。此操作无法撤销。',
            );
            if (ok) await controller.clearAllMessages();
          },
  );
}

bool _isImageName(String? name) {
  if (name == null) return false;
  final lower = name.toLowerCase();
  return const ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'].any((e) => lower.endsWith(e));
}

/// 发送失败的红点：持续呼吸闪烁（透明度与大小同步起伏），点击即可重发。
class _BreathingDot extends StatefulWidget {
  const _BreathingDot({required this.color, this.onTap});

  final Color color;
  final VoidCallback? onTap;

  @override
  State<_BreathingDot> createState() => _BreathingDotState();
}

class _BreathingDotState extends State<_BreathingDot> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = CurvedAnimation(parent: _c, curve: Curves.easeInOut);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTap,
      child: SizedBox(
        width: 24,
        height: 24,
        child: Center(
          child: AnimatedBuilder(
            animation: t,
            builder: (context, _) => Opacity(
              opacity: 0.35 + 0.65 * t.value,
              child: Transform.scale(
                scale: 0.75 + 0.35 * t.value,
                child: Container(
                  width: 9,
                  height: 9,
                  decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
