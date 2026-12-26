package app.aether.reader.ui.pager.webtoon

import android.view.View
import androidx.lifecycle.LifecycleOwner
import app.aether.core.exceptions.resolve.ExceptionResolver
import app.aether.core.os.NetworkState
import app.aether.databinding.ItemPageWebtoonBinding
import app.aether.reader.domain.PageLoader
import app.aether.reader.ui.config.ReaderSettings
import app.aether.reader.ui.pager.BasePageHolder

class WebtoonHolder(
	owner: LifecycleOwner,
	binding: ItemPageWebtoonBinding,
	loader: PageLoader,
	readerSettingsProducer: ReaderSettings.Producer,
	networkState: NetworkState,
	exceptionResolver: ExceptionResolver,
) : BasePageHolder<ItemPageWebtoonBinding>(
	binding = binding,
	loader = loader,
	readerSettingsProducer = readerSettingsProducer,
	networkState = networkState,
	exceptionResolver = exceptionResolver,
	lifecycleOwner = owner,
) {

	override val ssiv = binding.ssiv

	private var scrollToRestore: Int? = null
	private var lastAppliedGeneration = -1
	private var boundPageId: Long? = null
	private var boundChapterId: Long? = null

	init {
		bindingInfo.progressBar.setVisibilityAfterHide(View.GONE)
	}

	override fun onBind(data: app.aether.reader.ui.pager.ReaderPage) {
		if (data.id != boundPageId || data.chapterId != boundChapterId) {
			boundPageId = data.id
			boundChapterId = data.chapterId
			scrollToRestore = null
			lastAppliedGeneration = -1
		}
	}

	override fun onReady() {
		binding.ssiv.colorFilter = settings.colorFilter?.toColorFilter()
		// A holder can be rebound to the same page (retry / config change / setImage) and get
		// a fresh onReady with reset geometry. Keying on the image generation, not a boolean,
		// guarantees we re-align scroll exactly once for each new image.
		val generation = binding.ssiv.imageGeneration
		if (generation == lastAppliedGeneration) return
		lastAppliedGeneration = generation
		val target = scrollToRestore ?: computeInitialScroll()
		binding.ssiv.scrollTo(target)
		scrollToRestore = null
	}

	private fun computeInitialScroll(): Int {
		// itemView.top/bottom may be stale when onReady fires from a decode callback while the
		// holder is being laid out; fall back to the current scroll instead of jumping.
		if (itemView.height == 0) return binding.ssiv.getScroll()
		val range = binding.ssiv.getScrollRange()
		return when {
			itemView.bottom <= 0 -> range
			itemView.top < 0 -> (-itemView.top).coerceAtMost(range)
			else -> binding.ssiv.getScroll()
		}
	}

	fun getScrollY() = binding.ssiv.getScroll()

	fun restoreScroll(scroll: Int) {
		if (binding.ssiv.isReady) {
			binding.ssiv.scrollTo(scroll)
			scrollToRestore = null
			lastAppliedGeneration = binding.ssiv.imageGeneration
		} else {
			scrollToRestore = scroll
		}
	}

	override fun onRecycled() {
		super.onRecycled()
		scrollToRestore = null
		lastAppliedGeneration = -1
		boundPageId = null
		boundChapterId = null
	}
}
