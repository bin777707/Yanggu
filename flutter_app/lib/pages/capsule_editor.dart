import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../models.dart';
import '../store.dart';
import '../theme.dart';
import '../widgets.dart';

/// 封存一封胶囊：可写文字、选择开启日期、附加图片。开启前内容与图片都不显示。
class CapsuleEditorPage extends StatefulWidget {
  const CapsuleEditorPage({super.key, required this.store, required this.changed});

  final Store store;
  final VoidCallback changed;

  @override
  State<CapsuleEditorPage> createState() => _CapsuleEditorPageState();
}

class _CapsuleEditorPageState extends State<CapsuleEditorPage> {
  final TextEditingController content = TextEditingController();
  DateTime unlock = DateTime.now().add(const Duration(days: 365));
  final List<String> images = [];

  Future<void> _pickDate() async {
    final today = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: unlock.isBefore(today) ? today.add(const Duration(days: 1)) : unlock,
      firstDate: today,
      lastDate: DateTime(today.year + 100),
      builder: (ctx, child) => Theme(
        data: Theme.of(ctx).copyWith(colorScheme: ColorScheme.light(primary: pal.primary, onPrimary: Colors.white, surface: pal.card)),
        child: child!,
      ),
    );
    if (picked != null) setState(() => unlock = picked);
  }

  Future<void> _addImages() async {
    final picked = await ImagePicker().pickMultiImage(imageQuality: 85, maxWidth: 1600, maxHeight: 1600);
    if (picked.isEmpty) return;
    for (final x in picked) {
      images.add(await widget.store.importImage(x.path));
    }
    await widget.store.purgeTemp();
    if (mounted) setState(() {});
  }

  void _seal() {
    final text = content.text.trim();
    if (text.isEmpty && images.isEmpty) {
      toast(context, '写一句话或放一张照片再封存吧');
      return;
    }
    widget.store.data.capsules.insert(
      0,
      Capsule(
        id: DateTime.now().millisecondsSinceEpoch.toString(),
        content: text,
        createdAt: DateTime.now().millisecondsSinceEpoch,
        unlockAt: dayKey(unlock),
        images: List<String>.from(images),
      ),
    );
    widget.changed();
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: pal.bg,
      body: SafeArea(
        child: Column(
          children: [
            topBar(
              title: '封存一封胶囊',
              back: true,
              onBack: () => Navigator.pop(context),
              actions: [
                PressScale(
                  onTap: _seal,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    child: ScriptText('封存', style: TextStyle(color: pal.deep, fontSize: 15, fontWeight: FontWeight.w700)),
                  ),
                ),
              ],
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 40),
                children: [
                  cardBox(
                    child: TextField(
                      controller: content,
                      minLines: 5,
                      maxLines: null,
                      style: bodyStyle(size: 15.5),
                      decoration: InputDecoration(
                        isCollapsed: true,
                        border: InputBorder.none,
                        hintText: '写给未来的话……',
                        hintStyle: TextStyle(color: pal.muted, fontSize: 15),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  cardBox(
                    onTap: _pickDate,
                    child: Row(
                      children: [
                        Icon(Icons.event_outlined, color: pal.deep),
                        const SizedBox(width: 10),
                        Expanded(child: ScriptText('开启日期', style: TextStyle(fontSize: 15, color: pal.ink))),
                        ScriptText(cnDate(dayKey(unlock)), style: TextStyle(fontSize: 14, color: pal.deep, fontWeight: FontWeight.w700)),
                        Icon(Icons.chevron_right_rounded, color: pal.muted),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  cardBox(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(child: ScriptText('照片', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: pal.ink))),
                            filledButton('＋ 添加图片', _addImages, ghost: true),
                          ],
                        ),
                        if (images.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              for (var i = 0; i < images.length; i++)
                                Stack(
                                  children: [
                                    SizedBox(width: 96, height: 96, child: diaryImage(images[i], height: 96, radius: 12)),
                                    Positioned(
                                      right: 2,
                                      top: 2,
                                      child: GestureDetector(
                                        onTap: () => setState(() => images.removeAt(i)),
                                        child: Container(
                                          width: 22,
                                          height: 22,
                                          decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle),
                                          child: const Icon(Icons.close, size: 14, color: Colors.white),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 10),
                        ScriptText('胶囊封存后，内容和照片都会隐藏，直到开启日期才能打开。', style: TextStyle(fontSize: 12, color: pal.muted, height: 1.5)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
