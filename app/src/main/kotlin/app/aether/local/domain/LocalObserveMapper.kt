package app.aether.local.domain

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.onStart
import app.aether.core.model.isLocal
import app.aether.local.data.index.LocalMangaIndex
import app.aether.parsers.model.Manga

abstract class LocalObserveMapper<E : Any, R : Any>(
	private val localMangaIndex: LocalMangaIndex,
) {

	protected fun Flow<Collection<E>>.mapToLocal() = onStart {
		localMangaIndex.updateIfRequired()
	}.mapLatest {
		it.mapToLocal()
	}

	/** Keeps only entries that exist on local storage; others are dropped. */
	private suspend fun Collection<E>.mapToLocal(): List<R> = coroutineScope {
		val dispatcher = Dispatchers.IO.limitedParallelism(6)
		map { item ->
			val m = toManga(item)
			async(dispatcher) {
				val mapped = if (m.isLocal) {
					m
				} else {
					localMangaIndex.get(m.id, withDetails = false)?.manga
				}
				mapped?.let { mm -> toResult(item, mm) }
			}
		}.awaitAll().filterNotNull()
	}

	/**
	 * Local-first mapping that never drops entries: a book that exists on local storage is
	 * replaced by its local instance (local cover URL/source), while everything else is kept
	 * as is. Use this for full lists (favourites/history) where filtering would hide items.
	 */
	protected fun Flow<Collection<E>>.mapPreferLocal() = onStart {
		localMangaIndex.updateIfRequired()
	}.mapLatest {
		it.mapPreferLocal()
	}

	private suspend fun Collection<E>.mapPreferLocal(): List<R> = coroutineScope {
		val dispatcher = Dispatchers.IO.limitedParallelism(6)
		map { item ->
			val m = toManga(item)
			async(dispatcher) {
				val mapped = if (m.isLocal) {
					m
				} else {
					localMangaIndex.get(m.id, withDetails = false)?.manga ?: m
				}
				toResult(item, mapped)
			}
		}.awaitAll()
	}

	protected abstract fun toManga(e: E): Manga

	protected abstract fun toResult(e: E, manga: Manga): R
}
