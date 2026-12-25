import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/foundation.dart';
import 'package:image/image.dart' as img;

/// 内置照片压缩（纯 Dart，不依赖任何系统接口）：
/// Android 与 Windows 行为一致。image_picker 在 Windows 上会忽略压缩参数，
/// 所以统一在导入时压缩：按方向校正 → 长边不超过 [maxSide] → JPEG [quality]。
/// 解码失败（如 HEIC 等不支持的格式）时保留原图，不丢失用户照片。
const int kPhotoMaxSide = 1280;
const int kPhotoQuality = 80;

/// 超过此大小的已存照片才会在“存储整理”中重新压缩（约 300 KB）
const int kPhotoShrinkThreshold = 300 * 1024;

/// 在后台 isolate 中执行，避免大图解码时界面卡顿。
Future<Uint8List> compressPhoto(Uint8List raw) async {
  try {
    return await compute(_compressSync, raw);
  } catch (_) {
    return raw;
  }
}

Uint8List _compressSync(Uint8List raw) {
  final decoded = img.decodeImage(raw);
  if (decoded == null) return raw;
  var image = img.bakeOrientation(decoded);
  final longest = image.width > image.height ? image.width : image.height;
  if (longest > kPhotoMaxSide) {
    final scale = kPhotoMaxSide / longest;
    image = img.copyResize(
      image,
      width: math.max(1, (image.width * scale).round()),
      height: math.max(1, (image.height * scale).round()),
      interpolation: img.Interpolation.average,
    );
  }
  final out = Uint8List.fromList(img.encodeJpg(image, quality: kPhotoQuality));
  // 压缩后反而更大时（小图、已高度压缩的图）保留原图
  return out.length < raw.length ? out : raw;
}
