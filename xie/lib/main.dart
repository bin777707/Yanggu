import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// 颉 —— 临时 Root 启动器
///
/// 唯一链路：GhostLock 5.4（CVE-2026-43499）为本机 5.4.233-qgki 标定的载荷。
/// 特权动作全部由 Kotlin 侧经 Shizuku(shell) 执行，这里只做 UI / 日志呈现。
void main() => runApp(const XieApp());

const _ch = MethodChannel('xie/ctrl');
const _events = EventChannel('xie/log');

class XieApp extends StatelessWidget {
  const XieApp({super.key});

  @override
  Widget build(BuildContext context) {
    final base = ColorScheme.fromSeed(
      seedColor: const Color(0xFF6D5BD0),
      brightness: Brightness.dark,
    );
    return MaterialApp(
      title: '颉',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: base,
        useMaterial3: true,
        scaffoldBackgroundColor: const Color(0xFF0E0E12),
        cardTheme: CardThemeData(
          color: const Color(0xFF17171F),
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: const BorderSide(color: Color(0xFF26263A)),
          ),
        ),
      ),
      home: const HomePage(),
    );
  }
}

class LogLine {
  LogLine(this.src, this.text, this.at);
  final String src;
  final String text;
  final DateTime at;
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> with WidgetsBindingObserver {
  StreamSubscription<dynamic>? _sub;
  final _scroll = ScrollController();

  Map<String, dynamic> _shizuku = {};
  Map<String, dynamic> _payload = {};
  Map<String, dynamic> _verdict = {};
  final List<LogLine> _logs = [];

  String _state = 'idle'; // idle running done failed stopped
  bool _autoScroll = true;
  bool _showOnlyProblems = false;
  int? _startedAt;
  int _elapsed = 0;
  Timer? _tick;
  Timer? _watch;
  int _watchLeft = 0;
  bool _watching = false;

  static const _problemSources = {'err', 'verdict'};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _sub = _events.receiveBroadcastStream().listen(_onEvent);
    _refreshStatus();
    _prepare();
  }

  @override
  void dispose() {
    _sub?.cancel();
    _tick?.cancel();
    _watch?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    _scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) _refreshStatus();
  }

  void _onEvent(dynamic raw) {
    if (raw is! Map) return;
    final e = Map<String, dynamic>.from(raw);
    switch (e['t']) {
      case 'log':
        setState(() {
          _logs.add(LogLine(
            (e['src'] ?? 'out').toString(),
            (e['line'] ?? '').toString(),
            DateTime.now(),
          ));
          if (_logs.length > 4000) _logs.removeRange(0, 500);
        });
        _follow();
        break;
      case 'state':
        setState(() {
          _state = (e['state'] ?? 'idle').toString();
          if (_state == 'running') {
            _startedAt = DateTime.now().millisecondsSinceEpoch;
            _tick?.cancel();
            _tick = Timer.periodic(const Duration(seconds: 1), (_) {
              if (!mounted) return;
              setState(() {
                _elapsed = (DateTime.now().millisecondsSinceEpoch -
                        (_startedAt ?? 0)) ~/
                    1000;
              });
            });
          } else {
            _tick?.cancel();
          }
        });
        if (_state != 'running') _refreshStatus();
        break;
      case 'verdict':
        setState(() => _verdict = e);
        break;
    }
  }

  void _follow() {
    if (!_autoScroll) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) {
        _scroll.jumpTo(_scroll.position.maxScrollExtent);
      }
    });
  }

  Future<void> _refreshStatus() async {
    try {
      final s = await _ch.invokeMethod<Map>('status');
      if (mounted && s != null) {
        setState(() => _shizuku = Map<String, dynamic>.from(s));
      }
    } catch (_) {}
  }

  Future<void> _prepare() async {
    try {
      final p = await _ch.invokeMethod<Map>('prepare');
      if (mounted && p != null) {
        setState(() => _payload = Map<String, dynamic>.from(p));
      }
    } catch (e) {
      _local('载荷准备失败：$e');
    }
  }

  void _local(String s) {
    setState(() => _logs.add(LogLine('app', '· $s', DateTime.now())));
    _follow();
  }

  /// 一键准备：装 → 打开 Shizuku 启动服务 → 自动等 binder → 自动授权 → 直接开跑。
  /// 唯一必须人工的环节是「在 Shizuku 里点启动无线调试」——那一步属于 adb 配对，
  /// 只有持有 shell 身份的进程能做，普通 App 无法代劳（详见 README「能不能嵌」）。
  Future<void> _autoPrepare() async {
    final installed = _shizuku['installed'] == true;
    final running = _shizuku['running'] == true;
    final granted = _shizuku['granted'] == true;

    if (!installed) {
      await _installShizuku();
      _local('装好分支版后回到这里，再点一次「自动准备」');
      return;
    }
    if (!running) {
      _local('打开 Shizuku-Next：进「无线调试」点启动，我在这里等着（最多 3 分钟）');
      await _ch.invokeMethod('openApp', {'pkg': ''});
      _startWatching();
      return;
    }
    if (!granted) {
      await _requestPermission();
      return;
    }
    await _start();
  }

  void _startWatching() {
    _watch?.cancel();
    setState(() {
      _watching = true;
      _watchLeft = 180;
    });
    _watch = Timer.periodic(const Duration(seconds: 1), (t) async {
      if (!mounted) return;
      if (_watchLeft <= 0) {
        t.cancel();
        setState(() => _watching = false);
        _local('等待超时：Shizuku 服务还没起来（看它的首页是否显示版本号）');
        return;
      }
      setState(() => _watchLeft--);
      if (_watchLeft % 2 == 0) {
        await _refreshStatus();
        if (!mounted) return;
        if (_shizuku['running'] == true) {
          t.cancel();
          setState(() => _watching = false);
          _local('Shizuku 服务已就绪，自动请求授权…');
          if (_shizuku['granted'] != true) await _requestPermission();
        }
      }
    });
  }

  bool get _shizukuOk =>
      _shizuku['running'] == true && _shizuku['granted'] == true;

  Future<void> _requestPermission() async {
    final ok = await _ch.invokeMethod<bool>('requestPermission');
    await _refreshStatus();
    _local(ok == true ? 'Shizuku 授权已通过' : '授权未通过（弹窗被拒绝或服务未运行）');
  }

  Future<void> _installShizuku() async {
    final r = await _ch.invokeMethod<Map>('installShizuku');
    final msg = (r?['message'] ?? '').toString();
    _local('安装内置 Shizuku-Next：$msg');
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(msg.isEmpty ? '已提交安装' : msg)),
      );
    }
  }

  Future<void> _start() async {
    if (_state == 'running') return;
    setState(() {
      _logs.clear();
      _verdict = {};
      _state = 'running';
    });
    final ok = await _ch.invokeMethod<bool>('start', {'timeoutSec': 600});
    if (ok != true) {
      setState(() => _state = 'idle');
      _local('启动被拒绝：请先完成 Shizuku 授权');
    }
  }

  Future<void> _showAdbHint() async {
    final hint = await _ch.invokeMethod<String>('adbHint') ?? '';
    if (!mounted) return;
    showDialog<void>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('用电脑启动服务（可选）'),
        content: SelectableText(hint,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 11.5)),
        actions: [
          TextButton(
            onPressed: () {
              Clipboard.setData(ClipboardData(text: hint));
              Navigator.pop(c);
            },
            child: const Text('复制'),
          ),
          TextButton(onPressed: () => Navigator.pop(c), child: const Text('关闭')),
        ],
      ),
    );
  }

  Future<void> _stop() async {
    await _ch.invokeMethod('stop');
  }

  Future<void> _export() async {
    final r = await _ch.invokeMethod<Map>('exportLog');
    final path = (r?['path'] ?? '').toString();
    final bytes = r?['bytes'] ?? 0;
    _local(path.isEmpty
        ? '导出失败：${r?['message'] ?? '未知原因'}'
        : '诊断包已落盘：$path（$bytes 字节）');
    if (mounted) {
      showDialog<void>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('诊断包'),
          content: SelectableText(
            path.isEmpty
                ? '导出失败：${r?['message'] ?? '未知原因'}'
                : '$path\n\n$bytes 字节，含设备环境 / 载荷校验 / 配置 / 全量日志。',
          ),
          actions: [
            TextButton(
              onPressed: () {
                Clipboard.setData(ClipboardData(text: path));
                Navigator.pop(c);
              },
              child: const Text('复制路径'),
            ),
            TextButton(
              onPressed: () => Navigator.pop(c),
              child: const Text('好'),
            ),
          ],
        ),
      );
    }
  }

  // ------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(child: _header(cs)),
            SliverToBoxAdapter(child: _shizukuCard(cs)),
            SliverToBoxAdapter(child: _payloadCard(cs)),
            SliverToBoxAdapter(child: _launchCard(cs)),
            if (_verdict.isNotEmpty) SliverToBoxAdapter(child: _verdictCard(cs)),
            SliverToBoxAdapter(child: _terminal(cs)),
            const SliverToBoxAdapter(child: SizedBox(height: 24)),
          ],
        ),
      ),
    );
  }

  Widget _header(ColorScheme cs) {
    final running = _state == 'running';
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 10),
      child: Row(
        children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF7C5CFF), Color(0xFF2AC7C7)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
            ),
            alignment: Alignment.center,
            child: const Text('颉',
                style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('颉 · 临时 Root 启动器',
                    style:
                        TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                const SizedBox(height: 3),
                Text(
                  'PGIM10 / 5.4.233-qgki · GhostLock 5.4（CVE-2026-43499）',
                  style: TextStyle(fontSize: 11.5, color: cs.onSurfaceVariant),
                ),
              ],
            ),
          ),
          if (running)
            Chip(
              visualDensity: VisualDensity.compact,
              avatar: const SizedBox(
                width: 10,
                height: 10,
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
              label: Text('${_elapsed}s'),
            ),
        ],
      ),
    );
  }

  Widget _card({required Widget child}) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        child: Card(child: Padding(padding: const EdgeInsets.all(16), child: child)),
      );

  Widget _dot(Color c) => Container(
        width: 9,
        height: 9,
        decoration: BoxDecoration(color: c, shape: BoxShape.circle),
      );

  Widget _shizukuCard(ColorScheme cs) {
    final running = _shizuku['running'] == true;
    final granted = _shizuku['granted'] == true;
    final installed = _shizuku['installed'] == true;
    final color = !running
        ? const Color(0xFFE05252)
        : (granted ? const Color(0xFF35C759) : const Color(0xFFE0A030));
    final stage = !installed
        ? '① 未安装分支版'
        : (!running ? '② 服务未运行' : (granted ? '③ 已授权，可启动' : '③ 待授权'));
    return _card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _dot(color),
              const SizedBox(width: 8),
              const Text('Shizuku（分支版）',
                  style: TextStyle(fontWeight: FontWeight.w600)),
              const Spacer(),
              Text(stage,
                  style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            '${_shizuku['fork'] ?? 'Shizuku-Next'}  ${_shizuku['forkVersion'] ?? ''}'
            '${running ? '  · 服务 v${_shizuku['version']} uid=${_shizuku['uid']}' : ''}',
            style: TextStyle(fontSize: 11.5, color: cs.onSurfaceVariant),
          ),
          const SizedBox(height: 6),
          Text(
            '能嵌的都嵌了：APK 里带分支版安装包，授权弹窗、shell 执行、日志全部由「颉」'
            '直接用 binder API 完成，Shizuku 的界面只在“启动服务”那一步出现一次。'
            '那一步必须由 uid=2000 的进程做（无线调试配对），普通 App 无权代劳。',
            style: TextStyle(fontSize: 11.5, color: cs.onSurfaceVariant),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: 46,
            child: FilledButton.tonal(
              onPressed: _state == 'running' ? null : _autoPrepare,
              child: Text(
                _watching
                    ? '等待 Shizuku 服务… ${_watchLeft}s'
                    : (_shizukuOk ? '自动准备（已就绪 → 直接跑）' : '自动准备：装 / 启动 / 授权'),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: _installShizuku,
                icon: const Icon(Icons.download_rounded, size: 18),
                label: const Text('装内置分支版'),
              ),
              OutlinedButton.icon(
                onPressed: () => _ch.invokeMethod('openApp', {'pkg': ''}),
                icon: const Icon(Icons.open_in_new_rounded, size: 18),
                label: const Text('打开 Shizuku'),
              ),
              OutlinedButton.icon(
                onPressed: _shizukuOk ? null : _requestPermission,
                icon: const Icon(Icons.verified_user_outlined, size: 18),
                label: Text(granted ? '已授权' : '请求授权'),
              ),
              OutlinedButton.icon(
                onPressed: () => _ch.invokeMethod('openWirelessDebug'),
                icon: const Icon(Icons.wifi_tethering_rounded, size: 18),
                label: const Text('无线调试设置'),
              ),
              OutlinedButton.icon(
                onPressed: _showAdbHint,
                icon: const Icon(Icons.terminal_rounded, size: 18),
                label: const Text('PC 启动命令'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _payloadCard(ColorScheme cs) {
    final ok = _payload['ok'] == true;
    final sha = (_payload['sha256'] ?? '').toString();
    return _card(
      child: Row(
        children: [
          Icon(ok ? Icons.inventory_2_outlined : Icons.error_outline,
              size: 20, color: ok ? cs.primary : const Color(0xFFE05252)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  ok
                      ? '载荷已就绪 · ${_payload['size']} 字节'
                      : '载荷缺失：${_payload['message'] ?? '未打包'}',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 3),
                Text(
                  'sha256 ${sha.length >= 16 ? sha.substring(0, 16) : sha}…'
                  '  ${_payload['conf'] == true ? '· conf 已内置' : '· 无 conf（用编译进 target.h 的偏移）'}',
                  style: TextStyle(fontSize: 11, color: cs.onSurfaceVariant),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: '重新校验',
            onPressed: _prepare,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
    );
  }

  Widget _launchCard(ColorScheme cs) {
    final running = _state == 'running';
    return _card(
      child: Column(
        children: [
          SizedBox(
            width: double.infinity,
            height: 62,
            child: FilledButton(
              onPressed: running ? _stop : (_shizukuOk ? _start : _requestPermission),
              style: FilledButton.styleFrom(
                backgroundColor: running
                    ? const Color(0xFF8A2B2B)
                    : (_shizukuOk ? null : const Color(0xFF444455)),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(running ? Icons.stop_rounded : Icons.bolt_rounded,
                      size: 26),
                  const SizedBox(width: 10),
                  Text(
                    running
                        ? '停止'
                        : (_shizukuOk ? '一键启动' : '先完成 Shizuku 授权'),
                    style: const TextStyle(
                        fontSize: 17, fontWeight: FontWeight.w700),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _export,
                  icon: const Icon(Icons.ios_share_rounded, size: 18),
                  label: const Text('导出诊断包到 Download'),
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton(
                onPressed: () async {
                  final r = await _ch.invokeMethod<String>('reboot');
                  _local('重启请求：${(r ?? '').trim()}');
                },
                child: const Text('重启'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Align(
            alignment: Alignment.centerLeft,
            child: Text(
              '失败后建议重启一次再试（GhostLock 的内核状态会被上一次尝试污染）。'
              '重启即恢复原状，本工具不写任何分区。',
              style: TextStyle(fontSize: 11, color: cs.onSurfaceVariant),
            ),
          ),
        ],
      ),
    );
  }

  Widget _verdictCard(ColorScheme cs) {
    final kind = (_verdict['kind'] ?? 'none').toString();
    final hint = (_verdict['hint'] ?? '').toString();
    final marks = (_verdict['marks'] as List?)?.cast<dynamic>() ?? const [];
    final color = switch (kind) {
      'ready' => const Color(0xFF35C759),
      'partial' => const Color(0xFFE0A030),
      'timeout' => const Color(0xFFE0A030),
      'none' => const Color(0xFF666677),
      _ => const Color(0xFFE05252),
    };
    return _card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _dot(color),
              const SizedBox(width: 8),
              Text(
                switch (kind) {
                  'ready' => '成功：已取得 root',
                  'partial' => '半成功：原语可用，su 未落地',
                  'timeout' => '超时',
                  'none' => '未运行',
                  _ => '失败',
                },
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
            ],
          ),
          if (hint.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(hint, style: const TextStyle(fontSize: 12.5)),
          ],
          if (marks.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              children: [
                for (final m in marks)
                  Chip(
                    visualDensity: VisualDensity.compact,
                    label: Text(m.toString(),
                        style: const TextStyle(fontSize: 11)),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _terminal(ColorScheme cs) {
    final lines = _showOnlyProblems
        ? _logs.where((l) => _problemSources.contains(l.src)).toList()
        : _logs;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Container(
        decoration: BoxDecoration(
          color: const Color(0xFF08080B),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFF22222E)),
        ),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 6, 4),
              child: Row(
                children: [
                  const Icon(Icons.terminal_rounded,
                      size: 16, color: Color(0xFF8A8AA0)),
                  const SizedBox(width: 8),
                  Text('终端 · ${lines.length} 行',
                      style: const TextStyle(
                          fontSize: 12, color: Color(0xFF8A8AA0))),
                  const Spacer(),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    tooltip: _showOnlyProblems ? '显示全部' : '只看问题',
                    onPressed: () =>
                        setState(() => _showOnlyProblems = !_showOnlyProblems),
                    icon: Icon(
                      _showOnlyProblems
                          ? Icons.filter_alt
                          : Icons.filter_alt_outlined,
                      size: 18,
                      color: const Color(0xFF8A8AA0),
                    ),
                  ),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    tooltip: '自动滚动',
                    onPressed: () => setState(() => _autoScroll = !_autoScroll),
                    icon: Icon(
                      _autoScroll
                          ? Icons.vertical_align_bottom
                          : Icons.vertical_align_center,
                      size: 18,
                      color: _autoScroll
                          ? cs.primary
                          : const Color(0xFF8A8AA0),
                    ),
                  ),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    tooltip: '复制全部',
                    onPressed: () {
                      Clipboard.setData(ClipboardData(
                          text: lines.map((l) => l.text).join('\n')));
                      _local('已复制 ${lines.length} 行到剪贴板');
                    },
                    icon: const Icon(Icons.copy_rounded,
                        size: 18, color: Color(0xFF8A8AA0)),
                  ),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    tooltip: '清屏',
                    onPressed: () async {
                      await _ch.invokeMethod('clearLog');
                      setState(() => _logs.clear());
                    },
                    icon: const Icon(Icons.delete_outline_rounded,
                        size: 18, color: Color(0xFF8A8AA0)),
                  ),
                ],
              ),
            ),
            const Divider(height: 1, color: Color(0xFF1C1C26)),
            SizedBox(
              height: 360,
              child: lines.isEmpty
                  ? const Center(
                      child: Text('等待运行…',
                          style: TextStyle(
                              fontSize: 12, color: Color(0xFF55556A))),
                    )
                  : Scrollbar(
                      controller: _scroll,
                      child: ListView.builder(
                        controller: _scroll,
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 8),
                        itemCount: lines.length,
                        itemBuilder: (c, i) {
                          final l = lines[i];
                          return SelectableText(
                            l.text,
                            style: TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 11,
                              height: 1.35,
                              color: _colorFor(l.src, cs),
                            ),
                          );
                        },
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Color _colorFor(String src, ColorScheme cs) => switch (src) {
        'out' => const Color(0xFFD8D8E4),
        'err' => const Color(0xFFFF8A8A),
        'env' => const Color(0xFF7FD1E0),
        'verdict' => const Color(0xFFFFD479),
        _ => const Color(0xFF9B8CFF),
      };
}
