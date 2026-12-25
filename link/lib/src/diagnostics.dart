import 'dart:io';

import 'engine.dart';
import 'model.dart';
import 'probe.dart';
import 'net_utils.dart';

class DiagItem {
  const DiagItem(this.title, this.ok, this.detail);

  final String title;

  /// null 表示仅提示信息。
  final bool? ok;
  final String detail;
}

/// 连通性诊断：帮助用户判断“发现不到对方”到底卡在哪一步。
Future<List<DiagItem>> runDiagnostics({
  required List<LinkEngine> engines,
  required List<String> localIps,
  required bool scanEnabled,
}) async {
  final items = <DiagItem>[];

  items.add(DiagItem(
    '本机 IPv4 地址',
    localIps.isNotEmpty,
    localIps.isEmpty ? '未检测到局域网地址，请确认已连接 Wi-Fi 或有线网络' : localIps.join('  '),
  ));

  try {
    final s = await RawDatagramSocket.bind(InternetAddress.anyIPv4, 0);
    s.joinMulticast(InternetAddress(kLinkMulticast));
    s.close();
    items.add(DiagItem('组播加入', true, '系统允许加入 $kLinkMulticast'));
  } catch (e) {
    items.add(DiagItem('组播加入', false, '失败：$e。Android 请确认已连上 Wi-Fi，且未被系统限制后台网络'));
  }

  try {
    final s = await RawDatagramSocket.bind(InternetAddress.anyIPv4, 0);
    s.broadcastEnabled = true;
    s.send([0], InternetAddress('255.255.255.255'), 9);
    s.close();
    items.add(const DiagItem('广播发送', true, '系统允许发送 UDP 广播'));
  } catch (e) {
    items.add(DiagItem('广播发送', false, '失败：$e'));
  }

  for (final engine in engines) {
    final last = engine.status.isEmpty ? '' : engine.status.last;
    items.add(DiagItem(
      engine.label,
      engine.running,
      engine.running ? (last.isEmpty ? '运行中' : last) : '未运行 ${last.isEmpty ? '' : '· $last'}',
    ));
  }

  if (localIps.isNotEmpty) {
    final self = await ProbeTools.probeLink(localIps.first, timeout: const Duration(seconds: 1));
    items.add(DiagItem(
      '本机 HTTP 自检',
      self != null,
      self != null
          ? '可通过 ${localIps.first}:$kLinkPort 访问'
          : '无法访问本机 ${localIps.first}:$kLinkPort（可能被防火墙拦截，或 Link 引擎未运行）',
    ));
  }

  final prefixes = localIps.map(subnetPrefix).whereType<String>().toSet();
  items.add(DiagItem(
    '子网探测（引擎 C）',
    scanEnabled,
    scanEnabled
        ? '将探测 ${prefixes.map((p) => '$p.0/24').join('、')}'
        : '已关闭，可在设置中开启',
  ));

  items.add(const DiagItem(
    '仍然看不到对方？',
    null,
    '1) 两台设备连接同一个 Wi-Fi，且访客网络未开启“AP 隔离”；'
        '2) 允许 Link 通过 Windows 防火墙 / Android 网络权限；'
        '3) 在“设置 → 手动连接”输入对方 IP；'
        '4) 实在不行，用一台手机开热点，让另一台连接它。',
  ));

  return items;
}
