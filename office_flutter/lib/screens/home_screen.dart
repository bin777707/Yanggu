import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../models/office_file.dart';
import 'editor_screen.dart';

class HomeScreen extends StatefulWidget {
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode> onThemeChanged;

  const HomeScreen({
    super.key,
    required this.themeMode,
    required this.onThemeChanged,
  });

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _currentIndex = 0;
  bool _gridView = false;
  String _query = '';
  OfficeFileKind? _selectedKind;

  final List<OfficeFile> _files = [
    OfficeFile(
      id: 'welcome',
      name: '产品需求.docx',
      kind: OfficeFileKind.document,
      sizeBytes: 248000,
      modifiedAt: DateTime(2026, 12, 24, 9, 30),
      isFavorite: true,
      content: '产品需求\n\n1. 简化文档管理\n2.保留常用Office格式\n3.清理不再使用的功能',
    ),
    OfficeFile(
      id: 'budget',
      name: '2026预算.xlsx',
      kind: OfficeFileKind.spreadsheet,
      sizeBytes: 1024000,
      modifiedAt: DateTime(2026, 12, 23, 16, 20),
    ),
    OfficeFile(
      id: 'report',
      name: '项目汇报.pptx',
      kind: OfficeFileKind.presentation,
      sizeBytes: 4800000,
      modifiedAt: DateTime(2026, 12, 22, 14, 5),
    ),
    OfficeFile(
      id: 'manual',
      name: '使用说明.pdf',
      kind: OfficeFileKind.pdf,
      sizeBytes: 780000,
      modifiedAt: DateTime(2026, 12, 20, 11, 45),
    ),
  ];

  List<OfficeFile> get _visibleFiles {
    final query = _query.trim().toLowerCase();
    return _files.where((file) {
      final matchesQuery = query.isEmpty ||
          file.name.toLowerCase().contains(query);
      final matchesKind =
          _selectedKind == null || file.kind == _selectedKind;
      return matchesQuery && matchesKind;
    }).toList();
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _openEditor(OfficeFile file) async {
    final content = await Navigator.of(context).push<String>(
      MaterialPageRoute<String>(
        builder: (_) => EditorScreen(file: file),
      ),
    );
    if (!mounted) return;
    if (content == null) return;
    setState(() {
      final index = _files.indexWhere((item) => item.id == file.id);
      if (index >= 0) {
        _files[index] = _files[index].copyWith(
          content: content,
          modifiedAt: DateTime.now(),
        );
      }
    });
    _showMessage('已保存');
  }

  void _openFile(OfficeFile file) {
    if (file.kind == OfficeFileKind.document ||
        file.kind == OfficeFileKind.other) {
      _openEditor(file);
    } else {
      _showMessage('已选择 ${file.name}');
    }
  }

  Future<void> _pickFile() async {
    try {
      final result = await FilePicker.platform.pickFiles();
      if (!mounted) return;
      if (result == null || result.files.isEmpty) return;
      final picked = result.files.first;
      final now = DateTime.now();
      final file = OfficeFile(
        id: 'import-${now.microsecondsSinceEpoch}',
        name: picked.name,
        kind: OfficeFileKindX.fromPath(picked.name),
        sizeBytes: picked.size ?? 0,
        modifiedAt: now,
      );
      setState(() => _files.insert(0, file));
      _showMessage('已添加 ${file.name}');
    } on Exception catch (error) {
      if (!mounted) return;
      _showMessage('无法读取文件：$error');
    }
  }

  void _toggleFavorite(OfficeFile file) {
    setState(() {
      final index = _files.indexWhere((item) => item.id == file.id);
      if (index >= 0) {
        _files[index] = _files[index].copyWith(
          isFavorite: !file.isFavorite,
        );
      }
    });
  }

  Future<OfficeFileKind?> _pickNewDocumentKind() {
    return showModalBottomSheet<OfficeFileKind>(
      context: context,
      builder: (sheetContext) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
                child: Text(
                  '新建文档',
                  style: Theme.of(sheetContext).textTheme.titleLarge,
                ),
              ),
              ListTile(
                leading: const Icon(Icons.description_outlined),
                title: const Text('文本文档'),
                onTap: () => Navigator.of(sheetContext).pop(
                  OfficeFileKind.document,
                ),
              ),
              ListTile(
                leading: const Icon(Icons.table_chart_outlined),
                title: const Text('表格'),
                onTap: () => Navigator.of(sheetContext).pop(
                  OfficeFileKind.spreadsheet,
                ),
              ),
              ListTile(
                leading: const Icon(Icons.slideshow_outlined),
                title: const Text('演示文稿'),
                onTap: () => Navigator.of(sheetContext).pop(
                  OfficeFileKind.presentation,
                ),
              ),
              ListTile(
                leading: const Icon(Icons.edit_note_outlined),
                title: const Text('纯文本'),
                onTap: () => Navigator.of(sheetContext).pop(
                  OfficeFileKind.other,
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _showNewDocumentSheet() async {
    final kind = await _pickNewDocumentKind();
    if (!mounted) return;
    if (kind == null) return;
    final now = DateTime.now();
    final file = OfficeFile(
      id: 'new-${now.microsecondsSinceEpoch}',
      name: '未命名${kind.label}',
      kind: kind,
      modifiedAt: now,
    );
    setState(() => _files.insert(0, file));
    if (kind == OfficeFileKind.document || kind == OfficeFileKind.other) {
      _openEditor(file);
    } else {
      _showMessage('已创建 ${file.name}');
    }
  }

  Widget _sectionTitle(String title) {
    return Text(
      title,
      style: Theme.of(context).textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
    );
  }

  Widget _quickAction(
    IconData icon,
    String label,
    VoidCallback onTap,
  ) {
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 28,
                color: Theme.of(context).colorScheme.primary,
              ),
              const SizedBox(height: 8),
              Text(label),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildFileTile(OfficeFile file) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 12,
          vertical: 4,
        ),
        leading: CircleAvatar(
          backgroundColor: file.kind.color.withOpacity(0.12),
          foregroundColor: file.kind.color,
          child: Icon(file.kind.icon),
        ),
        title: Text(
          file.name,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        subtitle: Text(
          '${file.kind.label} · ${file.formattedSize} · ${file.formattedDate}',
        ),
        trailing: IconButton(
          tooltip: '收藏',
          onPressed: () => _toggleFavorite(file),
          icon: Icon(
            file.isFavorite
                ? Icons.star_rounded
                : Icons.star_border_rounded,
            color: file.isFavorite
                ? Theme.of(context).colorScheme.primary
                : null,
          ),
        ),
        onTap: () => _openFile(file),
      ),
    );
  }

  Widget _buildFileCard(OfficeFile file) {
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => _openFile(file),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(file.kind.icon, color: file.kind.color),
                  const Spacer(),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    onPressed: () => _toggleFavorite(file),
                    icon: Icon(
                      file.isFavorite
                          ? Icons.star_rounded
                          : Icons.star_border_rounded,
                    ),
                  ),
                ],
              ),
              const Spacer(),
              Text(
                file.name,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 4),
              Text(
                '${file.kind.label} · ${file.formattedSize}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildRecentPage() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          '欢迎回来',
          style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
        ),
        const SizedBox(height: 20),
        _sectionTitle('快速操作'),
        const SizedBox(height: 12),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 12,
          crossAxisSpacing: 12,
          childAspectRatio: 1.35,
          children: [
            _quickAction(
              Icons.add_circle_outline,
              '新建',
              () => _showNewDocumentSheet(),
            ),
            _quickAction(
              Icons.folder_open_outlined,
              '打开',
              () => _pickFile(),
            ),
            _quickAction(
              Icons.picture_as_pdf_outlined,
              'PDF',
              () => _showMessage('PDF 文件已集中在文件列表中'),
            ),
            _quickAction(
              Icons.search_outlined,
              '搜索',
              () => setState(() => _currentIndex = 1),
            ),
          ],
        ),
        const SizedBox(height: 24),
        _sectionTitle('最近文件'),
        const SizedBox(height: 10),
        ..._files.take(4).map(_buildFileTile),
      ],
    );
  }

  Widget _filterChip(String label, OfficeFileKind? kind) {
    final selected = kind == null
        ? _selectedKind == null
        : _selectedKind == kind;
    return ChoiceChip(
      label: Text(label),
      selected: selected,
      onSelected: (value) {
        setState(() => _selectedKind = value ? kind : null);
      },
    );
  }

  Widget _buildFilesPage() {
    final files = _visibleFiles;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: TextField(
            onChanged: (value) => setState(() => _query = value),
            decoration: InputDecoration(
              hintText: '搜索文件',
              prefixIcon: const Icon(Icons.search_outlined),
              suffixIcon: _query.isEmpty
                  ? null
                  : IconButton(
                      onPressed: () => setState(() => _query = ''),
                      icon: const Icon(Icons.close_outlined),
                    ),
            ),
          ),
        ),
        SizedBox(
          height: 48,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            children: [
              _filterChip('全部', null),
              const SizedBox(width: 8),
              ...OfficeFileKind.values.map((kind) {
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: _filterChip(kind.label, kind),
                );
              }),
            ],
          ),
        ),
        Expanded(
          child: files.isEmpty
              ? const Center(child: Text('没有匹配的文件'))
              : _gridView
                  ? GridView.count(
                      crossAxisCount: 2,
                      childAspectRatio: 0.85,
                      padding: const EdgeInsets.all(16),
                      mainAxisSpacing: 12,
                      crossAxisSpacing: 12,
                      children: files.map(_buildFileCard).toList(),
                    )
                  : ListView(
                      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                      children: files.map(_buildFileTile).toList(),
                    ),
        ),
      ],
    );
  }

  Widget _toolTile(
    IconData icon,
    String title,
    String subtitle,
    VoidCallback onTap,
  ) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        leading: Icon(icon, color: Theme.of(context).colorScheme.primary),
        title: Text(title),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_right),
        onTap: onTap,
      ),
    );
  }

  Widget _buildToolsPage() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _sectionTitle('核心工具'),
        const SizedBox(height: 14),
        _toolTile(
          Icons.folder_open_outlined,
          '导入文件',
          '从设备选择文档、表格、演示或 PDF',
          () => _pickFile(),
        ),
        _toolTile(
          Icons.add_circle_outline,
          '新建文档',
          '创建一个新的本地文档',
          () => _showNewDocumentSheet(),
        ),
        _toolTile(
          Icons.dark_mode_outlined,
          '外观设置',
          '切换浅色或深色主题',
          () => setState(() => _currentIndex = 3),
        ),
      ],
    );
  }

  Widget _buildSettingsPage() {
    final isDark = widget.themeMode == ThemeMode.dark;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Row(
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(14),
                  child: Image.asset(
                    'assets/icons/office_10x.png',
                    width: 64,
                    height: 64,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Office',
                        style: Theme.of(context)
                            .textTheme
                            .titleLarge
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      const Text('Flutter 界面重构 · v1.0.0'),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: SwitchListTile(
            title: const Text('深色模式'),
            subtitle: const Text('在浅色和深色界面之间切换'),
            value: isDark,
            onChanged: (value) {
              widget.onThemeChanged(
                value ? ThemeMode.dark : ThemeMode.light,
              );
            },
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: ListTile(
            leading: const Icon(Icons.info_outline),
            title: const Text('关于'),
            subtitle: const Text('基于老版 Office 需求重新构建的轻量界面'),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          tooltip: '最近打开',
          onPressed: () => setState(() => _currentIndex = 0),
          icon: ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.asset(
              'assets/icons/office_10x.png',
              width: 32,
              height: 32,
            ),
          ),
        ),
        title: const Text('Office'),
        actions: [
          IconButton(
            tooltip: '切换网格或列表',
            onPressed: () => setState(() => _gridView = !_gridView),
            icon: Icon(
              _gridView ? Icons.view_list_outlined : Icons.grid_view_outlined,
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: IndexedStack(
          index: _currentIndex,
          children: [
            _buildRecentPage(),
            _buildFilesPage(),
            _buildToolsPage(),
            _buildSettingsPage(),
          ],
        ),
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (index) => setState(() => _currentIndex = index),
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.history_outlined),
            label: '最近',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.folder_outlined),
            label: '文件',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.build_outlined),
            label: '工具',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.settings_outlined),
            label: '设置',
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        tooltip: '新建',
        onPressed: () => _showNewDocumentSheet(),
        child: const Icon(Icons.add),
      ),
    );
  }
}
