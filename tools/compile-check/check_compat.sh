#!/usr/bin/env bash
# Compile-check the tachiyomi-compat module (Kotlin type-checking against the
# stub classpath in ./stubs). No Android SDK or Gradle is required — only the
# npm "kotlin-compiler" distribution and a JDK (e.g. jdk4py).
#
# Usage:
#   KOTLINC_DIR=/path/to/kotlinc tools/compile-check/check_compat.sh
set -u
cd "$(dirname "$0")/../.."

KOTLINC_DIR="${KOTLINC_DIR:-/tmp/aether/toolchain/kotlinc}"
JAVA_BIN="${JAVA_HOME:+$JAVA_HOME/bin/}java"
if ! command -v "${JAVA_BIN}" >/dev/null 2>&1; then
    JAVA_BIN="$(/tmp/aether/venv/bin/python -c 'import jdk4py; print(jdk4py.JAVA)' 2>/dev/null || true)"
fi
if [ -z "${JAVA_BIN}" ] || [ ! -x "${JAVA_BIN}" ]; then
    # Fall back to jdk4py from the default venv location.
    JAVA_BIN="$(/tmp/aether/venv/bin/python -c 'import jdk4py; print(jdk4py.JAVA)' 2>/dev/null || true)"
fi
if [ -z "${JAVA_BIN}" ] || [ ! -x "${JAVA_BIN}" ]; then
    echo "No JDK found (set JAVA_HOME or install jdk4py into /tmp/aether/venv)" >&2
    exit 2
fi
export JAVA_HOME="$(dirname "$(dirname "$JAVA_BIN")")"
export PATH="$JAVA_HOME/bin:$PATH"

OUT=/tmp/aether/compile-check-out
rm -rf "$OUT"

STUB_SOURCES=$(find tools/compile-check/stubs -name '*.kt' -o -name '*.java' | sort)
MODEL_SOURCES="
    parsers/src/main/kotlin/app/aether/parsers/InternalParsersApi.kt
    parsers/src/main/kotlin/app/aether/parsers/model/Manga.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaChapter.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaPage.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaTag.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaSource.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaState.kt
    parsers/src/main/kotlin/app/aether/parsers/model/ContentRating.kt
    parsers/src/main/kotlin/app/aether/parsers/model/SortOrder.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaListFilter.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaListFilterCapabilities.kt
    parsers/src/main/kotlin/app/aether/parsers/model/MangaListFilterOptions.kt
    parsers/src/main/kotlin/app/aether/parsers/model/ContentType.kt
    parsers/src/main/kotlin/app/aether/parsers/model/Demographic.kt
    parsers/src/main/kotlin/app/aether/parsers/model/Constants.kt
    parsers/src/main/kotlin/app/aether/parsers/model/WordSet.kt
"
COMPAT_SOURCES=$(find tachiyomi-compat/src/main/java -name '*.kt' | sort)

echo "== kotlinc: $(basename "$KOTLINC_DIR") with $JAVA_BIN"
"$KOTLINC_DIR/bin/kotlinc" \
    -jvm-target 11 \
    -opt-in=kotlin.time.ExperimentalTime \
    -d "$OUT" \
    $STUB_SOURCES $MODEL_SOURCES $COMPAT_SOURCES 2>&1 | tee /tmp/aether/compile-check.log
status=${PIPESTATUS[0]}

if [ "$status" -eq 0 ]; then
    echo "== COMPILE CHECK PASSED"
else
    echo "== COMPILE CHECK FAILED (exit $status)"
fi
exit "$status"
