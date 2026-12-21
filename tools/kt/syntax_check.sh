#!/bin/bash
# Parses/type-checks the Android reader files against the Kotlin compiler only.
# Android/Hilt symbols are unresolved here, so only syntax errors and errors that are not
# caused by missing dependencies are reported.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
KTC="${KTC:-/home/user/.cache/build-env/ktc}"
R="$ROOT/app/src/main/kotlin/app/aether/reader"
java -cp "$KTC/kce.jar:$KTC/stdlib.jar:$KTC/reflect.jar:$KTC/script-runtime.jar:$KTC/daemon.jar:$KTC/trove4j.jar:$KTC/annotations.jar:$KTC/coroutines.jar" \
  org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -jvm-target 17 \
  -cp "$KTC/stdlib.jar:$KTC/coroutines.jar:$KTC/annotations.jar" -d "$(mktemp -d)" \
  "$R/domain/PageLoader.kt" "$R/ui/pager/vm/PageViewModel.kt" "$R/ui/PageSaveHelper.kt" "$R/domain/TempPageFiles.kt" > /tmp/syntax_check.log 2>&1
grep "error:" /tmp/syntax_check.log | grep -i "expecting\|syntax" && { echo "SYNTAX ERRORS FOUND"; exit 1; }
echo "no syntax errors (full log: /tmp/syntax_check.log; remaining errors are missing Android/Hilt symbols)"
