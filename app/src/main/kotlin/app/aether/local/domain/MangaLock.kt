package app.aether.local.domain

import app.aether.core.util.MultiMutex
import app.aether.parsers.model.Manga
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class MangaLock @Inject constructor() : MultiMutex<Manga>()
