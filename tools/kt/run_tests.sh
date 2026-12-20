#!/bin/bash
# Compiles and runs the pure-JVM unit tests for the reader temp-file logic.
# Needs the Kotlin compiler jars in $KTC (default /home/user/.cache/build-env/ktc); see get_kotlin.sh.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
KTC="${KTC:-/home/user/.cache/build-env/ktc}"
OUT="$(mktemp -d)"
java -cp "$KTC/kce.jar:$KTC/stdlib.jar:$KTC/reflect.jar:$KTC/script-runtime.jar:$KTC/daemon.jar:$KTC/trove4j.jar:$KTC/annotations.jar:$KTC/coroutines.jar" \
  org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -jvm-target 17 \
  -cp "$KTC/stdlib.jar:$KTC/coroutines.jar:$KTC/annotations.jar" -d "$OUT" \
  "$ROOT/app/src/main/kotlin/app/aether/reader/domain/TempPageFiles.kt" \
  "$ROOT/tools/kt/tests/TempPageFilesTest.kt"
java -cp "$OUT:$KTC/stdlib.jar:$KTC/coroutines.jar" TempPageFilesTestKt
