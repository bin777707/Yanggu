import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:path_provider/path_provider.dart';

import 'model.dart';

/// 默认协议优先级：Link 最先，其次 LocalSend，最后 LanChat。
const List<String> kDefaultProtocolOrder = [kProtoLink, kProtoLocalSend];

class LinkSettings {
  LinkSettings({
    required this.deviceId,
    required this.alias,
    required this.saveDir,
    this.nativeEnabled = true,
    this.lanchatEnabled = true,
    this.scanEnabled = true,
    this.localSendEnabled = true,
    this.keepHistory = true,
    this.retentionDays = 30,
    this.maxMessagesPerConv = 500,
    this.theme = 'teal',
    this.darkTheme = 'teal',
    this.themeMode = 'system',
    this.pureBlack = false,
    this.orientation = 'auto',
    this.sideBarOnRight = true, // 与书忆一致：横屏侧栏默认在右侧
    this.iconSync = true,
    this.winLandscape,
    this.winPortrait,
    this.winLastMode = 'portrait',
    List<String>? protocolOrder,
    this.vpnCompat = true,
    List<String>? extraSubnets,
    List<String>? savedPeers,
    Map<String, String>? preferredProtocols,
    this.bleEnabled = false,
    this.closeToTray = true,
    this.launchAtLogin = false,
    this.startMinimized = false,
  })  : protocolOrder = List<String>.from(protocolOrder ?? kDefaultProtocolOrder),
        extraSubnets = List<String>.from(extraSubnets ?? const []),
        savedPeers = List<String>.from(savedPeers ?? const []),
        preferredProtocols = Map<String, String>.from(preferredProtocols ?? const {});

  /// 设备 ID：同时用于两种协议，只生成一次并持久化。
  final String deviceId;
  String alias;
  String saveDir;

  /// 引擎 A：Link 原生（组播 + HTTP）。
  bool nativeEnabled;

  /// 引擎 B：LanChat 兼容（广播 + TCP）。
  bool lanchatEnabled;

  /// 引擎 C：子网探测兜底。
  bool scanEnabled;

  /// 引擎 D：LocalSend v2 兼容（仅传输文件）。
  bool localSendEnabled;

  /// 是否在本机保存聊天与传输记录。
  bool keepHistory;

  /// 历史保留天数，0 表示永久保留。
  int retentionDays;

  /// 每个会话最多保留的消息条数。
  int maxMessagesPerConv;

  /// 配色 id（见 theme.dart）。
  String theme;

  /// 深色模式下使用的配色（与浅色模式的 theme 分开选择）。
  String darkTheme;

  /// 明暗模式：system / light / dark。
  String themeMode;

  /// 深色模式下使用纯黑背景（适合 AMOLED 屏幕）。
  bool pureBlack;

  /// 屏幕方向：auto（跟随设备）/ landscape（横屏）/ portrait（竖屏）。
  String orientation;

  /// 横屏时侧栏是否放在右侧。
  bool sideBarOnRight;

  /// 桌面图标是否随配色切换（仅 Android）。
  bool iconSync;

  /// 电脑版窗口记忆：横屏、竖屏各自的 [x, y, 宽, 高]；未记录过为 null（使用默认比例）。
  List<int>? winLandscape;
  List<int>? winPortrait;

  /// 上次使用的窗口方向：landscape / portrait（屏幕方向为自动时用它决定启动窗口）。
  String winLastMode;

  /// 同一设备有多个连接方式时的优先顺序（从前到后）。
  List<String> protocolOrder;

  /// 虚拟局域网 / VPN 兼容：在 ZeroTier、Tailscale、WireGuard 等虚拟网卡上也扫描。
  bool vpnCompat;

  /// 额外需要扫描的网段，格式 a.b.c.d/nn。
  List<String> extraSubnets;

  /// 常用地址（ip 或 ip:端口），每次探测时直接检查。
  List<String> savedPeers;

  /// 每个 IP 上次选择的协议（同一台机器的协议偏好），重启后保留。
  Map<String, String> preferredProtocols;

  /// 蓝牙 BLE 近场发现（仅 Android）：广播本机地址，并接收附近设备的广播。
  bool bleEnabled;

  /// 电脑版：关闭窗口时最小化到托盘，程序继续运行以接收连接。
  bool closeToTray;

  /// 电脑版：开机自启（启动后直接进入托盘）。
  bool launchAtLogin;

  /// 电脑版：启动时最小化到任务栏（手动打开时生效）。
  bool startMinimized;

  Map<String, dynamic> toJson() => {
        'deviceId': deviceId,
        'alias': alias,
        'saveDir': saveDir,
        'nativeEnabled': nativeEnabled,
        'lanchatEnabled': lanchatEnabled,
        'scanEnabled': scanEnabled,
        'localSendEnabled': localSendEnabled,
        'keepHistory': keepHistory,
        'retentionDays': retentionDays,
        'maxMessagesPerConv': maxMessagesPerConv,
        'theme': theme,
        'darkTheme': darkTheme,
        'themeMode': themeMode,
        'pureBlack': pureBlack,
        'orientation': orientation,
        'sideBarOnRight': sideBarOnRight,
        'iconSync': iconSync,
        'winLandscape': winLandscape,
        'winPortrait': winPortrait,
        'winLastMode': winLastMode,
        'protocolOrder': protocolOrder,
        'vpnCompat': vpnCompat,
        'extraSubnets': extraSubnets,
        'savedPeers': savedPeers,
        'preferredProtocols': preferredProtocols,
        'bleEnabled': bleEnabled,
        'closeToTray': closeToTray,
        'launchAtLogin': launchAtLogin,
        'startMinimized': startMinimized,
      };

  static LinkSettings fromJson(Map<String, dynamic> j, LinkSettings fallback) {
    return LinkSettings(
      deviceId: j['deviceId'] as String? ?? fallback.deviceId,
      alias: j['alias'] as String? ?? fallback.alias,
      saveDir: j['saveDir'] as String? ?? fallback.saveDir,
      nativeEnabled: j['nativeEnabled'] as bool? ?? fallback.nativeEnabled,
      lanchatEnabled: j['lanchatEnabled'] as bool? ?? fallback.lanchatEnabled,
      scanEnabled: j['scanEnabled'] as bool? ?? fallback.scanEnabled,
      localSendEnabled: j['localSendEnabled'] as bool? ?? fallback.localSendEnabled,
      keepHistory: j['keepHistory'] as bool? ?? fallback.keepHistory,
      retentionDays: j['retentionDays'] as int? ?? fallback.retentionDays,
      maxMessagesPerConv: j['maxMessagesPerConv'] as int? ?? fallback.maxMessagesPerConv,
      theme: j['theme'] as String? ?? fallback.theme,
      darkTheme: j['darkTheme'] as String? ?? j['theme'] as String? ?? fallback.darkTheme,
      themeMode: j['themeMode'] as String? ?? fallback.themeMode,
      pureBlack: j['pureBlack'] as bool? ?? fallback.pureBlack,
      orientation: j['orientation'] as String? ?? fallback.orientation,
      sideBarOnRight: j['sideBarOnRight'] as bool? ?? fallback.sideBarOnRight,
      iconSync: j['iconSync'] as bool? ?? fallback.iconSync,
      winLandscape: _rectOf(j['winLandscape']),
      winPortrait: _rectOf(j['winPortrait']),
      winLastMode: j['winLastMode'] == 'landscape' ? 'landscape' : 'portrait',
      protocolOrder: _normOrder(_strList(j['protocolOrder'])) ?? fallback.protocolOrder,
      vpnCompat: j['vpnCompat'] as bool? ?? fallback.vpnCompat,
      extraSubnets: _strList(j['extraSubnets']) ?? fallback.extraSubnets,
      savedPeers: _strList(j['savedPeers']) ?? fallback.savedPeers,
      preferredProtocols: _strMap(j['preferredProtocols']) ?? fallback.preferredProtocols,
      bleEnabled: j['bleEnabled'] as bool? ?? fallback.bleEnabled,
      closeToTray: j['closeToTray'] as bool? ?? fallback.closeToTray,
      launchAtLogin: j['launchAtLogin'] as bool? ?? fallback.launchAtLogin,
      startMinimized: j['startMinimized'] as bool? ?? fallback.startMinimized,
    );
  }

  /// 规范化协议优先级：LanChat 已并入 Link，旧配置中的 lanchat 折叠为 link；去重；补齐缺失的协议。
  static List<String>? _normOrder(List<String>? v) {
    if (v == null) return null;
    final out = <String>[];
    for (final p in v) {
      final q = p == kProtoLanChat ? kProtoLink : p;
      if ((q == kProtoLink || q == kProtoLocalSend) && !out.contains(q)) out.add(q);
    }
    for (final d in kDefaultProtocolOrder) {
      if (!out.contains(d)) out.add(d);
    }
    return out;
  }

  static List<String>? _strList(Object? v) =>
      v is List ? v.whereType<String>().toList() : null;

  static Map<String, String>? _strMap(Object? v) => v is Map
      ? {for (final e in v.entries) if (e.key is String && e.value is String) e.key as String: e.value as String}
      : null;

}

class LinkSettingsStore {
  LinkSettingsStore(this.file);

  final File file;

  static Future<LinkSettingsStore> open() async {
    final dir = await getApplicationSupportDirectory();
    await dir.create(recursive: true);
    return LinkSettingsStore(File('${dir.path}${Platform.pathSeparator}link_settings.json'));
  }

  static Future<String> defaultSaveDir() async {
    final sep = Platform.pathSeparator;
    if (Platform.isAndroid) {
      // 优先保存到公共下载目录，文件管理器可直接看到；不可写时退回应用外部目录。
      const publicDir = '/storage/emulated/0/Download/Link';
      try {
        await Directory(publicDir).create(recursive: true);
        final probe = File('$publicDir${sep}.write_test');
        await probe.writeAsString('ok');
        await probe.delete();
        return publicDir;
      } catch (_) {
        // 无权限写入公共目录，使用应用外部目录。
      }
      final ext = await getExternalStorageDirectory();
      final base = ext?.path ?? (await getApplicationDocumentsDirectory()).path;
      return '$base${sep}Link';
    }
    final downloads = await getDownloadsDirectory();
    final base = downloads?.path ?? (await getApplicationDocumentsDirectory()).path;
    return '$base${sep}Link';
  }

  static const _aliasAdjectives = [
    'Swift', 'Quiet', 'Bright', 'Calm', 'Brave', 'Clever', 'Gentle', 'Lucky',
    'Mellow', 'Nimble', 'Sunny', 'Misty', 'Rapid', 'Lively', 'Amber', 'Crisp',
  ];
  static const _aliasNouns = [
    'Falcon', 'Maple', 'River', 'Comet', 'Otter', 'Pine', 'Harbor', 'Meadow',
    'Lark', 'Fox', 'Cedar', 'Willow', 'Ember', 'Orbit', 'Heron', 'Summit',
  ];

  /// 新安装时的默认设备名：随机英文名（如 Swift Falcon），不暴露主机名。
  static String _defaultAlias() {
    final rnd = Random();
    final adj = _aliasAdjectives[rnd.nextInt(_aliasAdjectives.length)];
    final noun = _aliasNouns[rnd.nextInt(_aliasNouns.length)];
    return '$adj $noun';
  }

  Future<LinkSettings> load() async {
    final fallback = LinkSettings(
      deviceId: randomId(8),
      alias: _defaultAlias(),
      saveDir: await defaultSaveDir(),
    );
    try {
      if (await file.exists()) {
        final j = jsonDecode(await file.readAsString()) as Map<String, dynamic>;
        final loaded = LinkSettings.fromJson(j, fallback);
        // 旧版本把接收目录放在应用私有目录（Android/data 下），迁移到公共下载目录。
        if (Platform.isAndroid && loaded.saveDir.contains('/Android/data/')) {
          loaded.saveDir = fallback.saveDir;
        }
        await save(loaded);
        return loaded;
      }
    } catch (_) {
      // 配置损坏时回退到默认值。
    }
    await save(fallback);
    return fallback;
  }

  Future<void> save(LinkSettings s) async {
    try {
      await file.writeAsString(const JsonEncoder.withIndent('  ').convert(s.toJson()));
    } catch (_) {}
  }

  static String get deviceTypeLabel => Platform.isAndroid || Platform.isIOS ? 'phone' : 'desktop';
}

List<int>? _rectOf(Object? v) {
  if (v is! List || v.length != 4) return null;
  return [for (final e in v) (e as num).toInt()];
}
