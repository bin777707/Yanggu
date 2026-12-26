package app.aether.details.domain

import android.text.Html
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import androidx.core.text.getSpans
import androidx.core.text.parseAsHtml
import coil3.request.CachePolicy
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.runInterruptible
import app.aether.core.model.isLocal
import app.aether.core.nav.MangaIntent
import app.aether.core.parser.CachingMangaRepository
import app.aether.core.parser.MangaDataRepository
import app.aether.core.parser.MangaRepository
import app.aether.core.ui.model.MangaOverride
import app.aether.core.util.ext.sanitize
import app.aether.details.data.MangaDetails
import app.aether.explore.domain.RecoverMangaUseCase
import app.aether.local.data.LocalMangaRepository
import app.aether.local.domain.model.LocalManga
import app.aether.parsers.exception.NotFoundException
import app.aether.parsers.model.Manga
import app.aether.parsers.util.nullIfEmpty
import app.aether.parsers.util.recoverNotNull
import app.aether.parsers.util.runCatchingCancellable
import javax.inject.Inject

class DetailsLoadUseCase @Inject constructor(
	private val mangaDataRepository: MangaDataRepository,
	private val localMangaRepository: LocalMangaRepository,
	private val mangaRepositoryFactory: MangaRepository.Factory,
	private val recoverUseCase: RecoverMangaUseCase,
	private val imageGetter: Html.ImageGetter,
) {

	operator fun invoke(intent: MangaIntent, force: Boolean, preferLocal: Boolean = true, requiredChapterId: Long? = null): Flow<MangaDetails> = flow {
		val manga = requireNotNull(mangaDataRepository.resolveIntent(intent, withChapters = true)) {
			"Cannot resolve intent $intent"
		}
		val override = mangaDataRepository.getOverride(manga.id)
		// Offline/local-first rule: a book that exists on local storage is opened from local
		// storage, without touching any remote parser. This keeps previews, covers, page
		// thumbnails and the reader working with no network at all.
		if (preferLocal && !manga.isLocal) {
			val saved = localMangaRepository.findSavedManga(manga, withDetails = true)
			if (saved != null && (requiredChapterId == null || saved.manga.chapters.orEmpty().any { it.id == requiredChapterId })) {
				// Keep local chapter URLs/source. Never merge a remote chapter list into this session.
				emit(MangaDetails(saved.manga, null, override,
					saved.manga.description?.parseAsHtml(withImages = false), true))
				return@flow
			}
		}
		if (manga.isLocal) {
			loadLocal(manga, override)
			return@flow
		}
		emit(
			MangaDetails(
				manga = manga,
				localManga = null,
				override = override,
				description = manga.description?.parseAsHtml(withImages = false),
				isLoaded = false,
			),
		)
		loadRemote(manga, override, force)
	}.distinctUntilChanged()
		.flowOn(Dispatchers.Default)

	/** Local entry is completely independent of network state and remote parsers. */
	private suspend fun FlowCollector<MangaDetails>.loadLocal(manga: Manga, override: MangaOverride?) {
		val localDetails = localMangaRepository.getDetails(manga)
		emit(MangaDetails(
			manga = localDetails,
			localManga = null,
			override = override,
			description = localDetails.description?.parseAsHtml(withImages = false),
			isLoaded = true,
		))
	}

	/**
	 * Load remote manga + saved one if available
	 * Fall back to local details on remote failure; never turn a readable local book into an error.
	 */
	private suspend fun FlowCollector<MangaDetails>.loadRemote(
		manga: Manga,
		override: MangaOverride?,
		force: Boolean
	) = coroutineScope {
		val remoteDeferred = async {
			getDetails(manga, force)
		}
		val localManga = localMangaRepository.findSavedManga(manga, withDetails = true)
		if (localManga != null) {
			emit(
				MangaDetails(
					manga = manga,
					localManga = localManga,
					override = override,
					description = localManga.manga.description?.parseAsHtml(withImages = false),
					isLoaded = false,
				),
			)
		}
		val remoteResult = remoteDeferred.await()
		val remoteDetails = remoteResult.getOrNull()
		if (remoteDetails == null && localManga != null) {
			emit(MangaDetails(localManga.manga, null, override,
				localManga.manga.description?.parseAsHtml(withImages = false), true))
			return@coroutineScope
		}
		remoteResult.getOrThrow()
		checkNotNull(remoteDetails)
		emit(
			MangaDetails(
				manga = remoteDetails,
				localManga = localManga,
				override = override,
				description = (remoteDetails.description
					?: localManga?.manga?.description)?.parseAsHtml(withImages = true),
				isLoaded = true,
			),
		)
		mangaDataRepository.updateChapters(remoteDetails)
	}

	private suspend fun getDetails(seed: Manga, force: Boolean) = runCatchingCancellable {
		val repository = mangaRepositoryFactory.create(seed.source)
		if (repository is CachingMangaRepository) {
			repository.getDetails(seed, if (force) CachePolicy.WRITE_ONLY else CachePolicy.ENABLED)
		} else {
			repository.getDetails(seed)
		}
	}.recoverNotNull { e ->
		if (e is NotFoundException) {
			recoverUseCase(seed)
		} else {
			null
		}
	}

	private suspend fun String.parseAsHtml(withImages: Boolean): CharSequence? = if (withImages) {
		runInterruptible(Dispatchers.IO) {
			parseAsHtml(imageGetter = imageGetter)
		}.filterSpans()
	} else {
		runInterruptible(Dispatchers.Default) {
			parseAsHtml()
		}.filterSpans().sanitize()
	}.trim().nullIfEmpty()

	private fun Spanned.filterSpans(): Spanned {
		val spannable = SpannableString.valueOf(this)
		val spans = spannable.getSpans<ForegroundColorSpan>()
		for (span in spans) {
			spannable.removeSpan(span)
		}
		return spannable
	}
}
