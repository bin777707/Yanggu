import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';

import '../models/office_document.dart';
import '../services/crash_logger.dart';
import '../services/document_repository.dart';
import '../services/engine_bridge.dart';
import '../services/intent_bridge.dart';
import '../theme/app_theme.dart';
import '../widgets/doc_type_icon.dart';
import '../widgets/document_tile.dart';
import '../widgets/new_document_sheet.dart';
import 'tools/audit_info_screen.dart';
import 'tools/crash_log_screen.dart';
import 'tools/doc_info_screen.dart';

/// Clean 4-tab Material Design 2 launcher shell (ZERO crippled built-in editors):
/// 1. 最近 (Recent + Search + Type Filter Chips + Grid/List Toggle)
/// 2. 文件 (Local Folders + Starred + Verbatim Device Import)
/// 3. 工具 (Direct launchers for all 22 verified WPS v18.25.2 exported activities)
/// 4. 设置 (Theme, Grid View, Installed Native Engine Switcher, Binary Audit Report)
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
    _checkPendingCrash();
  }

  Future<void> _checkPendingCrash() async {
    final pending = await AppCrashLogger.hasPendingCrash();
    if (pending && mounted) {
      Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => const CrashLogScreen(autoFromCrash: true)),
      );
    }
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
    await _openDocument(doc);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _openDocument(OfficeDocument doc) async {
    final path = await widget.repository.ensureLocalFilePath(doc);
    if (path == null) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('本地文件不存在，请重新导入')),
      );
      return;
    }

    if (_engineStatus.installed) {
      final res = await EngineBridge.openWithOriginalEngine(
        path: path,
        extension: doc.extension,
        readOnly: doc.type == OfficeDocType.pdf,
        preferredPackage: widget.repository.preferredEnginePackage,
      );
      if (res.ok) return;
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('原版引擎拉起失败：${res.error ?? '未知错误'}，正在改用系统打开方式')),
      );
    } else {
      if (!mounted) return;
      final goChooser = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('未检测到原版 Office 引擎'),
          content: const Text(
            '已彻底移除残缺的内置轻编辑器。为完整保留 Excel / Word / PPT / PDF 原版排版与公式逻辑，请安装：\n\n'
            '• WPS Office v18.25.2（cn.wps.moffice_eng，推荐，64位）\n'
            '• 或 Office Pro v11.4.1.12（com.kingsoft.moffice_pro）\n\n'
            '现在要改用系统其他应用打开此文件吗？',
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.brandPrimary,
                foregroundColor: Colors.white,
              ),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('系统打开'),
            ),
          ],
        ),
      );
      if (goChooser != true) return;
    }

    final chooser = await EngineBridge.openSystemChooser(path: path, extension: doc.extension);
    if (!mounted) return;
    if (!chooser.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('无法打开文件${chooser.error != null ? '（${chooser.error}）' : ''}')),
      );
    }
  }

  Future<void> _openWithSystemChooser(OfficeDocument doc) async {
    final path = await widget.repository.ensureLocalFilePath(doc);
    if (path == null) return;
    final res = await EngineBridge.openSystemChooser(path: path, extension: doc.extension);
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('无法唤起系统打开方式${res.error != null ? '（${res.error}）' : ''}')),
      );
    }
  }

  Future<void> _launchV18Tool(String toolId, {OfficeDocument? doc}) async {
    String? path;
    if (doc != null) {
      path = await widget.repository.ensureLocalFilePath(doc);
    }
    final res = await EngineBridge.launchEngineTool(
      toolId: toolId,
      path: path,
      extension: doc?.extension,
    );
    if (!mounted) return;
    if (!res.ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.error ?? '请先安装 WPS v18.25.2 (cn.wps.moffice_eng)')),
      );
    }
  }

  Future<void> _importLocalFile() async {
    final res = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: [
        'docx', 'doc', 'wps', 'rtf', 'odt',
        'xlsx', 'xls', 'xlsm', 'et', 'csv', 'ods',
        'pptx', 'ppt', 'dps', 'odp',
        'pdf', 'txt', 'md', 'json', 'xml', 'log',
      ],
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
      SnackBar(content: Text('已导入「${doc.title}」（原字节完整保留）')),
    );
    await _openDocument(doc);
  }

  void _showNewSheet() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (_) => NewDocumentSheet(
        onNativeNewDoc: () => _launchV18Tool('new_doc'),
        onImportFile: _importLocalFile,
        onNativeScan: () => _launchV18Tool('scan'),
        onNativeImg2Pdf: () => _launchV18Tool('img2pdf'),
        onNativePdfHome: () => _launchV18Tool('pdf_home'),
        onNativeScanQr: () => _launchV18Tool('scan_qr'),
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
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: DocTypeIcon(type: doc.type, size: 36),
                title: Text(doc.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                subtitle: Text('${doc.extension.toUpperCase()} · ${doc.displaySize} · ${doc.folder}'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.verified_outlined, color: AppColors.brandPrimary),
                title: const Text('用原版引擎打开'),
                subtitle: Text(
                  _engineStatus.installed
                      ? '直连 ${_engineStatus.displayName ?? _engineStatus.packageName}'
                      : '需安装 WPS v18.25.2 或 Office Pro v11.4.1.12',
                ),
                onTap: () {
                  Navigator.pop(ctx);
                  _openDocument(doc);
                },
              ),
              ListTile(
                leading: const Icon(Icons.open_in_new_outlined),
                title: const Text('用系统其他应用打开'),
                onTap: () {
                  Navigator.pop(ctx);
                  _openWithSystemChooser(doc);
                },
              ),
              if (_engineStatus.supportsV18Tools) ...[
                const Divider(height: 1),
                if (doc.type == OfficeDocType.pdf) ...[
                  ListTile(
                    leading: const Icon(Icons.edit_document, color: AppColors.pdfRed),
                    title: const Text('原版 PDF 编辑'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('pdf_edit', doc: doc);
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.swap_horiz_outlined, color: AppColors.writerBlue),
                    title: const Text('PDF 转 Word'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('pdf2word', doc: doc);
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.draw_outlined, color: AppColors.brandPrimary),
                    title: const Text('PDF 签名'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('pdf_sign', doc: doc);
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.chat_outlined, color: AppColors.scanTeal),
                    title: const Text('AI ChatPDF 对话'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('pdf_chat', doc: doc);
                    },
                  ),
                ] else ...[
                  ListTile(
                    leading: const Icon(Icons.picture_as_pdf_outlined, color: AppColors.pdfRed),
                    title: const Text('原版导出为 PDF'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('doc2pdf', doc: doc);
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.image_outlined, color: AppColors.slidesOrange),
                    title: const Text('原版转长图'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('doc2longpic', doc: doc);
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.auto_awesome_outlined, color: AppColors.writerBlue),
                    title: const Text('AI 文档摘要'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('doc_summary', doc: doc);
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.spellcheck_outlined, color: AppColors.sheetGreen),
                    title: const Text('AI 文档校对'),
                    onTap: () {
                      Navigator.pop(ctx);
                      _launchV18Tool('ai_spellcheck', doc: doc);
                    },
                  ),
                ],
              ],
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
              ListTile(
                leading: const Icon(Icons.share_outlined),
                title: const Text('分享原文件'),
                onTap: () async {
                  Navigator.pop(ctx);
                  if (doc.localPath != null && await File(doc.localPath!).exists()) {
                    await Share.shareXFiles([XFile(doc.localPath!)], text: doc.title);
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
                        child: Image.asset('assets/icons/app_icon_192.png', width: 28, height: 28),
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
                  tooltip: '导入或新建',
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
              hintText: '搜索文件名、扩展名或目录...',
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
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 32),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.folder_open_outlined, size: 58, color: Colors.grey.shade400),
                        const SizedBox(height: 12),
                        Text(
                          _searchCtrl.text.isEmpty ? '导入本地文档或调用原版引擎新建' : '暂无匹配文档',
                          style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w600),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          '已移除残缺轻编辑，所有 DOCX / XLSX / PPTX / PDF 均原字节交给 WPS v18.25.2 或 Office Pro 处理',
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall?.copyWith(height: 1.4),
                        ),
                        const SizedBox(height: 16),
                        Wrap(
                          spacing: 10,
                          runSpacing: 8,
                          alignment: WrapAlignment.center,
                          children: [
                            ElevatedButton.icon(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: AppColors.brandPrimary,
                                foregroundColor: Colors.white,
                              ),
                              onPressed: _importLocalFile,
                              icon: const Icon(Icons.file_open_outlined, size: 18),
                              label: const Text('导入文件'),
                            ),
                            OutlinedButton.icon(
                              onPressed: () => _launchV18Tool('new_doc'),
                              icon: const Icon(Icons.add, size: 18),
                              label: const Text('WPS 新建'),
                            ),
                          ],
                        ),
                      ],
                    ),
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
    final quickGrid = [
      ('原版新建', 'NewDocAction', 'assets/icons/svg/doc_writer.svg', () => _launchV18Tool('new_doc')),
      ('智能扫描 v3', 'rect_detect_v3', 'assets/icons/svg/doc_scan.svg', () => _launchV18Tool('scan')),
      ('PDF 主页', '阅读 / 批注 / 整理', 'assets/icons/svg/doc_pdf.svg', () => _launchV18Tool('pdf_home')),
      ('扫二维码', 'ScanQrCodeAction', 'assets/icons/svg/doc_text.svg', () => _launchV18Tool('scan_qr')),
      ('全部文档', 'AllDocAction', 'assets/icons/svg/doc_folder.svg', () => _launchV18Tool('all_docs')),
      ('导入本地文件', '原字节直连引擎', 'assets/icons/svg/doc_sheet.svg', _importLocalFile),
    ];

    final pdfTools = [
      (Icons.edit_document, AppColors.pdfRed, 'PDF 编辑', 'cn.wps.pdf_edit_activity', 'pdf_edit'),
      (Icons.swap_horiz_outlined, AppColors.writerBlue, 'PDF 转 Word', 'cn.wps.pdf2word_activity', 'pdf2word'),
      (Icons.draw_outlined, AppColors.brandPrimary, 'PDF 签名', 'cn.wps.pdf_sign_activity', 'pdf_sign'),
      (Icons.assignment_outlined, AppColors.slidesOrange, 'PDF 填表', 'cn.wps.pdf_fill_form_activity', 'pdf_fill_form'),
      (Icons.picture_as_pdf_outlined, AppColors.pdfRed, '文档转 PDF', 'cn.wps.doc2pdf_activity', 'doc2pdf'),
      (Icons.collections_outlined, AppColors.scanTeal, '图片转 PDF', 'cn.wps.img2pdf_activity', 'img2pdf'),
      (Icons.view_stream_outlined, AppColors.slidesOrange, '文档转长图 / 图片', 'cn.wps.doc2longpic_activity', 'doc2longpic'),
      (Icons.build_outlined, AppColors.textGrey, '原版 PDF / 文档工具箱', 'ConvertPdfMainActivity', 'convert_pdf'),
    ];

    final aiTools = [
      (Icons.chat_outlined, AppColors.scanTeal, 'AI ChatPDF 对话', 'cn.wps.pdf_chat_activity', 'pdf_chat'),
      (Icons.summarize_outlined, AppColors.writerBlue, 'AI 文档摘要', 'cn.wps.doc_summary_activity', 'doc_summary'),
      (Icons.spellcheck_outlined, AppColors.sheetGreen, 'AI 文档校对', 'cn.wps.doc_ai_spellcheck_activity', 'ai_spellcheck'),
      (Icons.auto_awesome_outlined, AppColors.brandPrimary, 'AI 图片提取（OCR）', 'cn.wps.img_ai_extract_activity', 'ai_extract'),
      (Icons.translate_outlined, AppColors.slidesOrange, 'AI 图片翻译', 'cn.wps.img_translate_activity', 'img_translate'),
      (Icons.record_voice_over_outlined, AppColors.pdfRed, 'PDF 朗读', 'cn.wps.pdf_read_aloud_activity', 'pdf_read_aloud'),
    ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Text(
            _engineStatus.supportsV18Tools
                ? '原版引擎工具 · WPS v18.25.2 已就绪'
                : '原版引擎工具 · 安装 WPS v18.25.2 (cn.wps.moffice_eng) 后直接调用',
            style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: quickGrid.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            crossAxisSpacing: 12,
            mainAxisSpacing: 12,
            childAspectRatio: 1.38,
          ),
          itemBuilder: (_, i) {
            final t = quickGrid[i];
            return Card(
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: t.$4,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      NamedOfficeIcon(svgAsset: t.$3, size: 36),
                      const Spacer(),
                      Text(t.$1, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 2),
                      Text(t.$2, style: Theme.of(context).textTheme.bodySmall?.copyWith(fontSize: 11)),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
        const SizedBox(height: 16),
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text('PDF 与格式转换（v18.25.2 导出入口）', style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700)),
        ),
        Card(
          child: Column(
            children: [
              for (var i = 0; i < pdfTools.length; i++) ...[
                if (i > 0) const Divider(height: 1),
                ListTile(
                  leading: Icon(pdfTools[i].$1, color: pdfTools[i].$2),
                  title: Text(pdfTools[i].$3),
                  subtitle: Text(pdfTools[i].$4, style: const TextStyle(fontSize: 11.5)),
                  trailing: const Icon(Icons.open_in_new, size: 18),
                  onTap: () => _launchV18Tool(pdfTools[i].$5),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Text('AI 与扫描增强（v18.25.2 导出入口）', style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700)),
        ),
        Card(
          child: Column(
            children: [
              for (var i = 0; i < aiTools.length; i++) ...[
                if (i > 0) const Divider(height: 1),
                ListTile(
                  leading: Icon(aiTools[i].$1, color: aiTools[i].$2),
                  title: Text(aiTools[i].$3),
                  subtitle: Text(aiTools[i].$4, style: const TextStyle(fontSize: 11.5)),
                  trailing: const Icon(Icons.open_in_new, size: 18),
                  onTap: () => _launchV18Tool(aiTools[i].$5),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: ListTile(
            leading: const Icon(Icons.analytics_outlined, color: AppColors.brandPrimary),
            title: const Text('逆向分析与引擎架构'),
            subtitle: const Text('查看 v18.25.2 / v11.4.1.12 二进制分析与 22 个已接入入口'),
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
                title: const Text('原版文档引擎'),
                subtitle: Text(
                  _engineStatus.installed
                      ? '已直连 ${_engineStatus.displayName ?? _engineStatus.packageName}${_engineStatus.versionName != null ? ' v${_engineStatus.versionName}' : ''}（保存自动回传）'
                      : '未检测到 WPS v18.25.2 (cn.wps.moffice_eng) 或 Office Pro (com.kingsoft.moffice_pro)；已彻底移除内置假编辑器',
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
                leading: const Icon(Icons.bug_report_outlined, color: AppColors.brandPrimary),
                title: const Text('崩溃检查与诊断日志'),
                subtitle: const Text('一键复制 Log 发回定位问题'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => const CrashLogScreen()),
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.info_outline),
                title: const Text('逆向分析与引擎架构'),
                subtitle: const Text('WPS v18.25.2 / Office Pro v11.4.1.12'),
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
