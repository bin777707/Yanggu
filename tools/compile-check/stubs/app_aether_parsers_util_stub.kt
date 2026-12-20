@file:Suppress("unused", "UNUSED_PARAMETER", "IMPLICIT_NOTHING_TYPE_ARGUMENT_AGAINST_NOTHING_EXPECTED_TYPE")

package app.aether.parsers.util

import app.aether.parsers.model.MangaChapter

public fun Collection<MangaChapter>.findById(chapterId: Long): MangaChapter? =
    throw UnsupportedOperationException()

public inline fun <C : R, R : CharSequence?> C?.ifNullOrEmpty(defaultValue: () -> R): R =
    throw UnsupportedOperationException()

public fun <T : CharSequence> T.nullIfEmpty(): T? = throw UnsupportedOperationException()

public fun Number.formatSimple(): String = throw UnsupportedOperationException()
