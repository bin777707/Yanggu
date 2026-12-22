#!/usr/bin/env python3
"""Cross-platform CLI for running Aether's real live source parser tests."""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEST_CLASS = "app.aether.parsers.MangaParserTest"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run Aether's application parser against selected live manga sources."
    )
    parser.add_argument("sources", nargs="+", help="MangaParserSource enum names (comma-separated or separate arguments)")
    parser.add_argument("--report", type=pathlib.Path, help="Write a JSON summary report to this path")
    parser.add_argument("--dry-run", action="store_true", help="Print the exact Gradle command without running it")
    parser.add_argument("--no-daemon", action="store_true", help="Pass --no-daemon to Gradle (default)")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    names = []
    for item in args.sources:
        names.extend(part.strip() for part in item.split(",") if part.strip())
    names = list(dict.fromkeys(names))
    if not names:
        print("error: provide at least one source enum name", file=sys.stderr)
        return 2

    wrapper = ROOT / ("gradlew.bat" if os.name == "nt" else "gradlew")
    if not wrapper.is_file():
        print(f"error: Gradle wrapper not found: {wrapper}", file=sys.stderr)
        return 2
    command = [str(wrapper), ":parsers:test", "--tests", TEST_CLASS,
               f"-Daether.sources={','.join(names)}", "--no-daemon"]
    if os.name == "nt":
        command.insert(0, "cmd")
        command.insert(1, "/c")
    if args.dry_run:
        if os.name == "nt":
            print(subprocess.list2cmdline(command))
        else:
            import shlex
            print(shlex.join(command))
        return 0

    started = time.time()
    env = os.environ.copy()
    # GitHub Actions and AI-agent callers can consume ordinary streamed Gradle logs.
    env.setdefault("CI", "true")
    try:
        result = subprocess.run(command, cwd=ROOT, env=env, check=False)
    except OSError as exc:
        print(f"error: could not start Gradle wrapper: {exc}", file=sys.stderr)
        return 2

    results_dir = ROOT / "parsers" / "build" / "test-results" / "test"
    cases = []
    if results_dir.exists():
        for xml_path in results_dir.glob("TEST-*.xml"):
            try:
                root = ET.parse(xml_path).getroot()
            except ET.ParseError:
                continue
            for case in root.iter("testcase"):
                failure = case.find("failure")
                error = case.find("error")
                problem = failure if failure is not None else error
                cases.append({
                    "name": case.get("name"),
                    "class": case.get("classname"),
                    "status": "failed" if problem is not None else "passed",
                    "message": problem.get("message") if problem is not None else None,
                })
    report = {
        "sources": names,
        "test_class": TEST_CLASS,
        "exit_code": result.returncode,
        "duration_seconds": round(time.time() - started, 2),
        "tests": cases,
        "summary": {
            "passed": sum(c["status"] == "passed" for c in cases),
            "failed": sum(c["status"] == "failed" for c in cases),
        },
    }
    rendered = json.dumps(report, ensure_ascii=False, indent=2)
    if args.report:
        output = args.report if args.report.is_absolute() else ROOT / args.report
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(rendered + "\n", encoding="utf-8")
        print(f"\nJSON report: {output}")
    print(f"\nSource check summary: {report['summary']['passed']} passed, {report['summary']['failed']} failed; Gradle exit {result.returncode}.")
    if result.returncode == 0 and not cases:
        print("error: Gradle succeeded but produced no JUnit testcase results; refusing to report a false pass.", file=sys.stderr)
        return 3
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
