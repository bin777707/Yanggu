#!/usr/bin/env python3
"""Check whether any manga site treats the Kotatsu / Aether UA differently from a normal browser UA.

For each site that uses UserAgents.KOTATSU in the parsers, request the home page with three
User-Agents (KOTATSU, AETHER, CHROME_DESKTOP) twice each and compare HTTP status + body size.
A difference between KOTATSU/AETHER and CHROME_DESKTOP (that is consistent across runs) would
indicate UA-based filtering. Equal results mean no evidence of blocking from this vantage point.
Caveat: Cloudflare-style challenges and IP blocks appear as the same status for every UA.
"""
import sys
import urllib.request
import urllib.error

UAS = {
    "KOTATSU": "Kotatsu/6.8 (Android 13;;; en)",
    "AETHER": "Aether/9.4.1 (Android 13;;; en)",
    "CHROME_DESKTOP": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36",
}
# Domains taken from the parsers that reference UserAgents.KOTATSU
SITES = [
    "otruyenapi.com", "mimihentai.com", "hentaihvn.com", "cuutruyen.net", "desu.city",
    "assortedscans.com", "arc-relight.com", "yurigarden.com", "hentalk.pw",
]


def probe(url: str, ua: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": ua})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            body = r.read()
            return f"{r.status}/{len(body)}"
    except urllib.error.HTTPError as e:
        return f"{e.code}/{len(e.read() or b'')}"
    except Exception as e:  # network errors
        return f"ERR:{type(e).__name__}"


def main() -> int:
    suspicious = []
    for site in SITES:
        url = f"https://{site}/"
        results = {}
        for name, ua in UAS.items():
            runs = [probe(url, ua) for _ in range(2)]
            results[name] = runs
        print(f"{site:20s} " + "  ".join(f"{n}={'|'.join(v)}" for n, v in results.items()))
        # Signal: a Kotatsu/Aether-only difference, stable across both runs
        k, a, c = (results[n] for n in ("KOTATSU", "AETHER", "CHROME_DESKTOP"))
        if k == a and k != c and k[0] == k[1] and not any(x.startswith("ERR") for x in k + c):
            suspicious.append(site)
    print()
    if suspicious:
        print("POSSIBLE UA-BASED FILTERING:", ", ".join(suspicious))
        return 1
    print("No UA-specific difference detected from this vantage point.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
