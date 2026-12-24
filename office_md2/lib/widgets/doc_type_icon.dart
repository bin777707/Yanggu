import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../models/office_document.dart';

/// Displays our redrawn Material Design 2 minimalist vector icons.
class DocTypeIcon extends StatelessWidget {
  final OfficeDocType type;
  final double size;

  const DocTypeIcon({
    super.key,
    required this.type,
    this.size = 40,
  });

  @override
  Widget build(BuildContext context) {
    return SvgPicture.asset(
      type.svgAsset,
      width: size,
      height: size,
    );
  }
}

class NamedOfficeIcon extends StatelessWidget {
  final String svgAsset;
  final double size;

  const NamedOfficeIcon({
    super.key,
    required this.svgAsset,
    this.size = 40,
  });

  @override
  Widget build(BuildContext context) {
    return SvgPicture.asset(
      svgAsset,
      width: size,
      height: size,
    );
  }
}
