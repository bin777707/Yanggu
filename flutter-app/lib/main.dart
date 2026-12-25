import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
/// 界面里点「隐藏浏览器入口」会经 MiniBridge 打开原生浏览器：
/// 真浏览器本体是开源的 Lightning Browser（MPL-2.0），CI 从源码构建后
/// 整包嵌入 assets/browser.apk，由 MainActivity 经 MethodChannel 安装/拉起。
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
  static const MethodChannel _browserChannel = MethodChannel('mini/browser');

  late final WebViewController _controller;
  int _loadPercent = 0;

  Future<void> _openNativeBrowser(String url) async {
    try {
      await _browserChannel.invokeMethod<void>('openBrowser', {'url': url});
    } catch (_) {}
  }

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
              _openNativeBrowser((m['url'] ?? '').toString());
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
