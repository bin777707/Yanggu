#!/usr/bin/env python3
"""Aether source-level assertions — r27 web tags + kept r21/r23/r25/r26 fixes."""
import pathlib, sys
R = pathlib.Path("/home/user/Yanggu")
def f(p): return (R / p).read_text(encoding="utf-8", errors="replace")
vm = f("app/src/main/kotlin/app/aether/filter/ui/tags/TagsCatalogViewModel.kt")
repo = f("app/src/main/kotlin/app/aether/compat/tachiyomi/TachiyomiMangaRepository.kt")
fc = f("app/src/main/kotlin/app/aether/filter/ui/FilterCoordinator.kt")
listvm = f("app/src/main/kotlin/app/aether/remotelist/ui/RemoteListViewModel.kt")
throwable = f("app/src/main/kotlin/app/aether/core/util/ext/Throwable.kt")
cf = f("app/src/main/kotlin/app/aether/browser/cloudflare/CloudFlareClient.kt")
resolver = f("app/src/main/kotlin/app/aether/core/exceptions/resolve/ExceptionResolver.kt")
gradle = f("app/build.gradle")
checks = [
 ("suspend fun searchOnlineTags(query: String): List<MangaTag>" in repo, "r27 searchOnlineTags declared"),
 ("/tags.json" in repo, "r27 tags.json endpoint"),
 ('addQueryParameter("search[name_matches]", "*$q*")' in repo, "r27 name_matches query"),
 ('ONLINE_TAG_KEY_PREFIX = "online:"' in repo, "r27 online key prefix"),
 ("awaitSuccess" in repo, "r27 awaitSuccess"),
 ("TachiyomiHttp.client.newCall" in repo, "r27 TachiyomiHttp client"),
 ("suspend fun searchOnlineTags(query: String): List<MangaTag> = runCatching" in fc, "r27 coordinator forwarder"),
 ("import app.aether.compat.tachiyomi.TachiyomiMangaRepository" in fc, "r27 coordinator import"),
 (".debounce(400)" in vm, "r27 query debounce"),
 (".mapLatest { query -> filter.searchOnlineTags(query) }" in vm, "r27 onlineTags flow"),
 ("combine(tags, searchQuery, onlineTags)" in vm, "r27 content merge"),
 ("TachiyomiMangaRepository.ONLINE_TAG_KEY_PREFIX" in vm, "r27 online detection"),
 ('it.title.substringAfter(": ") == value' in vm, "r27 deselect maps back"),
 ('editable.firstOrNull { it.contains("tag", ignoreCase = true) }' in vm, "r27 text-filter preference"),
 ("import kotlinx.coroutines.flow.debounce" in vm and "import kotlinx.coroutines.flow.mapLatest" in vm, "r27 flow imports"),
 ("fun Throwable.asListCloudFlare" in listvm, "r26 list CF translator"),
 ("fun Throwable.isForeignCloudflareProtection" in throwable, "r26 foreign CF detection"),
 ("scheduleReachablePassCheck(" in cf, "r26 verifier schedule"),
 ("CHALLENGE_ASSET_PATHS" in cf, "r26 asset paths"),
 ("is CloudFlareProtectedException -> R.string.captcha_solve" in resolver, "r21 captcha solve"),
 ("isForeignCloudflareProtection() -> R.string.captcha_solve" in resolver, "r26 foreign captcha label"),
 ("tags: StateFlow<List<ListModel>>" in vm, "r23 dual tag sources"),
 ("keiyoushi/extensions" in f("app/src/main/kotlin/app/aether/core/prefs/AppSettings.kt"), "r25 built-in repo url"),
 ("AETHER_KEYSTORE_FILE" in gradle, "signing keystore env"),
]
# --- r27b: extension install fix ---
loader = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/TachiyomiExtensionLoader.kt")
frag = f("app/src/main/kotlin/app/aether/settings/tachiyomi/TachiyomiSourcesFragment.kt")
checks += [
 ("EXTENSION_PACKAGE_PREFIX" in loader and "startsWith(EXTENSION_PACKAGE_PREFIX)" in loader, "r27b extension package-name fallback"),
 (".exceptionOrNull()" in frag and 'append(reason)' in frag, "r27b install error surfaced"),
]

# --- r28: built-in bilibili sources + repo trim ---
builtin = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/builtin/BilibiliMangaSource.kt")
crypto = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/builtin/BilibiliCrypto.kt")
registry = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/TachiyomiExtensionRegistry.kt")
settings = f("app/src/main/kotlin/app/aether/core/prefs/AppSettings.kt")
checks += [
 ("BilibiliMangaSource(\"哔哩漫画\")" in builtin and "BilibiliMangaSource(\"bilibili漫画\")" in builtin, "r28 two built-in sources"),
 ("twirp/comic.v1.Comic" in builtin, "r28 twirp endpoint"),
 ("object UltraSign" in crypto and "object ImageCipher" in crypto and "object BytesData" in crypto and "object M2" in crypto, "r28 crypto stack"),
 ("BilibiliBuiltin.install" in registry and "BilibiliBuiltin.createExtension" in registry, "r28 registry injection"),
 ("LittleSurvival" not in settings and "dddinmx" not in settings, "r28 repo trim"),
 ("keiyoushi/extensions/repo" in settings, "r28 keiyoushi kept"),
]

# --- r29: completeness fixes ---
src2 = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/builtin/BilibiliMangaSource.kt")
dto2 = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/builtin/BilibiliDtos.kt")
crypto2 = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/builtin/BilibiliCrypto.kt")
netmod = f("app/src/main/kotlin/app/aether/core/network/NetworkModule.kt")
checks += [
 ("isInFree: Boolean = true" in dto2, "r29 is_in_free defaults true"),
 ("sortedBy { it.ord }" in src2, "r29 reading order"),
 ("getBoolean(SHOW_LOCKED_PREF, true)" in src2, "r29 show locked by default"),
 ('IMAGE_QUALITY_DEFAULT = "@1100w.webp"' in src2, "r29 webp quality"),
 ("BilibiliImageCrypto.imageInterceptor" in src2, "r29 source client decrypt"),
 ("object BilibiliImageCrypto" in crypto2 and "val imageInterceptor" in crypto2, "r29 shared key pair"),
 ("BilibiliImageCrypto.imageInterceptor" in netmod, "r29 host image client decrypt"),
 ("override fun imageRequest" in src2, "r29 image cookie"),
]

# --- r30: built-in baozimh source ---
baoz = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/builtin/BaozimhSource.kt")
baozp = f("tachiyomi-compat/src/main/java/app/aether/compat/tachiyomi/builtin/BaozimhParser.kt")
checks += [
 ("class BaozimhSource" in baoz and "SOURCE_ID = 8960219712623152374L" in baoz, "r30 baozimh source + id"),
 ("object BaozimhBuiltin" in baoz and "BaozimhBuiltin.createExtension" in registry, "r30 baozimh registered"),
 ("baozimh_android/1.0.31" in baoz, "r30 site app UA"),
 ("object BaozimhParser" in baozp and "parsePages" in baozp and "parseChapters" in baozp, "r30 html parser"),
 ("compareByDescending" not in baozp, "r31 baozimh chapters stored ascending"),
]

fails = []
for ok, label in checks:
    print(("OK  " if ok else "FAIL") + " | " + label)
    if not ok: fails.append(label)
print(f"{len(checks) - len(fails)}/{len(checks)} OK")
sys.exit(1 if fails else 0)
