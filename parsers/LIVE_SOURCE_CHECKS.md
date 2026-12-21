# Live source checks

The checks call the **same generated `MangaParserSource` parsers** used by the application (`MangaLoaderContextMock.newParserInstance`) and exercise list, pagination, search, tags/filters, locale, detail/chapter parsing, page/image requests, favicon, domain redirects, and link resolution. There is no parallel reimplementation of parser behavior, so results diagnose the app parser itself.

## Run locally

Requires a JDK supported by the Gradle build and network access to the selected websites:

```bash
./tools/test-source.sh HITOMILA
./tools/test-source.sh HITOMILA,MANGADEX
```

The names are enum constants from generated `MangaParserSource` (not display titles). The checks are live and some sites may rate-limit or temporarily block automated traffic. Run one source at a time when troubleshooting. No selected source means no live tests; ordinary unit tests do not accidentally fan out to every site.

## Run on GitHub Actions

Use **Actions → Live source checks → Run workflow** and supply one or more enum names, e.g. `HITOMILA`. CI installs Java and runs the same parser tests; JUnit XML results are retained as an artifact, including failures that may indicate site outage, parser breakage, network filtering, or rate limiting. A single transient run is not enough evidence to remove a source: retry later and inspect which individual checks fail.

## Interpret before changing/removing a source

- A persistent inability to load the source's root/list and zero usable manga is evidence of a dead source; verify with a second run before removal.
- Empty search/filter results can reflect no matches or site changes. Confirm list, filter options, and a known manga separately.
- HTTP errors/timeouts and image-host blocking can be transient/network-specific. Re-run and distinguish source host from CDN/image failures.
- Sources with working list/details/pages and working filters should be left unchanged. In particular, do not modify HITOMI unless a reproducible failure appears.

The test harness deliberately does not auto-delete or rewrite parser code based on a test outcome. Source removal/fixes require examining the failing parser and confirming the site behavior first.
