import 'package:flutter/material.dart';

import 'screens/home_shell.dart';
import 'services/document_repository.dart';
import 'theme/app_theme.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final repository = DocumentRepository();
  await repository.init();
  runApp(OfficeMd2App(repository: repository));
}

class OfficeMd2App extends StatelessWidget {
  final DocumentRepository repository;

  const OfficeMd2App({super.key, required this.repository});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: repository,
      builder: (context, _) {
        return MaterialApp(
          title: 'Office',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light(),
          darkTheme: AppTheme.dark(),
          themeMode: repository.isDarkMode ? ThemeMode.dark : ThemeMode.light,
          home: HomeShell(repository: repository),
        );
      },
    );
  }
}
