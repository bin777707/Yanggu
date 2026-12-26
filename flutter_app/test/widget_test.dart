import 'package:aether_flutter/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('desktop shell shows library tab and segmented views', (
    tester,
  ) async {
    await tester.pumpWidget(const AetherApp());
    await tester.pumpAndSettle();

    expect(find.text('书库'), findsWidgets);
    expect(find.text('网格'), findsOneWidget);
    expect(find.text('雾港夜话'), findsWidgets);
  });

  testWidgets('phone portrait shell uses bottom bar and no overflow', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(390, 844);
    addTearDown(tester.view.reset);

    await tester.pumpWidget(const AetherApp());
    await tester.pumpAndSettle();

    expect(find.text('探索'), findsWidgets);
    expect(find.text('设定'), findsWidgets);
    expect(find.text('列表'), findsOneWidget);
  });
}
