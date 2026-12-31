import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';

/// 加密封装：AES-256-GCM，密钥由 PBKDF2-HMAC-SHA256 从密码派生。
///
/// 备份文件（.syb）格式：
///   magic "SYBK"(4) | 版本 1(1) | 类型(1: 1=压缩包 2=JSON) | salt(16) | nonce(12) | mac(16) | 密文
const List<int> _magic = [0x53, 0x59, 0x42, 0x4B];
const int _iterations = 100000;
const int _kindZip = 1;
const int _kindJson = 2;

final AesGcm _aes = AesGcm.with256bits();

Uint8List randomBytes(int n) {
  final r = Random.secure();
  return Uint8List.fromList(List<int>.generate(n, (_) => r.nextInt(256)));
}

Future<SecretKey> deriveKey(String password, List<int> salt) {
  final pbkdf2 = Pbkdf2(macAlgorithm: Hmac.sha256(), iterations: _iterations, bits: 256);
  return pbkdf2.deriveKeyFromPassword(password: password, nonce: salt);
}

bool isSealed(Uint8List b) {
  if (b.length < 51) return false;
  for (var i = 0; i < 4; i++) {
    if (b[i] != _magic[i]) return false;
  }
  return true;
}

/// 加密整个备份包（压缩包或 JSON）
Future<Uint8List> sealPackage(Uint8List plain, String password, {required int kind}) async {
  final salt = randomBytes(16);
  final key = await deriveKey(password, salt);
  final nonce = randomBytes(12);
  final box = await _aes.encrypt(plain, secretKey: key, nonce: nonce);
  final out = BytesBuilder()
    ..add(_magic)
    ..addByte(1)
    ..addByte(kind)
    ..add(salt)
    ..add(nonce)
    ..add(box.mac.bytes)
    ..add(box.cipherText);
  return out.toBytes();
}

class OpenedPackage {
  OpenedPackage(this.kind, this.plain);
  final int kind;
  final Uint8List plain;
}

/// 解开备份包；密码错误或文件被改动时抛出 FormatException
Future<OpenedPackage> openPackage(Uint8List data, String password) async {
  if (!isSealed(data)) throw const FormatException('不是加密的书忆备份');
  final kind = data[5];
  final salt = data.sublist(6, 22);
  final nonce = data.sublist(22, 34);
  final mac = data.sublist(34, 50);
  final cipher = data.sublist(50);
  final key = await deriveKey(password, salt);
  try {
    final plain = await _aes.decrypt(SecretBox(cipher, nonce: nonce, mac: Mac(mac)), secretKey: key);
    return OpenedPackage(kind, Uint8List.fromList(plain));
  } on SecretBoxAuthenticationError {
    throw const FormatException('密码错误，或备份文件已损坏');
  }
}

bool isZipKind(int kind) => kind == _kindZip;
bool isJsonKind(int kind) => kind == _kindJson;

// ---------- 树洞：单条正文加密（密钥只在解锁期间驻留内存） ----------

const String _verifyText = 'shuyi-treehole-ok';

Future<String> encryptText(SecretKey key, String text) async {
  final nonce = randomBytes(12);
  final box = await _aes.encrypt(utf8.encode(text), secretKey: key, nonce: nonce);
  return base64Encode([...nonce, ...box.mac.bytes, ...box.cipherText]);
}

/// 解密失败（密码不对）时返回 null
Future<String?> decryptText(SecretKey key, String b64) async {
  try {
    final b = base64Decode(b64);
    final nonce = b.sublist(0, 12);
    final mac = b.sublist(12, 28);
    final cipher = b.sublist(28);
    final plain = await _aes.decrypt(SecretBox(cipher, nonce: nonce, mac: Mac(mac)), secretKey: key);
    return utf8.decode(plain);
  } catch (_) {
    return null;
  }
}

Future<String> makeVerifier(SecretKey key) => encryptText(key, _verifyText);

Future<bool> verifyKey(SecretKey key, String verifier) async {
  if (verifier.isEmpty) return false;
  return (await decryptText(key, verifier)) == _verifyText;
}
