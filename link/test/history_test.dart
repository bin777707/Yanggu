import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:link/src/history.dart';
import 'package:link/src/model.dart';

ChatMessage _msg(String id, String conv, DateTime at) => ChatMessage(
      id: id,
      conv: conv,
      senderId: 'peer',
      senderName: 'Peer',
      targetId: 'me',
      type: 'text',
      createdAt: at,
      text: 'hello $id',
    );

void main() {
  late Directory tmp;

  setUp(() {
    tmp = Directory.systemTemp.createTempSync('link_history_');
  });

  tearDown(() {
    if (tmp.existsSync()) tmp.deleteSync(recursive: true);
  });

  test('messages survive a reload', () async {
    final store = HistoryStore(tmp, retentionDays: 0);
    store.addMessage(_msg('a1', kGroupId, DateTime.now()));
    store.addMessage(_msg('a2', kGroupId, DateTime.now()));
    await store.close();

    final again = HistoryStore(tmp, retentionDays: 0);
    final loaded = await again.load();
    expect(loaded.messages.map((m) => m.id), ['a1', 'a2']);
    await again.close();
  });

  test('per-conversation limit keeps the newest messages', () async {
    final now = DateTime.now();
    final store = HistoryStore(tmp, retentionDays: 0, maxMessagesPerConv: 2);
    for (var i = 0; i < 5; i++) {
      store.addMessage(_msg('m$i', 'conv-x', now.add(Duration(seconds: i))));
    }
    await store.close();

    final again = HistoryStore(tmp, retentionDays: 0, maxMessagesPerConv: 2);
    final loaded = await again.load();
    expect(loaded.messages.map((m) => m.id), ['m3', 'm4']);
    await again.close();
  });

  test('retention drops expired records on load', () async {
    final old = DateTime.now().subtract(const Duration(days: 40));
    final store = HistoryStore(tmp, retentionDays: 0);
    store.addMessage(_msg('old', kGroupId, old));
    store.addMessage(_msg('new', kGroupId, DateTime.now()));
    await store.close();

    final again = HistoryStore(tmp, retentionDays: 30);
    final loaded = await again.load();
    expect(loaded.messages.map((m) => m.id), ['new']);
    await again.close();
  });

  test('clearAll empties the store', () async {
    final store = HistoryStore(tmp, retentionDays: 0);
    store.addMessage(_msg('x', kGroupId, DateTime.now()));
    await store.flush();
    await store.clearAll();
    expect(store.messageCount, 0);
    await store.close();

    final again = HistoryStore(tmp, retentionDays: 0);
    expect((await again.load()).messages, isEmpty);
    await again.close();
  });
}
