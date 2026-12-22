# Cross-platform live source-check CLI

`tools/source-check.py` runs the **same Kotlin `MangaParserTest`** used by the app's parser test suite. It does not implement a second HTTP scraper, so test behavior stays aligned with the application parser and test context.

## Requirements

- Python 3.8 or newer
- A Java version supported by the repository's Gradle build (CI configures Java 8 and 17)
- Network access to the manga sites under test and the Gradle dependency repositories

## Run locally

From the repository root:

```sh
python tools/source-check.py HITOMILA
python tools/source-check.py COMICK_FUN,WEBTOONS_EN MANGAFIRE_EN
python tools/source-check.py --report reports/live-sources.json HITOMILA,MANGAPLUSPARSER_EN
```

Windows PowerShell:

```powershell
py -3 tools/source-check.py HITOMILA
py -3 tools/source-check.py COMICK_FUN,WEBTOONS_EN MANGAFIRE_EN --report reports/live-sources.json
```

The CLI selects `:parsers:test --tests app.aether.parsers.MangaParserTest` and passes `-Daether.sources=...`; it returns Gradle's exit code (zero only when the selected tests pass). The optional JSON report collects each JUnit testcase result from `parsers/build/test-results/test/` and includes the selected names, duration, summary, and failure messages. If Gradle exits successfully but no JUnit testcases were produced, the CLI fails closed with exit code 3 rather than presenting an empty report as a pass. Use `--dry-run` to inspect the invocation without network/build activity.

## AI-agent and GitHub Actions use

Agents can invoke it like any other process and consume streamed Gradle output, the process exit code, and optionally the JSON file. GitHub Actions can use:

```yaml
- uses: actions/setup-python@v5
  with:
    python-version: '3.11'
- uses: actions/setup-java@v5
  with:
    distribution: temurin
    java-version: '17'
- run: python tools/source-check.py COMICK_FUN,WEBTOONS_EN,MANGAFIRE_EN --report source-results.json
- if: always()
  uses: actions/upload-artifact@v4
  with:
    name: live-source-results
    path: source-results.json
```

Use multiple names in a batch to reduce CI setup overhead. The Gradle test invokes the actual parser code. Network blocks, bot challenges, and transient upstream errors must be distinguished from reproducible parser defects; a failed check alone is not proof that a source is dead.
