import 'package:flutter/material.dart';
import '../../theme/app_theme.dart';

/// In-app transparency report documenting binary analysis of both uploaded archives:
/// - Office Pro v11.4.1.12 (com.kingsoft.moffice_pro, 32-bit armeabi-v7a)
/// - WPS Office v18.25.2 (cn.wps.moffice_eng, 64-bit arm64-v8a + armeabi-v7a)
/// plus the complete removal of the temporary crippled MD2 lightweight editors.
class AuditInfoScreen extends StatelessWidget {
  const AuditInfoScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final removedItems = const [
      (
        '已彻底删除内置轻量编辑器',
        '8 个文件 / 5 个依赖',
        '移除全部残缺的 Writer/Sheet/Slides/PDF/Scan 页面及 ooxml_parser/spreadsheet_data/slide_deck，'
            '并卸载 archive / csv / pdf / printing / xml 依赖；所有文档 100% 直连原版引擎。',
      ),
      (
        'v18.25.2 二进制规模实测',
        '17 DEX / 157,178 类',
        '共 134.81 MB 字节码 + 46 个原生 C++ .so（76.00 MB，含 libkwopdf.so 20.98 MB、libkmp_sdk.so 8.23 MB、libopencv_world.so 8.06 MB）。'
            '其中 94,164 个类已被 R8 扁平化混淆到默认包名，且无 .java/.kt/.cpp 源码，无法直接逆向重编为 Flutter 源码。',
      ),
      (
        'v18.25.2 仍携带的广告与埋点',
        '9,000+ 广告类',
        'audience_network.dex (3.29 MB)、com.facebook.ads (2,498)、com.bytedance.sdk (2,189)、'
            'com.applovin (2,186)、com.unity3d.services (735)、libapminsight*.so、libnms.so。',
      ),
      (
        '旧版 v11.4.1.12 精简对照',
        '18 DEX / 32 位',
        '仅含 32 位 armeabi-v7a 动态库（18 个 .so），推送/积分墙/商城/废弃 Support 库占比极高；'
            '保留其 PreStartActivity2 兼容作为旧机回退引擎。',
      ),
      (
        '已对接的 v18.25.2 导出能力',
        '22 个实测入口',
        '全部从 office-oth/AndroidManifest.xml 解析确认 android:exported="true"：'
            'NewDocAction、NewScanActivity、ScanQrCodeAction、StartPDFHomeActivity、'
            'pdf_edit / pdf2word / pdf_sign / pdf_fill_form / pdf_chat / doc_summary / '
            'doc_ai_spellcheck / img_ai_extract / img_translate / doc2pdf / doc2pic / doc2longpic / img2pdf。',
      ),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('逆向分析与引擎架构')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Image.asset('assets/icons/app_icon_192.png', width: 48, height: 48),
                      const SizedBox(width: 14),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Office MD2 · 纯净原版引擎壳',
                              style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                            ),
                            SizedBox(height: 2),
                            Text('无残缺轻编辑 · 100% 调用原版引擎'),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: const [
                      _MetricChip(label: '主引擎 v18.25.2', value: '64位 arm64-v8a'),
                      _MetricChip(label: '原生库体积', value: '46 个 .so / 76MB'),
                      _MetricChip(label: '导出工具', value: '22 个真实入口'),
                      _MetricChip(label: '内置假引擎', value: '已彻底删除'),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 8),
            child: Text(
              '真实二进制审计与改造结论',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    color: AppColors.brandPrimary,
                    fontWeight: FontWeight.w700,
                  ),
            ),
          ),
          ...removedItems.map(
            (e) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(e.$1, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14.5)),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: AppColors.brandPrimarySoft,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Text(
                              e.$2,
                              style: const TextStyle(
                                color: AppColors.brandPrimary,
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(e.$3, style: Theme.of(context).textTheme.bodySmall?.copyWith(height: 1.45)),
                    ],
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

class _MetricChip extends StatelessWidget {
  final String label;
  final String value;

  const _MetricChip({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: Theme.of(context).scaffoldBackgroundColor,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: Theme.of(context).dividerColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 10.5)),
          const SizedBox(height: 2),
          Text(value, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }
}
