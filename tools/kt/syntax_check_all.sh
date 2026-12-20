#!/bin/bash
# Parses every Kotlin source under app/src/main/kotlin with the Kotlin compiler (KTC) and reports
# syntax errors only. Missing Android/Hilt/library symbols are expected and ignored here.
# Exit 0 = no syntax errors. Full log: /tmp/syntax_all.log
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
KTC="${KTC:-/home/user/.cache/build-env/ktc}"
LOG=/tmp/syntax_all.log
find "$ROOT/app/src/main/kotlin" -name "*.kt" > /tmp/syntax_all_files.txt
java -Xmx2g -cp "$KTC/kce.jar:$KTC/stdlib.jar:$KTC/reflect.jar:$KTC/script-runtime.jar:$KTC/daemon.jar:$KTC/trove4j.jar:$KTC/annotations.jar:$KTC/coroutines.jar" \
  org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -jvm-target 17 \
  -cp "$KTC/stdlib.jar:$KTC/coroutines.jar:$KTC/annotations.jar" -d "$(mktemp -d)" \
  $(cat /tmp/syntax_all_files.txt) > "$LOG" 2>&1
N=$(grep -cE "error:.*(Expecting|Expected|Unexpected|Syntax error|Unclosed|Unterminated|Missing)" "$LOG")
grep -E "error:.*(Expecting|Expected|Unexpected|Syntax error|Unclosed|Unterminated|Missing)" "$LOG" | head -50
if [ "$N" -gt 0 ]; then echo "SYNTAX ERRORS: $N"; exit 1; fi
echo "no syntax errors in $(wc -l < /tmp/syntax_all_files.txt) files (log: $LOG)"
