package app.aether.core.parser

import android.content.Context
import androidx.annotation.AnyThread
import androidx.collection.ArrayMap
import dagger.hilt.android.qualifiers.ApplicationContext
import app.aether.core.cache.MemoryContentCache
import app.aether.core.model.LocalMangaSource
import app.aether.core.model.MangaSourceInfo
import app.aether.core.model.TestMangaSource
import app.aether.core.model.UnknownMangaSource
import app.aether.core.parser.external.ExternalMangaRepository
import app.aether.core.parser.external.ExternalMangaSource
import app.aether.local.data.LocalMangaRepository
import app.aether.parsers.MangaLoaderContext
import app.aether.parsers.model.Manga
import app.aether.parsers.model.MangaChapter
import app.aether.parsers.model.MangaListFilter
import app.aether.parsers.model.MangaListFilterCapabilities
import app.aether.parsers.model.MangaListFilterOptions
import app.aether.parsers.model.MangaPage
import app.aether.parsers.model.MangaParserSource
import app.aether.parsers.model.MangaSource
import app.aether.parsers.model.SortOrder
import java.lang.ref.WeakReference
import javax.inject.Inject
import javax.inject.Singleton

interface MangaRepository {

	val source: MangaSource

	val sortOrders: Set<SortOrder>

	var defaultSortOrder: SortOrder

	val filterCapabilities: MangaListFilterCapabilities

	suspend fun getList(offset: Int, order: SortOrder?, filter: MangaListFilter?): List<Manga>

	suspend fun getDetails(manga: Manga): Manga

	suspend fun getPages(chapter: MangaChapter): List<MangaPage>

	suspend fun getPageUrl(page: MangaPage): String

	suspend fun getFilterOptions(): MangaListFilterOptions

	suspend fun getRelated(seed: Manga): List<Manga>

	suspend fun find(manga: Manga): Manga? {
		val list = getList(0, SortOrder.RELEVANCE, MangaListFilter(query = manga.title))
		return list.find { x -> x.id == manga.id }
	}

	@Singleton
	class Factory @Inject constructor(
		@ApplicationContext private val context: Context,
		private val localMangaRepository: LocalMangaRepository,
		private val loaderContext: MangaLoaderContext,
		private val contentCache: MemoryContentCache,
		private val mirrorSwitcher: MirrorSwitcher,
	) {

		private val cache = ArrayMap<MangaSource, WeakReference<MangaRepository>>()

		@AnyThread
		fun create(source: MangaSource): MangaRepository {
			when (source) {
				is MangaSourceInfo -> return create(source.mangaSource)
				LocalMangaSource -> return localMangaRepository
				UnknownMangaSource -> return EmptyMangaRepository(source)
			}
			cache[source]?.get()?.let { return it }
			return synchronized(cache) {
				cache[source]?.get()?.let { return it }
				val repository = createRepository(source)
				if (repository != null) {
					cache[source] = WeakReference(repository)
					repository
				} else {
					EmptyMangaRepository(source)
				}
			}
		}

		private fun createRepository(source: MangaSource): MangaRepository? = when (source) {
			is MangaParserSource -> ParserMangaRepository(
				parser = loaderContext.newParserInstance(source),
				cache = contentCache,
				mirrorSwitcher = mirrorSwitcher,
			)

			TestMangaSource -> TestMangaRepository(
				loaderContext = loaderContext,
				cache = contentCache,
			)

			is ExternalMangaSource -> if (source.isAvailable(context)) {
				ExternalMangaRepository(
					contentResolver = context.contentResolver,
					source = source,
					cache = contentCache,
				)
			} else {
				EmptyMangaRepository(source)
			}

			is app.aether.compat.tachiyomi.TachiyomiMangaSource -> {
				val delegate = runCatching {
					app.aether.compat.tachiyomi.TachiyomiExtensionRegistry.delegateFor(source)
						as? eu.kanade.tachiyomi.source.Source
				}.getOrNull()
				if (delegate != null) {
					app.aether.compat.tachiyomi.TachiyomiMangaRepository(
						tachiSource = source,
						delegate = delegate,
						cache = contentCache,
					)
				} else {
					EmptyMangaRepository(source)
				}
			}

			else -> null
		}
	}
}
