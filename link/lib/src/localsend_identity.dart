import 'dart:convert';
import 'dart:io';
import 'dart:isolate';
import 'dart:math';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';

/// LocalSend 兼容的 TLS 身份：首次运行生成一次自签名 RSA-2048 证书，之后复用。
///
/// 背景：LocalSend 的 https 端口要求对端出示客户端证书（否则握手报
/// TLSV1_ALERT_CERTIFICATE_REQUIRED），所以 Link 发送文件时必须带上这张证书。
/// 这里用纯 Dart（BigInt + SHA-256 签名）实现，不引入额外的加密依赖。
class LsTlsIdentity {
  const LsTlsIdentity({required this.certPem, required this.keyPem, required this.fingerprint});

  final String certPem;
  final String keyPem;

  /// 证书 DER 的 SHA-256（十六进制），作为 LocalSend 的 fingerprint。
  final String fingerprint;

  SecurityContext toContext() => SecurityContext()
    ..useCertificateChainBytes(utf8.encode(certPem))
    ..usePrivateKeyBytes(utf8.encode(keyPem));
}

LsTlsIdentity? _cachedIdentity;

/// 已加载的证书指纹（尚未加载时为 null）。用于同步的自身识别。
String? get cachedLsFingerprint => _cachedIdentity?.fingerprint;

/// 读取或生成本机的 LocalSend 证书。生成过程在后台 isolate 中进行，不阻塞界面。
Future<LsTlsIdentity> loadLsTlsIdentity() async {
  final cached = _cachedIdentity;
  if (cached != null) return cached;
  final dir = await getApplicationSupportDirectory();
  final certFile = File('${dir.path}/ls_client_cert.pem');
  final keyFile = File('${dir.path}/ls_client_key.pem');
  String certPem;
  String keyPem;
  if (await certFile.exists() && await keyFile.exists()) {
    certPem = await certFile.readAsString();
    keyPem = await keyFile.readAsString();
  } else {
    final pair = await Isolate.run(_generateLsIdentity);
    certPem = pair[0];
    keyPem = pair[1];
    await dir.create(recursive: true);
    await certFile.writeAsString(certPem);
    await keyFile.writeAsString(keyPem);
  }
  final identity = LsTlsIdentity(
    certPem: certPem,
    keyPem: keyPem,
    fingerprint: sha256.convert(_derFromPem(certPem)).toString(),
  );
  _cachedIdentity = identity;
  return identity;
}

// ------------------------------------------------------------ 生成（在 isolate 中运行）

/// 返回 [证书 PEM, 私钥 PEM]。
List<String> _generateLsIdentity() {
  final rnd = Random.secure();
  final e = BigInt.from(65537);
  var p = BigInt.zero;
  var q = BigInt.zero;
  var n = BigInt.zero;
  var d = BigInt.zero;
  while (true) {
    p = _randomPrime(1024, rnd);
    q = _randomPrime(1024, rnd);
    if (p == q) continue;
    n = p * q;
    final phi = (p - BigInt.one) * (q - BigInt.one);
    if (e.gcd(phi) != BigInt.one) continue;
    d = e.modInverse(phi);
    break;
  }

  final now = DateTime.now().toUtc();
  final serial = _bigFromBytes(List<int>.generate(8, (_) => rnd.nextInt(256)));
  final rsaPublic = _seq([_int(n), _int(e)]);
  final spki = _seq([
    _seq([_oid(_oidRsaEncryption), _null()]),
    _bitString(rsaPublic),
  ]);
  final name = _name('Link');
  final tbs = _seq([
    _tlv(0xa0, _int(BigInt.two)), // version v3
    _int(serial),
    _sigAlg,
    name,
    _seq([
      _utcTime(now.subtract(const Duration(days: 1))),
      _utcTime(now.add(const Duration(days: 365 * 20))),
    ]),
    name,
    spki,
  ]);

  // PKCS#1 v1.5 + SHA-256 签名。
  final k = (n.bitLength + 7) ~/ 8;
  final digest = sha256.convert(tbs).bytes;
  final digestInfo = [..._sha256DigestInfoPrefix, ...digest];
  final em = Uint8List(k);
  em[0] = 0x00;
  em[1] = 0x01;
  final padEnd = k - digestInfo.length - 1;
  for (var i = 2; i < padEnd; i++) {
    em[i] = 0xff;
  }
  em[padEnd] = 0x00;
  em.setRange(padEnd + 1, k, digestInfo);
  final signature = _bytesOf(_bigFromBytes(em).modPow(d, n), k);

  final cert = _seq([tbs, _sigAlg, _bitString(signature)]);

  final pkcs1 = _seq([
    _int(BigInt.zero),
    _int(n),
    _int(e),
    _int(d),
    _int(p),
    _int(q),
    _int(d % (p - BigInt.one)),
    _int(d % (q - BigInt.one)),
    _int(q.modInverse(p)),
  ]);

  return [
    _pem('CERTIFICATE', cert),
    _pem('RSA PRIVATE KEY', pkcs1),
  ];
}

// ------------------------------------------------------------ 素数

const List<int> _oidRsaEncryption = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01];
const List<int> _oidSha256WithRsa = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b];
const List<int> _oidCommonName = [0x55, 0x04, 0x03];
const List<int> _sha256DigestInfoPrefix = [
  0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20,
];

final List<int> _smallPrimes = [
  for (var i = 2; i < 400; i++)
    if ([for (var j = 2; j * j <= i; j++) j].every((j) => i % j != 0)) i,
];

BigInt _randomPrime(int bits, Random rnd) {
  while (true) {
    var c = _bigFromBytes(List<int>.generate(bits ~/ 8, (_) => rnd.nextInt(256)));
    c |= BigInt.one << (bits - 1);
    c |= BigInt.one;
    if (_isProbablePrime(c, rnd)) return c;
  }
}

bool _isProbablePrime(BigInt n, Random rnd) {
  if (n < BigInt.two) return false;
  for (final sp in _smallPrimes) {
    final spb = BigInt.from(sp);
    if (n == spb) return true;
    if (n % spb == BigInt.zero) return false;
  }
  final nMinus1 = n - BigInt.one;
  var d = nMinus1;
  var r = 0;
  while (d.isEven) {
    d >>= 1;
    r++;
  }
  final range = n - BigInt.from(3);
  for (var round = 0; round < 20; round++) {
    final bytes = List<int>.generate(n.bitLength ~/ 8 + 1, (_) => rnd.nextInt(256));
    final a = _bigFromBytes(bytes) % range + BigInt.two;
    var x = a.modPow(d, n);
    if (x == BigInt.one || x == nMinus1) continue;
    var composite = true;
    for (var j = 1; j < r; j++) {
      x = x.modPow(BigInt.two, n);
      if (x == nMinus1) {
        composite = false;
        break;
      }
    }
    if (composite) return false;
  }
  return true;
}

// ------------------------------------------------------------ DER / PEM 编码

BigInt _bigFromBytes(List<int> bytes) {
  var r = BigInt.zero;
  for (final b in bytes) {
    r = (r << 8) | BigInt.from(b);
  }
  return r;
}

List<int> _bytesOf(BigInt v, int length) {
  final out = <int>[];
  var x = v;
  while (x > BigInt.zero) {
    out.insert(0, (x & BigInt.from(0xff)).toInt());
    x >>= 8;
  }
  while (out.length < length) {
    out.insert(0, 0);
  }
  return out;
}

List<int> _lengthBytes(int n) {
  if (n < 0x80) return [n];
  final bytes = <int>[];
  var x = n;
  while (x > 0) {
    bytes.insert(0, x & 0xff);
    x >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

List<int> _tlv(int tag, List<int> content) => [tag, ..._lengthBytes(content.length), ...content];

List<int> _seq(List<List<int>> items) => _tlv(0x30, [for (final item in items) ...item]);

List<int> _int(BigInt v) {
  var bytes = _bytesOf(v, 0);
  if (bytes.isEmpty) bytes = [0];
  if ((bytes[0] & 0x80) != 0) bytes = [0, ...bytes];
  return _tlv(0x02, bytes);
}

List<int> _bitString(List<int> content) => _tlv(0x03, [0x00, ...content]);

List<int> _null() => const [0x05, 0x00];

List<int> _oid(List<int> content) => _tlv(0x06, content);

List<int> _name(String commonName) => _seq([
      _tlv(0x31, _seq([_oid(_oidCommonName), _tlv(0x0c, utf8.encode(commonName))])),
    ]);

List<int> _utcTime(DateTime t) {
  String two(int v) => v.toString().padLeft(2, '0');
  final s = '${two(t.year % 100)}${two(t.month)}${two(t.day)}${two(t.hour)}${two(t.minute)}${two(t.second)}Z';
  return _tlv(0x17, ascii.encode(s));
}

List<int> get _sigAlg => _seq([_oid(_oidSha256WithRsa), _null()]);

String _pem(String label, List<int> der) {
  final b64 = base64.encode(der);
  final lines = <String>[];
  for (var i = 0; i < b64.length; i += 64) {
    lines.add(b64.substring(i, min(i + 64, b64.length)));
  }
  return '-----BEGIN $label-----\n${lines.join('\n')}\n-----END $label-----\n';
}

Uint8List _derFromPem(String pem) {
  final body = const LineSplitter()
      .convert(pem)
      .where((line) => line.isNotEmpty && !line.startsWith('-----'))
      .join();
  return base64.decode(body);
}
