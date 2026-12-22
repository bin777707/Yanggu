# Source check findings

All results below are from the live `MangaParserTest` suite on a GitHub-hosted runner using the project's parser context. Runner/network challenges are **not** treated as evidence that a website is dead. Do not remove sources based on these observations alone.

## 2026-12-21

- **HITOMILA**: list / core operations ran; filters failed with HTTP 503 on `https://hitomi.la/alltags-c.html`, `alltags-z.html`, and `alltags-p.html`. Link resolution saw a 404 for the sampled gallery JS URL. The details check also rejected a sampled manga because its description was null. These can be stale/random samples or temporary source/CDN response problems; consistent with the user's instruction, no Hitomi parser change was made.
- **MANGAFIRE_EN**: list/filter, locale, details, domain, and favicon checks were blocked by the project's Cloudflare detector on `https://mangafire.to/` and `/filter`. This demonstrates that the automated runner did not get through Cloudflare; it does not establish that the site is down or that parsing selectors are broken.
- **MANGADEX**: the API response is an HTML page titled `MangaDex - Browser verification...` which asks for JavaScript and cookies, rather than JSON. The follow-up probe reproduced the challenge as a 200 response redirect to `/edge/challenge?...`. This confirms the GitHub runner is challenged; it does not show that the app user's normal browser/network is blocked. No source/parser change was made.
- **BATOTO**: the parser followed `bato.to` to `coda-cj.jp/closed.html?from=bato.to`, with page title `THIS WEBSITE HAS BEEN CLOSED`. List, filters, links, and domain checks consequently failed. This is explicit site closure, not a transient parser/network symptom. The BatoTo parser was removed from the source catalog; its dead parser implementation was the only source removed.
- **WEBTOONS_EN**: the live suite passed after repairing two real app/parser mismatches: its parser already had a single-genre route but did not advertise one-tag support through `MangaListFilterCapabilities`, and link resolution handed a URL path to a numeric-ID parser. Single-tag support is now exposed (multiple-tag support remains off), and details derive the title number from `title_no` when resolving a public URL. The GitHub source-check run completed successfully.
- **MANGAPLUSPARSER_EN**: the public homepage returned HTTP 200 and identified itself as MANGA Plus, but API requests to `jumpg-webapi.tokyo-cdn.com/api/title_list/updated?format=json` returned HTTP 403 from the CI runner. This is an API access denial, not evidence the site is closed; no parser change/removal was made.
- **COMICK_FUN**: `comick.io` returned a 200 migration page identifying `comick.dev` as the new home, while the old API returned 522. Updated the configurable domain to `comick.dev` and removed the stale `@Broken("Original site closed")` marker. The app-parser tests confirmed the new API supports list/search/filtering and manga details, so the source is not dead. Remaining live failures expose changed API behavior: some chapter records have no `images` array (record contains `external_type`, `external`, and `previews`, suggesting externally hosted chapters), and the current chapter list contains duplicate chapter numbers within the same branch. Link resolution also returns a valid alternative title rather than the test's old exact expected title. No global weakening of link assertions was retained; further targeted API/schema work is needed before calling the source fully healthy.

### Batch check: five sources (workflow runs `50933920862` and `50961900727`)

The newer run `50961900727` was executed through the new `tools/source-check.py` CLI via the GitHub Actions workflow, validating the CLI-to-Gradle-to-application-parser path. In this run, COMICK_FUN and WEBTOONS_EN had no failure annotations; MANGAFIRE_EN had empty-sample failures; MANGAREADERTO returned HTTP 522; MANHUAGUI timed out. The overall job failed due to those individual checks, not CLI startup; it ran for 6m57s and produced source-specific JUnit failure diagnostics.

One invocation tested **COMICK_FUN, MANGAFIRE_EN, WEBTOONS_EN, MANGAREADERTO, and MANHUAGUI** with the application's `MangaParserTest` suite. This is five distinct parser sources, not a separate HTTP-based reimplementation.

| Source | Result from this run | Action / interpretation |
|---|---|---|
| COMICK_FUN | List/search/details worked on the migrated API, but a sampled multi-tag query returned no entries. The earlier run also found externally hosted chapter records without `images` and duplicate branch/number pairs. | Keep the `comick.dev` migration fix. Empty results for a particular two-tag combination do not prove the filter is broken. External chapters and chapter deduplication remain concrete repair work; not marked healthy yet. |
| MANGAFIRE_EN | Sample-dependent link/details tests had empty collections; the multi-tag test was passed an empty tag set. | Inconclusive, and consistent with the earlier Cloudflare block. No parser change based on empty fixtures or runner filtering. |
| WEBTOONS_EN | No failure annotations for this source in the batch. | Current parser fixes remain in place; no further change. |
| MANGAREADERTO | Multiple checks received HTTP 522 from `mangareader.to`. | Treat as endpoint/runner connectivity failure, not proof of site closure. No removal. |
| MANHUAGUI | Domain, favicon, and locale checks timed out connecting. | Treat as runner/network timeout, not proof of source failure. No removal. |

The source-check run failed overall because some individual source checks failed; results above are per-source. The ComicK domain migration was the repair made from verified migration evidence; this batch adds no additional source-code change because its other errors do not establish a reproducible parser defect. Next checks should continue in batches of at least five sources, prioritizing sites with concrete app-parser evidence rather than treating 522, timeouts, challenges, or empty samples as grounds for removal.

### Batch check: five additional sources via CLI (workflow run `50963093741`)

Run `50963093741` used `tools/source-check.py` for **MANGAFIRE_ES, MANGAFIRE_FR, MANGAFLAME, MANGAFORFREE, and MANGAFOXFULL**. The application parser suite ran for 4m33s.

| Source | Observed result | Decision |
|---|---|---|
| MANGAFIRE_ES | Cloudflare protection on `mangafire.to` (domain, favicon, details) | Runner challenge; don't infer site death or change parser based on it. |
| MANGAFIRE_FR | Same Cloudflare protection on shared `mangafire.to` | Runner challenge; no source-specific conclusion. |
| MANGAFLAME | Details operation raised `AuthRequiredException: Authorization required` | Could reflect source/login policy or parser requirement. Investigate supported auth/config before deciding; not enough to remove. |
| MANGAFORFREE | Details test got an empty collection | Inconclusive sample-dependent failure. |
| MANGAFOXFULL | `/manga/` and `/favicon.ico` returned HTTP 404 (tags, locale, favicon checks) | Concrete stale-route/domain candidate. Not removed yet; repeat and inspect whether the site migrated before changing catalog/parser. |

The overall run failed from these source-level checks; no source was removed or modified on this evidence. MANGAFOXFULL is the best candidate for a focused follow-up because its failures are actual 404 responses rather than runner challenges/timeouts.

### Batch check: five more sources via CLI (workflow run `50963862326`)

Run `50963862326` exercised **COMICEXTRA, COMICSVALLEY, MANGAACTION, MANGADNA, and MANGADOOR** through `tools/source-check.py` and the app parser suite (4m26s).

| Source | Observed result | Decision |
|---|---|---|
| COMICEXTRA | `azcomix.me/favicon.ico` returned 404; another check got an empty collection. Parser still carries `@Broken("Original site closed")`. | Insufficient evidence to remove or restore; verify current site/domain before editing. |
| COMICSVALLEY | Details test hit an empty collection. | Inconclusive sample failure. |
| MANGAACTION | Parser could not find expected `/manga/` root; one HTTP/2 stream reset and an empty sample also occurred. | Likely site-layout/domain change, but no successful page evidence to derive a repair. Keep pending targeted follow-up. |
| MANGADNA | Parser could not find expected root at `https://mangadna.com/manga`. | Concrete layout/route mismatch candidate; verify current page markup before adjusting parser. |
| MANGADOOR | Site returned HTTP 403 on `www.mangadoor.com/manga-list/` and homepage. | Access denial, not evidence of closure; no removal. |

This run failed overall; no source was changed because the available evidence does not yet identify a safe fix or prove a source is fully dead. The most actionable follow-ups are MANGAACTION and MANGADNA root/selector changes, requiring access to actual current HTML rather than guessing selectors.

### Batch check: five more sources via CLI (workflow run `51089687450`)

Run `51089687450` tested **MANGA68, MANGA689, MANGA168, MANGA1ST, and MANGA1K** using the app parser suite (7m56s).

| Source | Observed result | Action |
|---|---|---|
| MANGA68 | Details test received an empty collection. | Inconclusive sample; no change. |
| MANGA689 | HTTP 522 on `/read` and `/read/?order=update&page=1`. | Upstream/runner connectivity issue; no removal. |
| MANGA168 | Connection timed out. | Not evidence of closure; no change. |
| MANGA1ST | Expected Madara root not found at `manga1st.online/manga/`, plus a stream reset. | Potential layout or access issue; needs page evidence before repair. |
| MANGA1K | `manga1k.com` redirected to `expireddomains.com`, whose page identified the expired-domain destination; parser checks also failed on the resulting unrelated domain. | Removed the parser implementation `Manga1k.kt` from the catalog. This is explicit expired-domain evidence, rather than a transient runner challenge. |

Other than the confirmed MANGA1K removal, this batch did not support safe source changes.

The parser suite also contains unrelated pre-existing utility tests with redacted URL fixtures and a generated-file test that expects `out/test/resources` to exist. The live-source workflow now selects `MangaParserTest` specifically, so those unrelated tests do not contaminate source health results.
