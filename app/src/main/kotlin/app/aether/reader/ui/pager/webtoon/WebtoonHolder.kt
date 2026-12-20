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
	private var initialScrollApplied = false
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
			initialScrollApplied = false
		}
	}

	override fun onReady() {
		binding.ssiv.colorFilter = settings.colorFilter?.toColorFilter()
		if (initialScrollApplied) return
		val restored = scrollToRestore
		val initialScroll = restored ?: when {
			// If a page finishes loading after it has moved above the viewport, keep its
			// bottom at the page boundary; if it is only partly above, compensate by that
			// exact offset instead of jumping straight to the end of the image.
			itemView.bottom <= 0 -> binding.ssiv.getScrollRange()
			itemView.top < 0 -> -itemView.top
			else -> 0
		}
		binding.ssiv.scrollTo(initialScroll)
		scrollToRestore = null
		initialScrollApplied = true
	}

	fun getScrollY() = binding.ssiv.getScroll()

	fun restoreScroll(scroll: Int) {
		if (binding.ssiv.isReady) {
			binding.ssiv.scrollTo(scroll)
			scrollToRestore = null
			initialScrollApplied = true
		} else {
			scrollToRestore = scroll
		}
	}

	override fun onRecycled() {
		super.onRecycled()
		scrollToRestore = null
		initialScrollApplied = false
		boundPageId = null
		boundChapterId = null
	}
}
