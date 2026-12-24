import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:printing/printing.dart';
import 'package:share_plus/share_plus.dart';

import '../models/office_document.dart';
import '../services/document_repository.dart';
import '../services/engine_bridge.dart';
import '../services/intent_bridge.dart';
import '../services/ooxml_parser.dart';
import '../theme/app_theme.dart';
import '../widgets/doc_type_icon.dart';
import '../widgets/document_tile.dart';
import '../widgets/new_document_sheet.dart';
import 'editors/pdf_viewer_screen.dart';
import 'editors/presentation_editor_screen.dart';
import 'editors/spreadsheet_editor_screen.dart';
import 'editors/writer_editor_screen.dart';
import 'tools/audit_info_screen.dart';
import 'tools/doc_info_screen.dart';
import 'tools/scan_to_pdf_screen.dart';

/// Clean 4-tab Material Design 2 shell:
/// 1. 最近 (Recent + Search + Type Filter Chips + Grid/List Toggle)
/// 2. 文件 (Local Folders + Starred + Device Import)
/// 3. 工具 (Core Ad-Free Office Utilities)
/// 4. 设置 (Theme, Font Size, Sort, Storage, Refactor Audit)
class HomeShell extends StatefulWidget {
  final DocumentRepository repository;

  const HomeShell({super.key, required this.repository});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _tabIndex = 0;
  final _searchCtrl = TextEditingController();
  OfficeDocType? _typeFilter;
  String? _activeFolder;
  bool _starredOnly = false;
  EngineStatus _engineStatus = EngineStatus.notInstalled;

  @override
  void initState() {
    super.initState();
    _initIntentBridge();
    _initEngineBridge();
  }

  Future<void> _initEngineBridge() async {
    EngineBridge.listenEngineEvents(
      onSaved: (path) async {
        await widget.repository.syncSavedFileFromEngine(path);
      },
      onClosed: (path) async {
        await widget.repository.syncSavedFileFromEngine(path);
      },
    );
    final status = await EngineBridge.getStatus();
    if (mounted) {
      setState(() => _engineStatus = status);
    }
  }

  Future<void> _initIntentBridge() async {
    IntentBridge.listenLiveFiles(_handleIncomingFile);
    final initial = await IntentBridge.consumeInitialFile();
    if (initial != null && mounted) {
      await _handleIncomingFile(initial);
    }
  }

  Future<void> _handleIncomingFile(IncomingIntentFile file) async {
    final doc = await widget.repository.importLocalBytes(
      fileName: file.name,
      bytes: file.bytes,
    );
    if (!mounted) return;
    _openDocument(doc);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  void _openBuiltInEditor(OfficeDocument doc) {
    Widget page;
    switch (doc.type) {
      case OfficeDocType.spreadsheet:
        page = SpreadsheetEditorScreen(document: doc, repository: widget.repository);
        break;
      case OfficeDocType.presentation:
        page = PresentationEditorScreen(document: doc, repository: widget.repository);
        break;
      case OfficeDocType.pdf:
        page = PdfViewerScreen(document: doc);
        break;
      case OfficeDocType.writer:
      case OfficeDocType.note:
      case OfficeDocType.text:
        page = WriterEditorScreen(document: doc, repository: widget.repository);
        break;
    }
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => page));
  }

  Future<void> _openWithOriginalEngine(OfficeDocument doc) async {
    final path = await widget.repository.ensureLocalFilePath(doc);
    final res = await EngineBridge.openWithOriginalEngine(
      path: path,
      extension: doc.extension,
      readOnly: doc.type == OfficeDocType.pdf,
      preferredPackage: widget.repository.preferredEnginePackage,
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('原版引擎打开失败，已回退到内置 MD2 编辑器${res.error != null ? '（${res.error}）' : ''}')),
      );
      _openBuiltInEditor(doc);
    }
  }

  Future<void> _openWithSystemChooser(OfficeDocument doc) async {
    final path = await widget.repository.ensureLocalFilePath(doc);
    final res = await EngineBridge.openSystemChooser(path: path, extension: doc.extension);
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('无法唤起系统打开方式${res.error != null ? '（${res.error}）' : ''}')),
      );
    }
  }

  Future<void> _openDocument(OfficeDocument doc) async {
    final canUseOriginal = _engineStatus.installed && EngineBridge.supportsOriginalEngine(doc.type);
    if (canUseOriginal) {
      switch (widget.repository.engineOpenMode) {
        case EngineOpenMode.preferOriginal:
          await _openWithOriginalEngine(doc);
          return;
        case EngineOpenMode.askEveryTime:
          final choice = await showModalBottomSheet<String>(
            context: context,
            shape: const RoundedRectangleBorder(
              borderRadius: BorderRadius.vertical(top: Radius.circular(14)),
            ),
            builder: (ctx) => SafeArea(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ListTile(
                    leading: DocTypeIcon(type: doc.type, size: 36),
                    title: Text(doc.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                    subtitle: const Text('选择文档打开引擎'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.verified_outlined, color: AppColors.brandPrimary),
                    title: const Text('原版 Office 引擎（推荐）'),
                    subtitle: const Text('完整复用 Excel / Word / PPT 原版编辑、公式与渲染逻辑'),
                    onTap: () => Navigator.pop(ctx, 'original'),
                  ),
                  ListTile(
                    leading: const Icon(Icons.edit_note_outlined),
                    title: const Text('内置 MD2 轻编辑'),
                    subtitle: const Text('极简快速预览与轻量修改'),
                    onTap: () => Navigator.pop(ctx, 'builtin'),
                  ),
                ],
              ),
            ),
          );
          if (!mounted || choice == null) return;
          if (choice == 'original') {
            await _openWithOriginalEngine(doc);
          } else {
            _openBuiltInEditor(doc);
          }
          return;
        case EngineOpenMode.builtInOnly:
          break;
      }
    }
    _openBuiltInEditor(doc);
  }

  Future<void> _createNew(OfficeDocType type) async {
    final nameCtrl = TextEditingController();
    final title = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('新建${type.label}'),
        content: TextField(
          controller: nameCtrl,
          autofocus: true,
          decoration: InputDecoration(hintText: '输入${type.label}名称'),
          onSubmitted: (v) => Navigator.of(ctx).pop(v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('取消')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: type.color,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(nameCtrl.text),
            child: const Text('创建'),
          ),
        ],
      ),
    );
    nameCtrl.dispose();
    if (title == null) return;
    final doc = await widget.repository.createDocument(
      title: title,
      type: type,
      folder: _activeFolder ?? '我的文档',
    );
    if (!mounted) return;
    _openDocument(doc);
  }

  Future<void> _importLocalFile() async {
    final res = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['docx', 'doc', 'xlsx', 'xls', 'xlsm', 'pptx', 'ppt', 'pdf', 'csv', 'txt', 'md', 'json', 'xml', 'log'],
      withData: true,
    );
    if (res == null || res.files.isEmpty) return;
    final f = res.files.first;
    var bytes = f.bytes;
    if (bytes == null && f.path != null) {
      bytes = await File(f.path!).readAsBytes();
    }
    if (bytes == null) return;
    final doc = await widget.repository.importLocalBytes(fileName: f.name, bytes: bytes);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('已导入「${doc.title}」')),
    );
    _openDocument(doc);
  }

  void _openScanToPdf() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => ScanToPdfScreen(repository: widget.repository)),
    );
  }

  Future<void> _launchV18Tool(String toolId) async {
    final res = await EngineBridge.launchEngineTool(toolId: toolId);
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? '请先安装 WPS v18.25.2 (cn.wps.moffice_eng)')),
      );
      if (toolId == 'scan') {
        _openScanToPdf();
      }
    }
  }

  void _showNewSheet() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (_) => NewDocumentSheet(
        onCreateType: _createNew,
        onImportFile: _importLocalFile,
        onScanToPdf: _openScanToPdf,
      ),
    );
  }

  void _showDocActions(OfficeDocument doc) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(14)),
      ),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: DocTypeIcon(type: doc.type, size: 36),
              title: Text(doc.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text('${doc.extension.toUpperCase()} · ${doc.displaySize} · ${doc.folder}'),
            ),
            const Divider(height: 1),
            if (_engineStatus.installed && EngineBridge.supportsOriginalEngine(doc.type))
              ListTile(
                leading: const Icon(Icons.verified_outlined, color: AppColors.brandPrimary),
                title: const Text('用原版 Office 引擎打开'),
                subtitle: const Text('完整 Excel / Word / PPT 原版操作'),
                onTap: () {
                  Navigator.pop(ctx);
                  _openWithOriginalEngine(doc);
                },
              ),
            ListTile(
              leading: const Icon(Icons.edit_note_outlined),
              title: const Text('用内置 MD2 轻编辑打开'),
              onTap: () {
                Navigator.pop(ctx);
                _openBuiltInEditor(doc);
              },
            ),
            ListTile(
              leading: const Icon(Icons.open_in_new_outlined),
              title: const Text('用其他应用打开'),
              onTap: () {
                Navigator.pop(ctx);
                _openWithSystemChooser(doc);
              },
            ),
            const Divider(height: 1),
            ListTile(
              leading: Icon(doc.isStarred ? Icons.star_border_rounded : Icons.star_rounded),
              title: Text(doc.isStarred ? '取消星标' : '添加到星标'),
              onTap: () {
                Navigator.pop(ctx);
                widget.repository.toggleStar(doc.id);
              },
            ),
            ListTile(
              leading: const Icon(Icons.drive_file_rename_outline),
              title: const Text('重命名'),
              onTap: () {
                Navigator.pop(ctx);
                _renameDialog(doc);
              },
            ),
            if (doc.type != OfficeDocType.pdf)
              ListTile(
                leading: const Icon(Icons.picture_as_pdf_outlined),
                title: const Text('导出为 PDF'),
                onTap: () async {
                  Navigator.pop(ctx);
                  final bytes = await OoxmlParser.exportDocumentToPdf(doc);
                  await Printing.sharePdf(bytes: bytes, filename: '${doc.title}.pdf');
                },
              ),
            ListTile(
              leading: const Icon(Icons.share_outlined),
              title: const Text('分享文件/内容'),
              onTap: () async {
                Navigator.pop(ctx);
                if (doc.localPath != null && await File(doc.localPath!).exists()) {
                  await Share.shareXFiles([XFile(doc.localPath!)], text: doc.title);
                } else {
                  await Share.share(
                    doc.content.isNotEmpty ? doc.content : doc.title,
                    subject: doc.title,
                  );
                }
              },
            ),
            ListTile(
              leading: const Icon(Icons.info_outline),
              title: const Text('文档信息'),
              onTap: () {
                Navigator.pop(ctx);
                Navigator.of(context).push(MaterialPageRoute(builder: (_) => DocInfoScreen(document: doc)));
              },
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline, color: Colors.redAccent),
              title: const Text('删除', style: TextStyle(color: Colors.redAccent)),
              onTap: () {
                Navigator.pop(ctx);
                widget.repository.deleteDocument(doc.id);
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _renameDialog(OfficeDocument doc) async {
    final ctrl = TextEditingController(text: doc.title);
    final updated = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('重命名文档'),
        content: TextField(controller: ctrl, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('取消')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, ctrl.text), child: const Text('确定')),
        ],
      ),
    );
    ctrl.dispose();
    if (updated != null && updated.trim().isNotEmpty) {
      await widget.repository.renameDocument(doc.id, updated);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.repository,
      builder: (ctx, _) {
        final titles = ['Office', '文件', '工具', '设置'];
        return Scaffold(
          appBar: AppBar(
            title: _tabIndex == 0
                ? Row(
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(6),
                        child: Image.asset('assets/icons/legacy_10x/icon.png', width: 28, height: 28),
                      ),
                      const SizedBox(width: 10),
                      const Text('Office'),
                    ],
                  )
                : Text(titles[_tabIndex]),
            actions: _tabIndex == 0
                ? [
                    IconButton(
                      tooltip: '导入本地文件',
                      icon: const Icon(Icons.file_open_outlined),
                      onPressed: _importLocalFile,
                    ),
                    IconButton(
                      tooltip: widget.repository.isGridView ? '列表视图' : '网格视图',
                      icon: Icon(widget.repository.isGridView ? Icons.view_list_outlined : Icons.grid_view_outlined),
                      onPressed: () => widget.repository.setGridView(!widget.repository.isGridView),
                    ),
                    PopupMenuButton<DocSortMode>(
                      tooltip: '排序方式',
                      icon: const Icon(Icons.sort),
                      onSelected: widget.repository.setSortMode,
                      itemBuilder: (_) => DocSortMode.values
                          .map((m) => PopupMenuItem(
                                value: m,
                                child: Row(
                                  children: [
                                    Icon(
                                      widget.repository.sortMode == m ? Icons.check : Icons.circle,
                                      size: 16,
                                      color: widget.repository.sortMode == m
                                          ? AppColors.brandPrimary
                                          : Colors.transparent,
                                    ),
                                    const SizedBox(width: 8),
                                    Text(m.label),
                                  ],
                                ),
                              ))
                          .toList(),
                    ),
                  ]
                : null,
          ),
          body: IndexedStack(
            index: _tabIndex,
            children: [
              _buildRecentTab(),
              _buildFilesTab(),
              _buildToolsTab(),
              _buildSettingsTab(),
            ],
          ),
          floatingActionButton: (_tabIndex == 0 || _tabIndex == 1)
              ? FloatingActionButton(
                  tooltip: '新建文档',
                  onPressed: _showNewSheet,
                  child: const Icon(Icons.add, size: 28),
                )
              : null,
          bottomNavigationBar: BottomNavigationBar(
            currentIndex: _tabIndex,
            onTap: (i) => setState(() => _tabIndex = i),
            items: const [
              BottomNavigationBarItem(
                icon: Icon(Icons.access_time_outlined),
                activeIcon: Icon(Icons.access_time_filled),
                label: '最近',
              ),
              BottomNavigationBarItem(
                icon: Icon(Icons.folder_outlined),
                activeIcon: Icon(Icons.folder),
                label: '文件',
              ),
              BottomNavigationBarItem(
                icon: Icon(Icons.widgets_outlined),
                activeIcon: Icon(Icons.widgets),
                label: '工具',
              ),
              BottomNavigationBarItem(
                icon: Icon(Icons.settings_outlined),
                activeIcon: Icon(Icons.settings),
                label: '设置',
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildRecentTab() {
    final docs = widget.repository.query(
      search: _searchCtrl.text,
      typeFilter: _typeFilter,
    );

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: TextField(
            controller: _searchCtrl,
            decoration: InputDecoration(
              hintText: '搜索文档名称或正文...',
              prefixIcon: const Icon(Icons.search, size: 20),
              suffixIcon: _searchCtrl.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.clear, size: 18),
                      onPressed: () {
                        _searchCtrl.clear();
                        setState(() {});
                      },
                    )
                  : null,
            ),
            onChanged: (_) => setState(() {}),
          ),
        ),
        SizedBox(
          height: 44,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            children: [
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: const Text('全部'),
                  selected: _typeFilter == null,
                  onSelected: (_) => setState(() => _typeFilter = null),
                ),
              ),
              ...OfficeDocType.values.map((t) => Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(t.label),
                      selected: _typeFilter == t,
                      onSelected: (sel) => setState(() => _typeFilter = sel ? t : null),
                    ),
                  )),
            ],
          ),
        ),
        Expanded(
          child: docs.isEmpty
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.description_outlined, size: 54, color: Colors.grey.shade400),
                      const SizedBox(height: 10),
                      Text('暂无匹配文档', style: Theme.of(context).textTheme.bodyMedium),
                      const SizedBox(height: 12),
                      TextButton.icon(
                        onPressed: _showNewSheet,
                        icon: const Icon(Icons.add),
                        label: const Text('新建或导入'),
                      ),
                    ],
                  ),
                )
              : widget.repository.isGridView
                  ? GridView.builder(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 88),
                      itemCount: docs.length,
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 2,
                        crossAxisSpacing: 12,
                        mainAxisSpacing: 12,
                        childAspectRatio: 1.05,
                      ),
                      itemBuilder: (_, i) => DocumentGridCard(
                        doc: docs[i],
                        onTap: () => _openDocument(docs[i]),
                        onMore: () => _showDocActions(docs[i]),
                      ),
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 88),
                      itemCount: docs.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, i) => DocumentListTile(
                        doc: docs[i],
                        onTap: () => _openDocument(docs[i]),
                        onToggleStar: () => widget.repository.toggleStar(docs[i].id),
                        onMore: () => _showDocActions(docs[i]),
                      ),
                    ),
        ),
      ],
    );
  }

  Widget _buildFilesTab() {
    final folders = widget.repository.folders;
    final docs = widget.repository.query(
      folderFilter: _activeFolder,
      starredOnly: _starredOnly,
    );

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
      children: [
        // Quick filter chips (All / Starred / Folders)
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            ChoiceChip(
              label: const Text('全部本地'),
              selected: _activeFolder == null && !_starredOnly,
              onSelected: (_) => setState(() {
                _activeFolder = null;
                _starredOnly = false;
              }),
            ),
            ChoiceChip(
              label: const Text('星标'),
              selected: _starredOnly,
              onSelected: (v) => setState(() {
                _starredOnly = v;
                if (v) _activeFolder = null;
              }),
            ),
          ],
        ),
        const SizedBox(height: 14),
        Text(
          '本地目录',
          style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: folders.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            crossAxisSpacing: 10,
            mainAxisSpacing: 10,
            childAspectRatio: 2.35,
          ),
          itemBuilder: (_, i) {
            final folder = folders[i];
            final count = widget.repository.documents.where((d) => d.folder == folder).length;
            final active = _activeFolder == folder;
            return Card(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
                side: BorderSide(
                  color: active ? AppColors.brandPrimary : Theme.of(context).dividerColor,
                  width: active ? 1.5 : 0.6,
                ),
              ),
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () => setState(() {
                  _starredOnly = false;
                  _activeFolder = active ? null : folder;
                }),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(
                    children: [
                      const NamedOfficeIcon(svgAsset: 'assets/icons/svg/doc_folder.svg', size: 32),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(folder, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13.5)),
                            Text('$count 个文件', style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 18),
        Row(
          children: [
            Text(
              _starredOnly ? '星标文档 (${docs.length})' : '${_activeFolder ?? '全部文档'} (${docs.length})',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700),
            ),
            const Spacer(),
            TextButton.icon(
              onPressed: _importLocalFile,
              icon: const Icon(Icons.file_open_outlined, size: 17),
              label: const Text('导入'),
            ),
          ],
        ),
        const SizedBox(height: 6),
        ...docs.map((d) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: DocumentListTile(
                doc: d,
                onTap: () => _openDocument(d),
                onToggleStar: () => widget.repository.toggleStar(d.id),
                onMore: () => _showDocActions(d),
              ),
            )),
      ],
    );
  }

  Widget _buildToolsTab() {
    final tools = [
      (
        '新建文档',
        'Markdown / 纯文本',
        'assets/icons/svg/doc_writer.svg',
        () => _createNew(OfficeDocType.writer),
      ),
      (
        '新建表格',
        '支持常用公式',
        'assets/icons/svg/doc_sheet.svg',
        () => _createNew(OfficeDocType.spreadsheet),
      ),
      (
        '新建演示',
        '卡片编辑与放映',
        'assets/icons/svg/doc_slides.svg',
        () => _createNew(OfficeDocType.presentation),
      ),
      (
        '随手笔记',
        '待办与会议速记',
        'assets/icons/svg/doc_note.svg',
        () => _createNew(OfficeDocType.note),
      ),
      (
        '扫描转 PDF',
        '多图离线合成',
        'assets/icons/svg/doc_scan.svg',
        _openScanToPdf,
      ),
      (
        '导入文件',
        'DOCX / XLSX / PPTX',
        'assets/icons/svg/doc_folder.svg',
        _importLocalFile,
      ),
    ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text(
            '核心工具 · 无广告无内购',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: tools.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: 1.35,
          ),
          itemBuilder: (_, i) {
            final t = tools[i];
            return Card(
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: t.$4,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      NamedOfficeIcon(svgAsset: t.$3, size: 38),
                      const Spacer(),
                      Text(t.$1, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 2),
                      Text(t.$2, style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11.5)),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 16),
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Text(
            _engineStatus.supportsV18Tools
                ? 'WPS v18.25.2 新版引擎增强工具（已就绪）'
                : 'WPS v18.25.2 新版引擎增强工具（安装 cn.wps.moffice_eng 后可用）',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.document_scanner_outlined, color: AppColors.scanTeal),
                title: const Text('智能文档扫描（v18 rect_detect_v3）'),
                subtitle: const Text('调用新版 TNN 边缘检测相机扫描'),
                trailing: const Icon(Icons.open_in_new, size: 18),
                onTap: () => _launchV18Tool('scan'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.picture_as_pdf_outlined, color: AppColors.pdfRed),
                title: const Text('PDF 编辑与转换'),
                subtitle: const Text('调用原版 v18.25.2 PDF 编辑与转换引擎'),
                trailing: const Icon(Icons.open_in_new, size: 18),
                onTap: () => _launchV18Tool('convert_pdf'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.auto_awesome_outlined, color: AppColors.writerBlue),
                title: const Text('AI 图片提取（OCR）'),
                subtitle: const Text('调用原版 img_ai_extract_activity'),
                trailing: const Icon(Icons.open_in_new, size: 18),
                onTap: () => _launchV18Tool('ai_extract'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.spellcheck_outlined, color: AppColors.sheetGreen),
                title: const Text('AI 文档校对'),
                subtitle: const Text('调用原版 doc_ai_spellcheck_activity'),
                trailing: const Icon(Icons.open_in_new, size: 18),
                onTap: () => _launchV18Tool('ai_spellcheck'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: ListTile(
            leading: const Icon(Icons.cleaning_services_outlined, color: AppColors.brandPrimary),
            title: const Text('重构精简报告'),
            subtitle: const Text('查看从 Office Pro 11.4.1.12 移除的旧组件与图标演进'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const AuditInfoScreen()),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildSettingsTab() {
    final kb = (widget.repository.totalStorageBytes / 1024).toStringAsFixed(1);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Column(
            children: [
              SwitchListTile(
                secondary: const Icon(Icons.dark_mode_outlined),
                title: const Text('深色模式'),
                subtitle: const Text('标准 MD2 深色表面层级'),
                value: widget.repository.isDarkMode,
                onChanged: widget.repository.setDarkMode,
              ),
              const Divider(height: 1),
              SwitchListTile(
                secondary: const Icon(Icons.grid_view_outlined),
                title: const Text('默认网格视图'),
                subtitle: const Text('首页文档卡片双列显示'),
                value: widget.repository.isGridView,
                onChanged: widget.repository.setGridView,
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.format_size_outlined),
                title: const Text('编辑区字号'),
                subtitle: Slider(
                  value: widget.repository.editorFontSize,
                  min: 13,
                  max: 22,
                  divisions: 9,
                  label: '${widget.repository.editorFontSize.toStringAsFixed(0)} px',
                  onChanged: widget.repository.setEditorFontSize,
                ),
                trailing: Text('${widget.repository.editorFontSize.toStringAsFixed(0)}'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ListTile(
                leading: Icon(
                  _engineStatus.installed ? Icons.verified_outlined : Icons.extension_outlined,
                  color: _engineStatus.installed ? AppColors.sheetGreen : AppColors.textGrey,
                ),
                title: const Text('文档处理引擎'),
                subtitle: Text(
                  _engineStatus.installed
                      ? '已连接 ${_engineStatus.displayName ?? _engineStatus.packageName}${_engineStatus.versionName != null ? ' v${_engineStatus.versionName}' : ''}（保存后自动回传同步）'
                      : '未检测到 WPS v18.25.2 (cn.wps.moffice_eng) 或 Office Pro (com.kingsoft.moffice_pro)；安装任一原版包后自动启用完整 Excel / Word / PPT 引擎，当前使用内置 MD2 轻编辑',
                ),
                trailing: IconButton(
                  tooltip: '重新检测',
                  icon: const Icon(Icons.refresh, size: 20),
                  onPressed: () async {
                    final s = await EngineBridge.getStatus();
                    if (mounted) setState(() => _engineStatus = s);
                  },
                ),
              ),
              if (_engineStatus.availableEngines.length > 1) ...[
                const Divider(height: 1),
                ListTile(
                  dense: true,
                  title: const Text('首选引擎包名', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                  subtitle: Text(
                    widget.repository.preferredEnginePackage.isEmpty
                        ? '自动优先最新（WPS v18.25.2）'
                        : widget.repository.preferredEnginePackage,
                    style: const TextStyle(fontSize: 12),
                  ),
                  trailing: DropdownButton<String>(
                    value: widget.repository.preferredEnginePackage,
                    underline: const SizedBox.shrink(),
                    items: [
                      const DropdownMenuItem(value: '', child: Text('自动最新')),
                      ..._engineStatus.availableEngines.map(
                        (e) => DropdownMenuItem(
                          value: e.packageName,
                          child: Text(e.packageName == EngineBridge.v18Package ? 'v18 新版' : 'v11 旧版'),
                        ),
                      ),
                    ],
                    onChanged: (v) {
                      if (v != null) widget.repository.setPreferredEnginePackage(v);
                    },
                  ),
                ),
              ],
              const Divider(height: 1),
              ...EngineOpenMode.values.map(
                (m) => RadioListTile<EngineOpenMode>(
                  value: m,
                  groupValue: widget.repository.engineOpenMode,
                  activeColor: AppColors.brandPrimary,
                  title: Text(m.label, style: const TextStyle(fontSize: 14.5)),
                  subtitle: Text(m.description, style: const TextStyle(fontSize: 12)),
                  onChanged: (v) {
                    if (v != null) widget.repository.setEngineOpenMode(v);
                  },
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.storage_outlined),
                title: const Text('本地工作区占用'),
                trailing: Text('${widget.repository.documents.length} 份 · $kb KB'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.info_outline),
                title: const Text('重构与精简说明'),
                subtitle: const Text('Office Pro 11.4.1.12 → Flutter MD2'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const AuditInfoScreen()),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
