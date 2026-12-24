import 'package:flutter/material.dart';
import 'package:printing/printing.dart';
import 'package:uuid/uuid.dart';

import '../../models/office_document.dart';
import '../../models/slide_deck.dart';
import '../../services/document_repository.dart';
import '../../services/ooxml_parser.dart';
import '../../theme/app_theme.dart';

/// MD2 Presentation editor & fullscreen slideshow player.
class PresentationEditorScreen extends StatefulWidget {
  final OfficeDocument document;
  final DocumentRepository repository;

  const PresentationEditorScreen({
    super.key,
    required this.document,
    required this.repository,
  });

  @override
  State<PresentationEditorScreen> createState() => _PresentationEditorScreenState();
}

class _PresentationEditorScreenState extends State<PresentationEditorScreen> {
  final _uuid = const Uuid();
  late SlideDeck _deck;
  int _activeIndex = 0;
  late TextEditingController _titleCtrl;
  late TextEditingController _bodyCtrl;
  late TextEditingController _notesCtrl;
  bool _dirty = false;

  SlideItem get _activeSlide => _deck.slides[_activeIndex];

  @override
  void initState() {
    super.initState();
    _deck = SlideDeck.fromRaw(widget.document.content);
    _titleCtrl = TextEditingController();
    _bodyCtrl = TextEditingController();
    _notesCtrl = TextEditingController();
    _syncControllers();
  }

  void _syncControllers() {
    _titleCtrl.text = _activeSlide.title;
    _bodyCtrl.text = _activeSlide.body;
    _notesCtrl.text = _activeSlide.notes;
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _bodyCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _save({bool showSnack = true}) async {
    await widget.repository.saveContent(widget.document.id, _deck.toJsonString());
    if (mounted) {
      setState(() => _dirty = false);
      if (showSnack) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('演示文稿已保存'), duration: Duration(seconds: 1)),
        );
      }
    }
  }

  void _addSlide() {
    setState(() {
      final idx = _deck.slides.length;
      _deck.slides.add(SlideItem(
        id: _uuid.v4(),
        title: '幻灯片 ${idx + 1}',
        body: '• 点击此处添加要点',
        accentHex: SlideDeck.palette[idx % SlideDeck.palette.length],
      ));
      _activeIndex = _deck.slides.length - 1;
      _syncControllers();
      _dirty = true;
    });
  }

  void _deleteCurrentSlide() {
    if (_deck.slides.length <= 1) return;
    setState(() {
      _deck.slides.removeAt(_activeIndex);
      if (_activeIndex >= _deck.slides.length) {
        _activeIndex = _deck.slides.length - 1;
      }
      _syncControllers();
      _dirty = true;
    });
  }

  Future<void> _exportPdf() async {
    await _save(showSnack: false);
    final updated = widget.document.copyWith(content: _deck.toJsonString());
    final bytes = await OoxmlParser.exportDocumentToPdf(updated);
    await Printing.sharePdf(bytes: bytes, filename: '${widget.document.title}.pdf');
  }

  void _startSlideshow() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => _SlideshowPlayer(deck: _deck, initialIndex: _activeIndex),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      onPopInvokedWithResult: (didPop, _) {
        if (didPop && _dirty) _save(showSnack: false);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(widget.document.title),
          actions: [
            IconButton(
              tooltip: '播放幻灯片',
              icon: const Icon(Icons.play_arrow_rounded),
              onPressed: _startSlideshow,
            ),
            IconButton(
              tooltip: '导出 PDF',
              icon: const Icon(Icons.picture_as_pdf_outlined),
              onPressed: _exportPdf,
            ),
            IconButton(
              tooltip: '保存',
              icon: Icon(Icons.check, color: _dirty ? AppColors.slidesOrange : null),
              onPressed: _save,
            ),
          ],
        ),
        body: Column(
          children: [
            Container(height: 2, color: AppColors.slidesOrange),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  // 16:9 Live Slide Card Preview
                  AspectRatio(
                    aspectRatio: 16 / 9,
                    child: Card(
                      elevation: 3,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      child: Padding(
                        padding: const EdgeInsets.all(22),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 44,
                              height: 5,
                              decoration: BoxDecoration(
                                color: _activeSlide.accentColor,
                                borderRadius: BorderRadius.circular(3),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Text(
                              _activeSlide.title,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 10),
                            Expanded(
                              child: Text(
                                _activeSlide.body,
                                overflow: TextOverflow.fade,
                                style: const TextStyle(fontSize: 13.5, height: 1.55),
                              ),
                            ),
                            Align(
                              alignment: Alignment.bottomRight,
                              child: Text(
                                '${_activeIndex + 1} / ${_deck.slides.length}',
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  // Accent color picker
                  Row(
                    children: [
                      const Text('主题色', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                      const SizedBox(width: 12),
                      ...SlideDeck.palette.map((hex) {
                        final selected = _activeSlide.accentHex == hex;
                        return GestureDetector(
                          onTap: () => setState(() {
                            _activeSlide.accentHex = hex;
                            _dirty = true;
                          }),
                          child: Container(
                            width: 26,
                            height: 26,
                            margin: const EdgeInsets.only(right: 8),
                            decoration: BoxDecoration(
                              color: Color(hex),
                              shape: BoxShape.circle,
                              border: selected
                                  ? Border.all(color: Theme.of(context).colorScheme.onSurface, width: 2.2)
                                  : null,
                            ),
                          ),
                        );
                      }),
                      const Spacer(),
                      if (_deck.slides.length > 1)
                        IconButton(
                          tooltip: '删除当前页',
                          icon: const Icon(Icons.delete_outline, color: Colors.redAccent),
                          onPressed: _deleteCurrentSlide,
                        ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _titleCtrl,
                    decoration: const InputDecoration(labelText: '幻灯片标题'),
                    onChanged: (v) => setState(() {
                      _activeSlide.title = v;
                      _dirty = true;
                    }),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _bodyCtrl,
                    maxLines: 5,
                    decoration: const InputDecoration(
                      labelText: '正文要点',
                      alignLabelWithHint: true,
                    ),
                    onChanged: (v) => setState(() {
                      _activeSlide.body = v;
                      _dirty = true;
                    }),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _notesCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      labelText: '演讲者备注',
                      alignLabelWithHint: true,
                    ),
                    onChanged: (v) => setState(() {
                      _activeSlide.notes = v;
                      _dirty = true;
                    }),
                  ),
                ],
              ),
            ),
            // Slide strip thumbnail bar
            Container(
              height: 82,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                border: Border(top: BorderSide(color: Theme.of(context).dividerColor)),
              ),
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _deck.slides.length + 1,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (ctx, i) {
                  if (i == _deck.slides.length) {
                    return OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(86, 62),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                      ),
                      onPressed: _addSlide,
                      child: const Icon(Icons.add),
                    );
                  }
                  final s = _deck.slides[i];
                  final active = i == _activeIndex;
                  return InkWell(
                    borderRadius: BorderRadius.circular(8),
                    onTap: () => setState(() {
                      _activeIndex = i;
                      _syncControllers();
                    }),
                    child: Container(
                      width: 100,
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: Theme.of(context).scaffoldBackgroundColor,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                          color: active ? s.accentColor : Theme.of(context).dividerColor,
                          width: active ? 2 : 0.8,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(width: 20, height: 3, color: s.accentColor),
                          const SizedBox(height: 5),
                          Text(
                            '${i + 1}. ${s.title}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SlideshowPlayer extends StatefulWidget {
  final SlideDeck deck;
  final int initialIndex;

  const _SlideshowPlayer({required this.deck, required this.initialIndex});

  @override
  State<_SlideshowPlayer> createState() => _SlideshowPlayerState();
}

class _SlideshowPlayerState extends State<_SlideshowPlayer> {
  late int _index;

  @override
  void initState() {
    super.initState();
    _index = widget.initialIndex;
  }

  @override
  Widget build(BuildContext context) {
    final slide = widget.deck.slides[_index];
    return Scaffold(
      backgroundColor: const Color(0xFF141414),
      body: GestureDetector(
        onTap: () {
          if (_index < widget.deck.slides.length - 1) {
            setState(() => _index++);
          } else {
            Navigator.of(context).pop();
          }
        },
        onHorizontalDragEnd: (d) {
          if ((d.primaryVelocity ?? 0) < 0 && _index < widget.deck.slides.length - 1) {
            setState(() => _index++);
          } else if ((d.primaryVelocity ?? 0) > 0 && _index > 0) {
            setState(() => _index--);
          }
        },
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(width: 52, height: 6, color: slide.accentColor),
                    const Spacer(),
                    IconButton(
                      icon: const Icon(Icons.close, color: Colors.white70),
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                  ],
                ),
                const SizedBox(height: 28),
                Text(
                  slide.title,
                  style: const TextStyle(color: Colors.white, fontSize: 30, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 24),
                Expanded(
                  child: SingleChildScrollView(
                    child: Text(
                      slide.body,
                      style: const TextStyle(color: Colors.white70, fontSize: 19, height: 1.7),
                    ),
                  ),
                ),
                Text(
                  '${_index + 1} / ${widget.deck.slides.length}  ·  轻触下一页',
                  style: const TextStyle(color: Colors.white38, fontSize: 12),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
