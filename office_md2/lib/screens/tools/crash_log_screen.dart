import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../../services/crash_logger.dart';
import '../../theme/app_theme.dart';

/// Built-in diagnostic & crash report viewer with one-tap Copy Log.
class CrashLogScreen extends StatefulWidget {
  final bool autoFromCrash;

  const CrashLogScreen({super.key, this.autoFromCrash = false});

  @override
  State<CrashLogScreen> createState() => _CrashLogScreenState();
}

class _CrashLogScreenState extends State<CrashLogScreen> {
  String _report = '正在加载诊断日志...';

  @override
  void initState() {
    super.initState();
    if (widget.autoFromCrash) {
      AppCrashLogger.clearPending();
    }
    _load();
  }

  Future<void> _load() async {
    final text = await AppCrashLogger.readFullReport();
    if (mounted) setState(() => _report = text);
  }

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: _report));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('已复制完整 Log（${_report.length} 字符）')),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.autoFromCrash ? '检测到异常崩溃' : '崩溃检查与诊断日志'),
        actions: [
          IconButton(
            tooltip: '刷新',
            icon: const Icon(Icons.refresh),
            onPressed: _load,
          ),
          IconButton(
            tooltip: '清空',
            icon: const Icon(Icons.delete_outline),
            onPressed: () async {
              await AppCrashLogger.clearAll();
              await _load();
            },
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
            child: Row(
              children: [
                Expanded(
                  child: ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.brandPrimary,
                      foregroundColor: Colors.white,
                    ),
                    icon: const Icon(Icons.copy, size: 18),
                    label: const Text('一键复制 Log'),
                    onPressed: _copy,
                  ),
                ),
                const SizedBox(width: 10),
                OutlinedButton.icon(
                  icon: const Icon(Icons.share_outlined, size: 18),
                  label: const Text('分享'),
                  onPressed: () => Share.share(_report, subject: 'Office 诊断日志'),
                ),
              ],
            ),
          ),
          Expanded(
            child: Container(
              margin: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFF1A1C1E),
                borderRadius: BorderRadius.circular(8),
              ),
              child: SingleChildScrollView(
                child: SelectableText(
                  _report,
                  style: const TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 11.5,
                    height: 1.4,
                    color: Color(0xFFE8EAED),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
