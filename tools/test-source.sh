#!/usr/bin/env bash
# Run all live parser checks against one or more MangaParserSource enum names.
set -euo pipefail
if [[ $# -lt 1 ]]; then
  echo "Usage: $0 SOURCE_NAME[,SOURCE_NAME...]" >&2
  echo "Example: $0 HITOMILA,MANGADEX" >&2
  exit 2
fi
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
exec ./gradlew :parsers:test --tests app.aether.parsers.MangaParserTest "-Daether.sources=$1" --no-daemon
