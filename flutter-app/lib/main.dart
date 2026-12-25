import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:webview_flutter/webview_flutter.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(statusBarColor: Colors.transparent),
  );
  runApp(const DoubaoMiniApp());
}

/// 豆包 mini 的 Flutter 原生壳：
/// 全屏 WebView 承载与桌面版完全相同的单文件界面（assets/demo.html，
/// 由 CI 从 doubao-mini/resources 现场生成内联），安卓实体返回键通过
/// JS 桥 window.__miniBack() 逐层回退应用内页面，首页再按返回才退出。
/// 界面里点「隐藏浏览器入口」会经 MiniBridge 打开原生浏览器页（见下）。
class DoubaoMiniApp extends StatelessWidget {
  const DoubaoMiniApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: '豆包 mini',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark(useMaterial3: true),
      home: const MiniHomePage(),
    );
  }
}

class MiniHomePage extends StatefulWidget {
  const MiniHomePage({super.key});

  @override
  State<MiniHomePage> createState() => _MiniHomePageState();
}

class _MiniHomePageState extends State<MiniHomePage> {
  late final WebViewController _controller;
  int _loadPercent = 0;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF000000))
      ..setNavigationDelegate(
        NavigationDelegate(
          onProgress: (progress) {
            if (mounted) setState(() => _loadPercent = progress);
          },
        ),
      )
      ..addJavaScriptChannel(
        'MiniBridge',
        onMessageReceived: (JavaScriptMessage msg) {
          try {
            final m = json.decode(msg.message);
            if (m is Map && m['action'] == 'openBrowser') {
              final url = (m['url'] ?? '').toString();
              if (!mounted) return;
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => MiniBrowserPage(initialUrl: url),
                ),
              );
            }
          } catch (_) {}
        },
      )
      ..loadFlutterAsset('assets/demo.html');
  }

  Future<void> _handleSystemBack() async {
    Object? handled;
    try {
      handled = await _controller.runJavaScriptReturningResult(
        'window.__miniBack ? window.__miniBack() : false',
      );
    } catch (_) {
      handled = false;
    }
    if (handled == true) return;
    await SystemNavigator.pop();
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) _handleSystemBack();
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        body: Stack(
          children: [
            WebViewWidget(controller: _controller),
            if (_loadPercent < 100)
              const Center(
                child: CircularProgressIndicator(color: Colors.white70),
              ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// 内置原生浏览器（Via 风格）：多标签 / 无痕 / 历史 / 书签 / 桌面版 UA。
// 与桌面版网页 Via 同一入口语义，但走原生 WebView，不受 iframe 限制。
// ---------------------------------------------------------------------------

const String _mobileUa =
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 '
    '(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const String _desktopUa =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 '
    '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

String _normalizeUrl(String raw) {
  final s = raw.trim();
  if (s.isEmpty) return 'https://www.bing.com';
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (s.contains(' ') || !s.contains('.')) {
    return 'https://www.bing.com/search?q=${Uri.encodeQueryComponent(s)}';
  }
  return 'https://$s';
}

String _displayUrl(String u) => u.replaceFirst(RegExp(r'^https?://'), '');

class _Tab {
  _Tab({required this.incognito});
  late WebViewController controller;
  final bool incognito;
  String url = '';
  String title = '';
  bool desktopUa = false;
  bool uaBusy = false;
  int progress = 100;
}

class _Entry {
  const _Entry(this.url, this.title);
  final String url;
  final String title;
}

class MiniBrowserPage extends StatefulWidget {
  const MiniBrowserPage({super.key, required this.initialUrl});
  final String initialUrl;

  @override
  State<MiniBrowserPage> createState() => _MiniBrowserPageState();
}

class _MiniBrowserPageState extends State<MiniBrowserPage> {
  final List<_Tab> _tabs = [];
  int _cur = 0;
  String _view = 'web'; // web | tabs | history | bookmarks
  final TextEditingController _addr = TextEditingController();
  List<_Entry> _history = [];
  List<_Entry> _bookmarks = [];

  @override
  void initState() {
    super.initState();
    _loadPrefs();
    _addTab(widget.initialUrl, incognito: false, notify: false);
  }

  @override
  void dispose() {
    _addr.dispose();
    super.dispose();
  }

  // ---- 持久化（SharedPreferences 存 JSON 字符串） ----
  Future<void> _loadPrefs() async {
    final p = await SharedPreferences.getInstance();
    _history = _decodeList(p.getString('browser_history'));
    _bookmarks = _decodeList(p.getString('browser_bookmarks'));
    if (mounted) setState(() {});
  }

  List<_Entry> _decodeList(String? s) {
    if (s == null || s.isEmpty) return [];
    try {
      final list = json.decode(s) as List;
      return list
          .map((e) => _Entry((e['u'] ?? '').toString(), (e['t'] ?? '').toString()))
          .toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _saveList(String key, List<_Entry> list) async {
    final p = await SharedPreferences.getInstance();
    await p.setString(
      key,
      json.encode(list.map((e) => {'u': e.url, 't': e.title}).toList()),
    );
  }

  void _recordHistory(_Tab tab) {
    if (tab.url.isEmpty) return;
    if (_history.isNotEmpty && _history.first.url == tab.url) return;
    _history.insert(0, _Entry(tab.url, tab.title.isEmpty ? tab.url : tab.title));
    if (_history.length > 200) _history.length = 200;
    _saveList('browser_history', _history);
  }

  bool get _isBookmarked =>
      _tabs.isNotEmpty && _bookmarks.any((b) => b.url == _tabs[_cur].url);

  void _toggleBookmark() {
    if (_tabs.isEmpty) return;
    final t = _tabs[_cur];
    if (t.url.isEmpty) return;
    final i = _bookmarks.indexWhere((b) => b.url == t.url);
    if (i >= 0) {
      _bookmarks.removeAt(i);
    } else {
      _bookmarks.insert(0, _Entry(t.url, t.title.isEmpty ? t.url : t.title));
    }
    _saveList('browser_bookmarks', _bookmarks);
    setState(() {});
  }

  // ---- 标签 ----
  void _addTab(String rawUrl, {required bool incognito, bool notify = true}) {
    final tab = _Tab(incognito: incognito);
    final c = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF000000))
      ..setNavigationDelegate(
        NavigationDelegate(
          onProgress: (p) {
            tab.progress = p;
            if (mounted && _tabs.indexOf(tab) == _cur) setState(() {});
          },
          onPageStarted: (url) {
            tab.url = url;
            tab.progress = 0;
            tab.uaBusy = false;
            if (mounted && _tabs.indexOf(tab) == _cur) {
              _addr.text = _displayUrl(url);
              setState(() {});
            }
          },
          onPageFinished: (url) async {
            tab.url = url;
            tab.progress = 100;
            String? t;
            try {
              t = await tab.controller.getTitle();
            } catch (_) {}
            if (t != null && t.isNotEmpty) tab.title = t;
            if (!tab.incognito) _recordHistory(tab);
            if (!mounted) return;
            setState(() {
              if (_tabs.indexOf(tab) == _cur) _addr.text = _displayUrl(url);
            });
          },
          onNavigationRequest: (req) {
            final u = Uri.tryParse(req.url);
            final scheme = u?.scheme ?? '';
            if (scheme != 'http' && scheme != 'https' && scheme != 'about') {
              return NavigationDecision.prevent;
            }
            if (tab.desktopUa && !tab.uaBusy && scheme != 'about') {
              tab.uaBusy = true;
              tab.controller.loadRequest(
                Uri.parse(req.url),
                headers: const {'User-Agent': _desktopUa},
              );
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
          onWebResourceError: (e) {},
        ),
      );
    tab.controller = c;
    final u = _normalizeUrl(rawUrl);
    tab.url = u;
    _tabs.add(tab);
    _cur = _tabs.length - 1;
    _addr.text = _displayUrl(u);
    c.loadRequest(Uri.parse(u));
    if (notify) setState(() => _view = 'web');
  }

  void _closeTab(int i) {
    if (i < 0 || i >= _tabs.length) return;
    _tabs.removeAt(i);
    if (_tabs.isEmpty) {
      Navigator.of(context).pop();
      return;
    }
    if (_cur >= _tabs.length) _cur = _tabs.length - 1;
    _addr.text = _displayUrl(_tabs[_cur].url);
    setState(() {});
  }

  void _switchTab(int i) {
    _cur = i;
    _addr.text = _displayUrl(_tabs[i].url);
    setState(() => _view = 'web');
  }

  void _openEntry(_Entry e) {
    final tab = _tabs[_cur];
    tab.url = e.url;
    _addr.text = _displayUrl(e.url);
    setState(() => _view = 'web');
    tab.controller.loadRequest(Uri.parse(e.url));
  }

  Future<void> _systemBack() async {
    if (_view != 'web') {
      setState(() => _view = 'web');
      return;
    }
    if (_tabs.isEmpty) {
      if (mounted) Navigator.of(context).pop();
      return;
    }
    final tab = _tabs[_cur];
    bool canGo = false;
    try {
      canGo = await tab.controller.canGoBack();
    } catch (_) {}
    if (canGo) {
      tab.controller.goBack();
      return;
    }
    if (mounted) Navigator.of(context).pop();
  }

  // ---- UI ----
  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) _systemBack();
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        body: SafeArea(
          child: Column(
            children: [
              if (_view == 'web') _toolbar(),
              Expanded(child: _body()),
            ],
          ),
        ),
      ),
    );
  }

  Widget _body() {
    if (_view == 'tabs') return _tabsView();
    if (_view == 'history') return _listView('历史记录', _history, true);
    if (_view == 'bookmarks') return _listView('我的书签', _bookmarks, false);
    return IndexedStack(
      index: _cur,
      children: [
        for (final t in _tabs) WebViewWidget(controller: t.controller),
      ],
    );
  }

  Widget _toolbar() {
    final tab = _tabs[_cur];
    return Container(
      color: const Color(0xFF141416),
      padding: const EdgeInsets.fromLTRB(4, 6, 4, 6),
      child: Row(
        children: [
          IconButton(
            icon: const Icon(Icons.arrow_back, color: Colors.white),
            onPressed: () async {
              if (await tab.controller.canGoBack()) tab.controller.goBack();
            },
          ),
          IconButton(
            icon: const Icon(Icons.arrow_forward, color: Colors.white70),
            onPressed: () async {
              if (await tab.controller.canGoForward()) {
                tab.controller.goForward();
              }
            },
          ),
          Expanded(
            child: Container(
              decoration: BoxDecoration(
                color: const Color(0xFF26262A),
                borderRadius: BorderRadius.circular(20),
              ),
              child: TextField(
                controller: _addr,
                style: const TextStyle(color: Colors.white, fontSize: 14),
                decoration: InputDecoration(
                  border: InputBorder.none,
                  hintText: '搜索或输入网址',
                  hintStyle: const TextStyle(color: Colors.white38),
                  prefixIcon: Icon(
                    tab.incognito ? Icons.visibility_off : Icons.search,
                    size: 18,
                    color: Colors.white54,
                  ),
                  contentPadding: const EdgeInsets.symmetric(vertical: 10),
                ),
                onSubmitted: (v) {
                  final u = _normalizeUrl(v);
                  tab.url = u;
                  tab.controller.loadRequest(Uri.parse(u));
                },
                onTap: () {
                  _addr.selection = TextSelection(
                    baseOffset: 0,
                    extentOffset: _addr.text.length,
                  );
                },
              ),
            ),
          ),
          IconButton(
            icon: Icon(
              _isBookmarked ? Icons.star : Icons.star_border,
              color: _isBookmarked ? Colors.amber : Colors.white,
            ),
            onPressed: _toggleBookmark,
          ),
          InkWell(
            borderRadius: BorderRadius.circular(8),
            onTap: () => setState(() => _view = 'tabs'),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                border: Border.all(color: Colors.white54),
                borderRadius: BorderRadius.circular(6),
              ),
              child: Text(
                '${_tabs.length}',
                style: const TextStyle(color: Colors.white, fontSize: 13),
              ),
            ),
          ),
          IconButton(
            icon: const Icon(Icons.more_vert, color: Colors.white),
            onPressed: _showMenu,
          ),
        ],
      ),
    );
  }

  Widget _subHeader(String title, {VoidCallback? onClear}) {
    return Container(
      color: const Color(0xFF141416),
      padding: const EdgeInsets.fromLTRB(4, 6, 8, 6),
      child: Row(
        children: [
          IconButton(
            icon: const Icon(Icons.arrow_back, color: Colors.white),
            onPressed: () => setState(() => _view = 'web'),
          ),
          Expanded(
            child: Text(
              title,
              style: const TextStyle(color: Colors.white, fontSize: 16),
            ),
          ),
          if (onClear != null)
            IconButton(
              icon: const Icon(Icons.delete_sweep, color: Colors.white70),
              onPressed: onClear,
            ),
        ],
      ),
    );
  }

  Widget _tabsView() {
    return Column(
      children: [
        _subHeader('标签页 (${_tabs.length})'),
        Expanded(
          child: ListView.builder(
            itemCount: _tabs.length,
            itemBuilder: (ctx, i) {
              final t = _tabs[i];
              final active = i == _cur;
              return ListTile(
                leading: CircleAvatar(
                  backgroundColor:
                      t.incognito ? const Color(0xFF3A3A40) : const Color(0xFF2B4A8F),
                  child: Icon(
                    t.incognito ? Icons.visibility_off : Icons.public,
                    size: 18,
                    color: Colors.white,
                  ),
                ),
                title: Text(
                  t.title.isEmpty ? _displayUrl(t.url) : t.title,
                  style: TextStyle(
                    color: active ? Colors.lightBlueAccent : Colors.white,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: Text(
                  _displayUrl(t.url),
                  style: const TextStyle(color: Colors.white54, fontSize: 12),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                trailing: IconButton(
                  icon: const Icon(Icons.close, color: Colors.white70),
                  onPressed: () => _closeTab(i),
                ),
                onTap: () => _switchTab(i),
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.add),
                  label: const Text('新建标签页'),
                  onPressed: () => _addTab('', incognito: false),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: OutlinedButton.icon(
                  icon: const Icon(Icons.visibility_off),
                  label: const Text('无痕标签页'),
                  onPressed: () => _addTab('', incognito: true),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _listView(String title, List<_Entry> items, bool isHistory) {
    return Column(
      children: [
        _subHeader(
          title,
          onClear: items.isEmpty
              ? null
              : () {
                  setState(() => items.clear());
                  _saveList(isHistory ? 'browser_history' : 'browser_bookmarks', items);
                },
        ),
        Expanded(
          child: items.isEmpty
              ? const Center(
                  child: Text('暂无内容', style: TextStyle(color: Colors.white38)),
                )
              : ListView.builder(
                  itemCount: items.length,
                  itemBuilder: (ctx, i) {
                    final e = items[i];
                    return ListTile(
                      leading: const Icon(Icons.public, color: Colors.white54),
                      title: Text(
                        e.title.isEmpty ? _displayUrl(e.url) : e.title,
                        style: const TextStyle(color: Colors.white),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      subtitle: Text(
                        _displayUrl(e.url),
                        style: const TextStyle(color: Colors.white54, fontSize: 12),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      trailing: isHistory
                          ? null
                          : IconButton(
                              icon: const Icon(Icons.delete_outline, color: Colors.white70),
                              onPressed: () {
                                setState(() => items.removeAt(i));
                                _saveList('browser_bookmarks', items);
                              },
                            ),
                      onTap: () => _openEntry(e),
                    );
                  },
                ),
        ),
      ],
    );
  }

  void _showMenu() {
    final tab = _tabs[_cur];
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF1C1C1F),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheet) => SafeArea(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                ListTile(
                  leading: const Icon(Icons.add, color: Colors.white),
                  title: const Text('新建标签页', style: TextStyle(color: Colors.white)),
                  onTap: () {
                    Navigator.pop(ctx);
                    _addTab('', incognito: false);
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.visibility_off, color: Colors.white),
                  title: const Text('新建无痕标签页', style: TextStyle(color: Colors.white)),
                  onTap: () {
                    Navigator.pop(ctx);
                    _addTab('', incognito: true);
                  },
                ),
                ListTile(
                  leading: Icon(
                    _isBookmarked ? Icons.star : Icons.star_border,
                    color: _isBookmarked ? Colors.amber : Colors.white,
                  ),
                  title: Text(
                    _isBookmarked ? '删除书签' : '添加书签',
                    style: const TextStyle(color: Colors.white),
                  ),
                  onTap: () {
                    Navigator.pop(ctx);
                    _toggleBookmark();
                  },
                ),
                SwitchListTile(
                  secondary: const Icon(Icons.desktop_windows, color: Colors.white),
                  title: const Text('电脑版网页', style: TextStyle(color: Colors.white)),
                  value: tab.desktopUa,
                  onChanged: (v) {
                    setSheet(() {});
                    tab.desktopUa = v;
                    tab.uaBusy = true;
                    final cur = tab.url.isEmpty ? 'https://www.bing.com' : tab.url;
                    tab.controller.loadRequest(
                      Uri.parse(cur),
                      headers: {'User-Agent': v ? _desktopUa : _mobileUa},
                    );
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.history, color: Colors.white),
                  title: const Text('历史记录', style: TextStyle(color: Colors.white)),
                  onTap: () {
                    Navigator.pop(ctx);
                    setState(() => _view = 'history');
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.bookmark, color: Colors.white),
                  title: const Text('我的书签', style: TextStyle(color: Colors.white)),
                  onTap: () {
                    Navigator.pop(ctx);
                    setState(() => _view = 'bookmarks');
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.refresh, color: Colors.white),
                  title: const Text('刷新', style: TextStyle(color: Colors.white)),
                  onTap: () {
                    Navigator.pop(ctx);
                    tab.controller.reload();
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.home, color: Colors.white),
                  title: const Text('回到豆包', style: TextStyle(color: Colors.white)),
                  onTap: () {
                    Navigator.pop(ctx);
                    Navigator.of(context).pop();
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
