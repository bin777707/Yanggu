import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:office_md2/main.dart';
import 'package:office_md2/services/document_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('OfficeMd2App renders pure 4-tab MD2 shell without fake editors', (tester) async {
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
    expect(find.text('导入本地文档或调用原版引擎新建'), findsOneWidget);

    await tester.tap(find.text('工具'));
    await tester.pumpAndSettle();
    expect(find.text('PDF 与格式转换（v18.25.2 导出入口）'), findsOneWidget);

    await tester.tap(find.text('设置'));
    await tester.pumpAndSettle();
    expect(find.text('原版文档引擎'), findsOneWidget);
  });
}
