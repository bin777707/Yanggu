import 'package:flutter/material.dart';
import 'package:printing/printing.dart';

import '../../models/office_document.dart';
import '../../services/document_repository.dart';
import '../../services/ooxml_parser.dart';

/// Clean MD2 Writer / Note / Text editor with formatting toolbar,
/// live Markdown-style preview, word count, and one-tap PDF export.
class WriterEditorScreen extends StatefulWidget {
  final OfficeDocument document;
  final DocumentRepository repository;

  const WriterEditorScreen({
    super.key,
    required this.document,
    required this.repository,
  });

  @override
  State<WriterEditorScreen> createState() => _WriterEditorScreenState();
}

class _WriterEditorScreenState extends State<WriterEditorScreen> {
  late final TextEditingController _controller;
  late final TextEditingController _titleController;
  bool _previewMode = false;
  bool _readOnly = false;
  bool _dirty = false;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.document.content);
    _titleController = TextEditingController(text: widget.document.title);
    _controller.addListener(() {
      if (!_dirty) setState(() => _dirty = true);
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    _titleController.dispose();
    super.dispose();
  }

  int get _charCount => _controller.text.replaceAll(RegExp(r'\s'), '').length;
  int get _wordCount {
    final trimmed = _controller.text.trim();
    if (trimmed.isEmpty) return 0;
    return trimmed.split(RegExp(r'\s+')).length;
  }

  Future<void> _save({bool showSnack = true}) async {
    final newTitle = _titleController.text.trim();
    if (newTitle.isNotEmpty && newTitle != widget.document.title) {
      await widget.repository.renameDocument(widget.document.id, newTitle);
    }
    await widget.repository.saveContent(widget.document.id, _controller.text);
    if (mounted) {
      setState(() => _dirty = false);
      if (showSnack) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('已保存到本地工作区'), duration: Duration(seconds: 1)),
        );
      }
    }
  }

  void _insertSnippet(String prefix, {String suffix = ''}) {
    final sel = _controller.selection;
    final text = _controller.text;
    if (!sel.isValid) {
      _controller.text = '$text$prefix$suffix';
      return;
    }
    final selected = text.substring(sel.start, sel.end);
    final updated = text.replaceRange(sel.start, sel.end, '$prefix$selected$suffix');
    _controller.value = TextEditingValue(
      text: updated,
      selection: TextSelection.collapsed(
        offset: sel.start + prefix.length + selected.length,
      ),
    );
  }

  Future<void> _exportPdf() async {
    await _save(showSnack: false);
    final doc = widget.document.copyWith(
      title: _titleController.text.trim().isEmpty ? widget.document.title : _titleController.text.trim(),
      content: _controller.text,
    );
    final bytes = await OoxmlParser.exportDocumentToPdf(doc);
    await Printing.sharePdf(bytes: bytes, filename: '${doc.title}.pdf');
  }

  @override
  Widget build(BuildContext context) {
    final accent = widget.document.type.color;
    return PopScope(
      onPopInvokedWithResult: (didPop, _) {
        if (didPop && _dirty) {
          _save(showSnack: false);
        }
      },
      child: Scaffold(
        appBar: AppBar(
          titleSpacing: 0,
          title: TextField(
            controller: _titleController,
            style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600),
            decoration: const InputDecoration(
              filled: false,
              border: InputBorder.none,
              focusedBorder: InputBorder.none,
              contentPadding: EdgeInsets.symmetric(horizontal: 4),
              hintText: '文档标题',
            ),
            onChanged: (_) => setState(() => _dirty = true),
          ),
          actions: [
            IconButton(
              tooltip: _previewMode ? '返回编辑' : '阅读预览',
              icon: Icon(_previewMode ? Icons.edit_outlined : Icons.visibility_outlined),
              onPressed: () => setState(() => _previewMode = !_previewMode),
            ),
            IconButton(
              tooltip: _readOnly ? '解锁编辑' : '只读锁定',
              icon: Icon(_readOnly ? Icons.lock_outline : Icons.lock_open_outlined),
              onPressed: () => setState(() => _readOnly = !_readOnly),
            ),
            IconButton(
              tooltip: '导出 PDF',
              icon: const Icon(Icons.picture_as_pdf_outlined),
              onPressed: _exportPdf,
            ),
            IconButton(
              tooltip: '保存',
              icon: Icon(Icons.check, color: _dirty ? accent : null),
              onPressed: _save,
            ),
          ],
        ),
        body: Column(
          children: [
            // Thin accent strip matching document category (MD2 visual cue)
            Container(height: 2, color: accent),
            Expanded(
              child: _previewMode
                  ? _MarkdownPreview(content: _controller.text, fontSize: widget.repository.editorFontSize)
                  : Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                      child: TextField(
                        controller: _controller,
                        readOnly: _readOnly,
                        maxLines: null,
                        expands: true,
                        textAlignVertical: TextAlignVertical.top,
                        style: TextStyle(
                          fontSize: widget.repository.editorFontSize,
                          height: 1.65,
                        ),
                        decoration: const InputDecoration(
                          filled: false,
                          border: InputBorder.none,
                          focusedBorder: InputBorder.none,
                          contentPadding: EdgeInsets.zero,
                          hintText: '在此输入正文内容（支持 # 标题、**粗体**、- 列表）...',
                        ),
                      ),
                    ),
            ),
            if (!_previewMode && !_readOnly) _buildToolbar(accent),
            _buildStatusBar(),
          ],
        ),
      ),
    );
  }

  Widget _buildToolbar(Color accent) {
    return Container(
      height: 44,
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        border: Border(top: BorderSide(color: Theme.of(context).dividerColor)),
      ),
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 8),
        children: [
          _ToolBtn(label: 'H1', onTap: () => _insertSnippet('\n# ')),
          _ToolBtn(label: 'H2', onTap: () => _insertSnippet('\n## ')),
          _ToolBtn(icon: Icons.format_bold, tooltip: '粗体', onTap: () => _insertSnippet('**', suffix: '**')),
          _ToolBtn(icon: Icons.format_italic, tooltip: '斜体', onTap: () => _insertSnippet('*', suffix: '*')),
          _ToolBtn(icon: Icons.format_list_bulleted, tooltip: '无序列表', onTap: () => _insertSnippet('\n- ')),
          _ToolBtn(icon: Icons.check_box_outlined, tooltip: '待办', onTap: () => _insertSnippet('\n- [ ] ')),
          _ToolBtn(icon: Icons.format_quote, tooltip: '引用', onTap: () => _insertSnippet('\n> ')),
          _ToolBtn(icon: Icons.code, tooltip: '代码', onTap: () => _insertSnippet('`', suffix: '`')),
          _ToolBtn(icon: Icons.horizontal_rule, tooltip: '分割线', onTap: () => _insertSnippet('\n---\n')),
        ],
      ),
    );
  }

  Widget _buildStatusBar() {
    return Container(
      height: 28,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: Theme.of(context).scaffoldBackgroundColor,
        border: Border(top: BorderSide(color: Theme.of(context).dividerColor)),
      ),
      child: Row(
        children: [
          Text(
            '${widget.document.type.label} · ${widget.document.extension.toUpperCase()}',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11),
          ),
          const Spacer(),
          Text(
            '$_charCount 字符 · $_wordCount 词${_dirty ? ' · 未保存' : ' · 已保存'}',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11),
          ),
        ],
      ),
    );
  }
}

class _ToolBtn extends StatelessWidget {
  final String? label;
  final IconData? icon;
  final String? tooltip;
  final VoidCallback onTap;

  const _ToolBtn({this.label, this.icon, this.tooltip, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip ?? label ?? '',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(6),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          alignment: Alignment.center,
          child: icon != null
              ? Icon(icon, size: 20)
              : Text(label!, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
        ),
      ),
    );
  }
}

class _MarkdownPreview extends StatelessWidget {
  final String content;
  final double fontSize;

  const _MarkdownPreview({required this.content, required this.fontSize});

  @override
  Widget build(BuildContext context) {
    final lines = content.split('\n');
    return ListView.builder(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      itemCount: lines.length,
      itemBuilder: (ctx, i) {
        final line = lines[i];
        if (line.startsWith('# ')) {
          return Padding(
            padding: const EdgeInsets.only(top: 12, bottom: 8),
            child: Text(
              line.substring(2),
              style: TextStyle(fontSize: fontSize + 7, fontWeight: FontWeight.w700),
            ),
          );
        }
        if (line.startsWith('## ')) {
          return Padding(
            padding: const EdgeInsets.only(top: 10, bottom: 6),
            child: Text(
              line.substring(3),
              style: TextStyle(fontSize: fontSize + 3.5, fontWeight: FontWeight.w700),
            ),
          );
        }
        if (line.trim() == '---') {
          return const Padding(
            padding: EdgeInsets.symmetric(vertical: 10),
            child: Divider(),
          );
        }
        if (line.startsWith('> ')) {
          return Container(
            margin: const EdgeInsets.symmetric(vertical: 4),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              border: Border(
                left: BorderSide(color: Theme.of(context).primaryColor, width: 3),
              ),
            ),
            child: Text(line.substring(2), style: TextStyle(fontSize: fontSize, fontStyle: FontStyle.italic)),
          );
        }
        if (line.startsWith('- [ ] ') || line.startsWith('- [x] ')) {
          final done = line.startsWith('- [x] ');
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(done ? Icons.check_box : Icons.check_box_outline_blank, size: 18),
                const SizedBox(width: 8),
                Expanded(child: Text(line.substring(6), style: TextStyle(fontSize: fontSize))),
              ],
            ),
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('•  ', style: TextStyle(fontSize: fontSize, fontWeight: FontWeight.w700)),
                Expanded(child: Text(line.substring(2).replaceAll('**', ''), style: TextStyle(fontSize: fontSize, height: 1.5))),
              ],
            ),
          );
        }
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Text(
            line.replaceAll('**', ''),
            style: TextStyle(fontSize: fontSize, height: 1.6),
          ),
        );
      },
    );
  }
}
