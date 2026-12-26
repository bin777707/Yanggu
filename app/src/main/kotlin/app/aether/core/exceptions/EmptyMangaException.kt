package app.aether.core.exceptions

import app.aether.details.ui.pager.EmptyMangaReason
import app.aether.parsers.model.Manga

class EmptyMangaException(
    val reason: EmptyMangaReason?,
    val manga: Manga,
    cause: Throwable?
) : IllegalStateException(cause)
