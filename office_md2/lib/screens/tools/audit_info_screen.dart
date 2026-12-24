import 'package:flutter/material.dart';
import '../../theme/app_theme.dart';

/// In-app transparency report summarizing everything stripped from legacy
/// `Office_Pro_11.4.1.12.apk` during the Flutter MD2 refactor.
class AuditInfoScreen extends StatelessWidget {
  const AuditInfoScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final removedItems = const [
      ('广告、推送与数据埋点', '468 个类', 'Push / InfoFlow / IntegralWalls / SnifferMonitorAd / KSOStat / 猎豹 dmc_config.json / GoogleAnalytics'),
      ('付费会员与 HTML 商城', '443 个类', 'Pay / Membership / OverseaPay / Activation / 付费模板与皮肤商城（Avalon + Zepto + Swiper 3.3）'),
      ('过期社交、语音与三方 SDK', '1,608 个类', 'QQ/微信/企业微信/微博/支付宝/淘宝/百度 TTS/讯飞语音/声网 RTC/华为 HiAI/Tapjoy/论坛'),
      ('废弃基础库', '1,540 个类', 'Android Support v4/v7/v13、Apache HttpClient、Paho MQTT、Scribe OAuth 1.0'),
      ('旧版内置字体与垃圾资源', '24.5 MB+', 'assets/custom/ 旧 TTF、assets/tapjoy/、assets/libwbsafeedit*、assets/template/html/'),
      ('32 位 ARMv7 动态库', '18 个 .so', 'libgetuiext2.so、libweibosdkcore.so、libKSOStatEncryption.so、libksobsdiff.so 等'),
      ('膨胀清单组件', '351 Activity', '合并为单一 Flutter MainActivity，剔除 REQUEST_INSTALL_PACKAGES 与 13 条旧 URL Scheme'),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('重构与精简说明')),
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
                      Image.asset('assets/icons/legacy_10x/icon.png', width: 48, height: 48),
                      const SizedBox(width: 14),
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Office MD2 v1.0.0',
                              style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                            ),
                            SizedBox(height: 2),
                            Text('基于 11.4.1.12 分析重构 · 图标源自 10.3.3'),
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
                      _MetricChip(label: 'v11.4.1.12', value: '18 DEX / 32位'),
                      _MetricChip(label: 'v18.25.2 新版', value: '16 DEX / 64位 arm64'),
                      _MetricChip(label: '已对接引擎', value: 'PreStartActivity2'),
                      _MetricChip(label: '新增功能', value: '扫描v3 / PDF / AI'),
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
              '已彻底剔除的历史包袱',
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
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(e.$3, style: Theme.of(context).textTheme.bodySmall?.copyWith(height: 1.4)),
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
