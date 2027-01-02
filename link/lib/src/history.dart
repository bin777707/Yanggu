import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'model.dart';

/// 本地历史存储（聊天消息 + 传输记录元数据）。
///
/// 存储策略（重点是控制占用）：
/// - JSONL 追加写：每次变化只追加一行，同一 id 以最后一行为准。
/// - 写入合并：600ms 内的变更一次性落盘，减少 IO。
/// - 保留策略：超过 retentionDays 的记录丢弃；每个会话只保留最近 maxMessagesPerConv 条。
/// - 压缩：文件行数明显多于有效记录时整体重写（临时文件 + rename），回收被覆盖的旧行。
/// - 不保存文件内容：接收的文件留在保存目录，历史里只有元数据。
/// - 进度不落盘，只在状态变化（完成 / 失败 / 拒绝）时写入。
class HistoryStore {
  HistoryStore(this.dir, {this.retentionDays = 30, this.maxMessagesPerConv = 500});

  final Directory dir;

  /// 0 表示永久保存。
  int retentionDays;
  int maxMessagesPerConv;
  static const int maxTransfers = 300;

  /// 内存中的“当前有效记录”，id -> 最新 JSON。
  final Map<String, Map<String, dynamic>> _msgs = {};
  final Map<String, Map<String, dynamic>> _xfers = {};
  final Map<String, TransferState> _xferStates = {};

  /// 尚未写入磁盘的行。
  final List<String> _pendingMsg = [];
  final List<String> _pendingXfer = [];
  Timer? _flushTimer;
  Future<void> _chain = Future.value();
  int _linesOnDisk = 0;
  bool _closed = false;

  File get _msgFile => File('${dir.path}${Platform.pathSeparator}messages.jsonl');
  File get _xferFile => File('${dir.path}${Platform.pathSeparator}transfers.jsonl');

  /// 加载历史。返回的列表已经应用了保留策略。
  Future<({List<ChatMessage> messages, List<TransferRecord> transfers})> load() async {
    await dir.create(recursive: true);
    _linesOnDisk = 0;
    _linesOnDisk += await _readLines(_msgFile, (j) {
      final id = j['id'] as String?;
      if (id != null) _msgs[id] = j;
    });
    _linesOnDisk += await _readLines(_xferFile, (j) {
      final id = j['id'] as String?;
      if (id != null) _xfers[id] = j;
    });

    // 上次退出时仍在进行中的传输，标记为中断。
    for (final j in _xfers.values) {
      final state = j['state'] as String?;
      if (state == 'waiting' || state == 'running') {
        j['state'] = 'failed';
        j['error'] = '应用退出，传输已中断';
        _pendingXfer.add(jsonEncode({'op': 'upd', ...j}));
      }
    }
    for (final entry in _xfers.entries) {
      _xferStates[entry.key] = _stateOf(entry.value);
    }

    _applyLimits();
    if (_pendingXfer.isNotEmpty || _linesOnDisk > _liveCount() * 2 + 200) {
      await _rewrite();
    }

    final messages = _msgs.values
        .map(ChatMessage.fromJson)
        .whereType<ChatMessage>()
        .toList()
      ..sort((a, b) => a.createdAt.compareTo(b.createdAt));
    final transfers = _xfers.values
        .map(TransferRecord.fromJson)
        .whereType<TransferRecord>()
        .toList()
      ..sort((a, b) => b.startedAt.compareTo(a.startedAt));
    return (messages: messages, transfers: transfers);
  }

  TransferState _stateOf(Map<String, dynamic> j) {
    final name = j['state'] as String?;
    for (final s in TransferState.values) {
      if (s.name == name) return s;
    }
    return TransferState.failed;
  }

  /// 读取一个 JSONL 文件，返回非空行数（包括无效行）。
  Future<int> _readLines(File f, void Function(Map<String, dynamic>) onObject) async {
    if (!await f.exists()) return 0;
    var count = 0;
    for (final line in (await f.readAsString()).split('\n')) {
      if (line.trim().isEmpty) continue;
      count++;
      try {
        onObject(jsonDecode(line) as Map<String, dynamic>);
      } catch (_) {
        // 半行或损坏的行直接跳过。
      }
    }
    return count;
  }

  int _liveCount() => _msgs.length + _xfers.length;

  void _applyLimits() {
    if (retentionDays > 0) {
      final cutoff = DateTime.now().subtract(Duration(days: retentionDays));
      _msgs.removeWhere((_, j) {
        final t = DateTime.tryParse(j['createdAt'] as String? ?? '');
        return t != null && t.isBefore(cutoff);
      });
      _xfers.removeWhere((_, j) {
        final t = DateTime.tryParse(j['startedAt'] as String? ?? '');
        return t != null && t.isBefore(cutoff);
      });
    }

    final byConv = <String, List<MapEntry<String, Map<String, dynamic>>>>{};
    for (final e in _msgs.entries) {
      (byConv[e.value['conv'] as String? ?? ''] ??= []).add(e);
    }
    for (final list in byConv.values) {
      if (list.length <= maxMessagesPerConv) continue;
      list.sort((a, b) => (a.value['createdAt'] as String? ?? '')
          .compareTo(b.value['createdAt'] as String? ?? ''));
      for (final e in list.take(list.length - maxMessagesPerConv)) {
        _msgs.remove(e.key);
      }
    }

    if (_xfers.length > maxTransfers) {
      final sorted = _xfers.entries.toList()
        ..sort((a, b) => (a.value['startedAt'] as String? ?? '')
            .compareTo(b.value['startedAt'] as String? ?? ''));
      for (final e in sorted.take(_xfers.length - maxTransfers)) {
        _xfers.remove(e.key);
        _xferStates.remove(e.key);
      }
    }
  }

  // ---------------------------------------------------------------- 写入

  void addMessage(ChatMessage m) {
    if (_closed) return;
    final j = m.toJson();
    _msgs[m.id] = j;
    _pendingMsg.add(jsonEncode({'op': 'add', ...j}));
    _schedule();
  }

  /// 投递状态变化（sending -> sent / failed）。
  void updateMessage(ChatMessage m) {
    if (_closed || !_msgs.containsKey(m.id)) return;
    final j = m.toJson();
    _msgs[m.id] = j;
    _pendingMsg.add(jsonEncode({'op': 'upd', ...j}));
    _schedule();
  }

  /// 只在状态变化时写入；进度变化不落盘。
  void saveTransfer(TransferRecord r) {
    if (_closed) return;
    if (_xferStates[r.id] == r.state) return;
    _xferStates[r.id] = r.state;
    final j = r.toJson();
    _xfers[r.id] = j;
    _pendingXfer.add(jsonEncode({'op': 'upd', ...j}));
    _applyLimits();
    _schedule();
  }

  void _schedule() {
    _flushTimer ??= Timer(const Duration(milliseconds: 600), () {
      _flushTimer = null;
      unawaited(flush());
    });
  }

  /// 把待写内容追加到文件；必要时压缩。多次调用会串行执行。
  Future<void> flush() {
    _chain = _chain.then((_) => _doFlush()).catchError((_) {});
    return _chain;
  }

  Future<void> _doFlush() async {
    if (_pendingMsg.isEmpty && _pendingXfer.isEmpty) return;
    final msgLines = List<String>.of(_pendingMsg);
    final xferLines = List<String>.of(_pendingXfer);
    _pendingMsg.clear();
    _pendingXfer.clear();
    try {
      await dir.create(recursive: true);
      if (msgLines.isNotEmpty) {
        final text = '${msgLines.join('\n')}\n';
        await _msgFile.writeAsString(text, mode: FileMode.append, flush: true);
        _linesOnDisk += msgLines.length;
      }
      if (xferLines.isNotEmpty) {
        final text = '${xferLines.join('\n')}\n';
        await _xferFile.writeAsString(text, mode: FileMode.append, flush: true);
        _linesOnDisk += xferLines.length;
      }
      if (_linesOnDisk > _liveCount() * 2 + 200) {
        await _rewrite();
      }
    } catch (_) {
      // 写入失败（如存储已满）：放回队列，下次再试。
      _pendingMsg.insertAll(0, msgLines);
      _pendingXfer.insertAll(0, xferLines);
    }
  }

  /// 用内存中的有效记录整体重写两个文件（临时文件 + rename）。
  /// 内存状态已包含所有待写变更，所以同时清空待写队列。
  Future<void> _rewrite() async {
    _applyLimits();
    final msgBuf = StringBuffer();
    for (final j in _msgs.values) {
      msgBuf.writeln(jsonEncode({'op': 'add', ...j}));
    }
    final xferBuf = StringBuffer();
    for (final j in _xfers.values) {
      xferBuf.writeln(jsonEncode({'op': 'upd', ...j}));
    }
    await _atomicWrite(_msgFile, msgBuf.toString());
    await _atomicWrite(_xferFile, xferBuf.toString());
    _pendingMsg.clear();
    _pendingXfer.clear();
    _linesOnDisk = _msgs.length + _xfers.length;
  }

  Future<void> _atomicWrite(File f, String content) async {
    final tmp = File('${f.path}.tmp');
    await tmp.writeAsString(content, flush: true);
    await tmp.rename(f.path);
  }

  // ---------------------------------------------------------------- 管理

  /// 占用空间（字节）。
  Future<int> sizeBytes() async {
    var total = 0;
    for (final f in [_msgFile, _xferFile]) {
      if (await f.exists()) total += await f.length();
    }
    return total;
  }

  int get messageCount => _msgs.length;

  /// 全部已保存的消息（用于消息同步核对，包括不在内存中的历史）。
  List<ChatMessage> snapshotMessages() {
    final out = <ChatMessage>[];
    for (final j in _msgs.values) {
      final m = ChatMessage.fromJson(j);
      if (m != null) out.add(m);
    }
    return out;
  }

  /// 删除指定的聊天消息并整体重写文件（传输记录保留）。
  Future<void> deleteMessages(Set<String> ids) {
    if (ids.isEmpty) return _chain;
    for (final id in ids) {
      _msgs.remove(id);
    }
    // 内存状态已是最新，重写会同时清空待写队列。
    _chain = _chain.then((_) => _rewrite()).catchError((_) {});
    return _chain;
  }

  /// 删除指定的传输记录（不删除文件）。
  Future<void> deleteTransfers(Set<String> ids) {
    if (ids.isEmpty) return _chain;
    for (final id in ids) {
      _xfers.remove(id);
      _xferStates.remove(id);
    }
    _chain = _chain.then((_) => _rewrite()).catchError((_) {});
    return _chain;
  }

  /// 删除所有历史（保留正在进行中的传输记录）。
  Future<void> clearAll() async {
    _flushTimer?.cancel();
    _flushTimer = null;
    _msgs.clear();
    _xfers.removeWhere((_, j) {
      final s = j['state'] as String?;
      return s != 'waiting' && s != 'running';
    });
    _xferStates.removeWhere((id, _) => !_xfers.containsKey(id));
    await _rewrite();
  }

  /// 应用新的保留策略（设置变化后调用）。
  Future<void> configure({int? retentionDays, int? maxMessagesPerConv}) async {
    if (retentionDays != null) this.retentionDays = retentionDays;
    if (maxMessagesPerConv != null) this.maxMessagesPerConv = maxMessagesPerConv;
    await flush();
    await _rewrite();
  }

  Future<void> close() async {
    await flush();
    _flushTimer?.cancel();
    _closed = true;
  }
}
