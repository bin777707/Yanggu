import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:office_flutter/main.dart';

Future<void> usePhoneSurface(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(400, 800));
  addTearDown(() => tester.binding.setSurfaceSize(null));
}

void main() {
  testWidgets('opens the Office home screen and searches files', (
    WidgetTester tester,
  ) async {
    await usePhoneSurface(tester);
    await tester.pumpWidget(const OfficeApp());
    await tester.pumpAndSettle();

    expect(find.text('Office'), findsWidgets);
    expect(find.text('最近文件'), findsOneWidget);

    await tester.tap(find.text('文件').last);
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byType(TextField).first,
      '预算',
    );
    await tester.pump();

    expect(find.text('2026预算.xlsx'), findsOneWidget);
    expect(find.text('产品需求.docx'), findsNothing);
  });

  testWidgets('creates and edits a plain text document', (
    WidgetTester tester,
  ) async {
    await usePhoneSurface(tester);
    await tester.pumpWidget(const OfficeApp());
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('新建').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('纯文本'));
    await tester.pumpAndSettle();

    expect(find.text('轻量文本编辑器'), findsOneWidget);
    await tester.enterText(
      find.byType(TextField).last,
      '这是一段新内容。',
    );
    await tester.tap(find.byTooltip('保存'));
    await tester.pumpAndSettle();

    expect(find.text('已保存'), findsOneWidget);
    expect(find.text('未命名其他'), findsOneWidget);
  });

  testWidgets('switches between light and dark themes', (
    WidgetTester tester,
  ) async {
    await usePhoneSurface(tester);
    await tester.pumpWidget(const OfficeApp());
    await tester.pumpAndSettle();

    await tester.tap(find.text('设置').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('深色模式'));
    await tester.pumpAndSettle();

    final app = tester.widget<MaterialApp>(find.byType(MaterialApp));
    expect(app.themeMode, ThemeMode.dark);
  });
}
