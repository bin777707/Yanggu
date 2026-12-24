import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:office_md2/main.dart';
import 'package:office_md2/services/document_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('OfficeMd2App renders 4 MD2 tabs and starter documents', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final repo = DocumentRepository();
    await repo.init();

    await tester.pumpWidget(OfficeMd2App(repository: repo));
    await tester.pumpAndSettle();

    expect(find.byType(BottomNavigationBar), findsOneWidget);
    expect(find.text('最近'), findsOneWidget);
    expect(find.text('文件'), findsOneWidget);
    expect(find.text('工具'), findsOneWidget);
    expect(find.text('设置'), findsOneWidget);
    expect(find.text('Office MD2 使用指南'), findsOneWidget);

    await tester.tap(find.text('工具'));
    await tester.pumpAndSettle();
    expect(find.text('核心工具 · 无广告无内购'), findsOneWidget);

    await tester.tap(find.text('设置'));
    await tester.pumpAndSettle();
    expect(find.text('深色模式'), findsOneWidget);
  });
}
