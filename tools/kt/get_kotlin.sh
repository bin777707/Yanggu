#!/bin/bash
# Downloads the Kotlin compiler jars (Kotlin 2.2.10) used by run_tests.sh and syntax_check.sh.
KTC="${KTC:-/home/user/.cache/build-env/ktc}"; mkdir -p "$KTC"; cd "$KTC"
M=https://repo1.maven.org/maven2; K=2.2.10; C=1.10.2
get(){ [ -s "$2" ] || curl -sfL --max-time 120 -o "$2" "$1" || echo "FAIL $1"; }
get $M/org/jetbrains/kotlin/kotlin-compiler-embeddable/$K/kotlin-compiler-embeddable-$K.jar kce.jar
get $M/org/jetbrains/kotlin/kotlin-stdlib/$K/kotlin-stdlib-$K.jar stdlib.jar
get $M/org/jetbrains/kotlin/kotlin-script-runtime/$K/kotlin-script-runtime-$K.jar script-runtime.jar
get $M/org/jetbrains/kotlin/kotlin-reflect/1.6.10/kotlin-reflect-1.6.10.jar reflect.jar
get $M/org/jetbrains/kotlin/kotlin-daemon-embeddable/$K/kotlin-daemon-embeddable-$K.jar daemon.jar
get $M/org/jetbrains/intellij/deps/trove4j/1.0.20200330/trove4j-1.0.20200330.jar trove4j.jar
get $M/org/jetbrains/kotlinx/kotlinx-coroutines-core-jvm/$C/kotlinx-coroutines-core-jvm-$C.jar coroutines.jar
get $M/org/jetbrains/annotations/13.0/annotations-13.0.jar annotations.jar
echo done
