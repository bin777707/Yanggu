import 'dart:ui';

import 'package:flutter/material.dart';

import 'screens/home_shell.dart';
import 'services/crash_logger.dart';
import 'services/document_repository.dart';
import 'theme/app_theme.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  FlutterError.onError = (details) {
    FlutterError.presentError(details);
    AppCrashLogger.recordError('FlutterError', details.exception, details.stack, fatal: true);
  };
  PlatformDispatcher.instance.onError = (error, stack) {
    AppCrashLogger.recordError('PlatformDispatcher', error, stack, fatal: true);
    return false;
  };

  await AppCrashLogger.checkpoint('main() start');
  final repository = DocumentRepository();
  await repository.init();
  await AppCrashLogger.checkpoint('repository.init() done');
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
