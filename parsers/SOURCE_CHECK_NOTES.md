# Source check findings

All results below are from the live `MangaParserTest` suite on a GitHub-hosted runner using the project's parser context. Runner/network challenges are **not** treated as evidence that a website is dead. Do not remove sources based on these observations alone.

## 2026-12-21

- **HITOMILA**: list / core operations ran; filters failed with HTTP 503 on `https://hitomi.la/alltags-c.html`, `alltags-z.html`, and `alltags-p.html`. Link resolution saw a 404 for the sampled gallery JS URL. The details check also rejected a sampled manga because its description was null. These can be stale/random samples or temporary source/CDN response problems; consistent with the user's instruction, no Hitomi parser change was made.
- **MANGAFIRE_EN**: list/filter, locale, details, domain, and favicon checks were blocked by the project's Cloudflare detector on `https://mangafire.to/` and `/filter`. This demonstrates that the automated runner did not get through Cloudflare; it does not establish that the site is down or that parsing selectors are broken.
- **MANGADEX**: list/filter parsing received a successful HTTP response that was not JSON (`A JSONObject text must begin with '{'`). This is consistent with a challenge/interstitial or non-JSON upstream response. Do not claim the site is dead until the response is confirmed from a normal client/network.
- **BATOTO**: the parser followed `bato.to` to `coda-cj.jp/closed.html?from=bato.to`, with page title `THIS WEBSITE HAS BEEN CLOSED`. List, filters, links, and domain checks consequently failed. This is explicit site closure, not a transient parser/network symptom. The BatoTo parser was removed from the source catalog; no other source code was changed as part of that removal.

The parser suite also contains unrelated pre-existing utility tests with redacted URL fixtures and a generated-file test that expects `out/test/resources` to exist. The live-source workflow now selects `MangaParserTest` specifically, so those unrelated tests do not contaminate source health results.
