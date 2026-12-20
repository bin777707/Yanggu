# Notices — tachiyomi-compat

This module contains code adapted from the following Apache-2.0 licensed projects:

## Mihon (https://github.com/mihonapp/mihon)

- `src/main/java/eu/kanade/tachiyomi/source/**` (source-api module)
- `src/main/java/eu/kanade/tachiyomi/util/JsoupExtensions.kt` (source-api module)
- `src/main/java/eu/kanade/tachiyomi/network/{Requests,HttpException,OkHttpExtensions,ProgressListener,ProgressResponseBody}.kt`
  and `network/interceptor/{RateLimitInterceptor,SpecificHostRateLimitInterceptor}.kt` (core/common module)
- `src/main/java/mihon/core/common/extensions/Json.kt` (core/common module)
- `src/main/java/app/aether/compat/tachiyomi/DelegateLastClassLoaderCompat.kt`
  (from `mihon/data/dalvik/DelegateLastClassLoaderCompat.kt`)

## Keiyoushi extensions-source (https://github.com/keiyoushi/extensions-source)

- `src/main/java/androidx/preference/*.java` (stub module, compile-time API stubs for
  `ConfigurableSource` preference screens)
- Manifest metadata conventions (`tachiyomi.extension.*`, `tachiyomix.*`)

Both projects are licensed under the Apache License, Version 2.0. Combined with the
Aether GPL-3.0 code, the resulting distribution remains GPL-3.0. Retain this notice
when redistributing.

Tachiyomi extension APKs loaded by this module are third-party artifacts; they are not
distributed with Aether and remain under their own licenses.
