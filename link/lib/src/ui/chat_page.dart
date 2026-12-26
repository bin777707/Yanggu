import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../controller.dart';
import '../model.dart';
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
            appBar: AppBar(title: const Text('聊天')),
            body: list,
          );
        }
        return Row(
          children: [
            SizedBox(width: 300, child: Scaffold(appBar: AppBar(title: const Text('聊天')), body: list)),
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
            backgroundColor: kBrand.withValues(alpha: 0.14),
            child: Icon(Icons.groups_rounded, color: kBrand),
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
            trailing: ProtocolPicker(
              current: d,
              options: c.protocolOptionsFor(d),
              onSelected: (p) => c.setPreferredProtocol(d.ip, p),
            ),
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
      selectedTileColor: kBrand.withValues(alpha: 0.08),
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
              decoration: BoxDecoration(color: scheme.error, borderRadius: BorderRadius.circular(10)),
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
  bool _sending = false;

  LinkController get _c => widget.controller;

  bool get _isGroup => widget.conv == kGroupId;

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  void _snack(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _send() async {
    final text = _input.text;
    if (text.trim().isEmpty || _sending) return;
    _input.clear();
    setState(() => _sending = true);
    try {
      await _c.sendText(widget.conv, text);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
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
              child: Row(
                children: [
                  if (widget.showBack)
                    IconButton(
                      icon: const Icon(Icons.arrow_back_rounded),
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                  if (_isGroup)
                    CircleAvatar(
                      backgroundColor: kBrand.withValues(alpha: 0.12),
                      child: Icon(Icons.groups_rounded, color: kBrand),
                    )
                  else
                    DeviceAvatar(type: device!.deviceType, online: online, size: 40),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(_isGroup ? '群聊' : device!.alias,
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                        Text(
                          _isGroup
                              ? '消息会发送给所有在线设备（Link 与 LanChat 互通）'
                              : '${device!.ip} · ${online ? '在线' : '离线'}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 12, color: scheme.outline),
                        ),
                      ],
                    ),
                  ),
                  if (device != null)
                    ProtocolPicker(
                      current: device,
                      options: _c.protocolOptionsFor(device),
                      onSelected: (p) => _c.setPreferredProtocol(device.ip, p),
                    ),
                ],
              ),
            ),
            Expanded(
              child: messages.isEmpty
                  ? Center(
                      child: Text('还没有消息，打个招呼吧 👋', style: TextStyle(color: scheme.outline)),
                    )
                  : ListView.builder(
                      reverse: true,
                      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
                      itemCount: messages.length,
                      itemBuilder: (context, i) {
                        final m = messages[messages.length - 1 - i];
                        return _Bubble(controller: _c, message: m, showSender: _isGroup);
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
                  children: [
                    if (!_isGroup)
                      IconButton(
                        tooltip: '发送文件',
                        icon: const Icon(Icons.attach_file_rounded),
                        onPressed: online ? () => _attach(device!) : null,
                      ),
                    Expanded(
                      child: TextField(
                        controller: _input,
                        minLines: 1,
                        maxLines: 1,
                        textInputAction: TextInputAction.send,
                        onSubmitted: (_) => _send(),
                        decoration: InputDecoration(
                          hintText: _isGroup ? '发送到群聊…' : '发送给 ${device!.alias}…',
                          filled: true,
                          isDense: true,
                          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(24),
                            borderSide: BorderSide.none,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    IconButton.filled(
                      tooltip: '发送',
                      onPressed: _sending ? null : _send,
                      icon: const Icon(Icons.send_rounded),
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
  const _Bubble({required this.controller, required this.message, required this.showSender});

  final LinkController controller;
  final ChatMessage message;
  final bool showSender;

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
              if (mine && m.delivery == 'failed') ...[
                const SizedBox(width: 4),
                Icon(Icons.error_outline_rounded, size: 14, color: scheme.error),
                Text(' 发送失败', style: TextStyle(fontSize: 11, color: scheme.error)),
              ],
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
        color: mine ? kBrand : scheme.surfaceContainerHigh,
        borderRadius: BorderRadius.only(
          topLeft: const Radius.circular(16),
          topRight: const Radius.circular(16),
          bottomLeft: Radius.circular(mine ? 16 : 4),
          bottomRight: Radius.circular(mine ? 4 : 16),
        ),
      ),
      child: SelectableText(
        message.text ?? '',
        style: TextStyle(color: mine ? Colors.white : scheme.onSurface, fontSize: 15, height: 1.35),
      ),
    );
  }

  Widget _fileCard(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final record = message.transferId == null ? null : controller.transferById(message.transferId!);
    final mine = message.outgoing;
    final failed = record != null &&
        (record.state == TransferState.failed || record.state == TransferState.rejected);
    return Container(
      width: 280,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: mine ? kBrand.withValues(alpha: 0.12) : scheme.surfaceContainerHigh,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.insert_drive_file_rounded, color: failed ? scheme.error : kBrand),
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
  }
}
