package app.aether.reader.ui.pager

import android.os.Bundle
import android.view.View
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.activityViewModels
import androidx.viewbinding.ViewBinding
import app.aether.core.prefs.ReaderAnimation
import app.aether.core.ui.BaseFragment
import app.aether.core.ui.widgets.ZoomControl
import app.aether.core.util.ext.isAnimationsEnabled
import app.aether.core.util.ext.observe
import app.aether.reader.ui.ReaderState
import app.aether.reader.ui.ReaderViewModel

abstract class BaseReaderFragment<B : ViewBinding> : BaseFragment<B>(), ZoomControl.ZoomControlListener {

	protected val viewModel by activityViewModels<ReaderViewModel>()

	protected var readerAdapter: BaseReaderAdapter<*>? = null
		private set

	override fun onViewBindingCreated(binding: B, savedInstanceState: Bundle?) {
		super.onViewBindingCreated(binding, savedInstanceState)
		readerAdapter = onCreateAdapter()

		viewModel.content.observe(viewLifecycleOwner) {
			// Determine which state to use for restoring position:
			// - content.state: explicitly set state (e.g., after mode switch or chapter change)
			// - getCurrentState(): current reading position saved in SavedStateHandle
			val currentState = viewModel.getCurrentState()
			val pendingState = when {
				// If content.state is null and we have pages, use getCurrentState
				it.state == null
					&& it.pages.isNotEmpty()
					&& readerAdapter?.hasItems != true -> currentState

				// use currentState only if it matches the current pages (to avoid the error message)
				readerAdapter?.hasItems != true
					&& it.state != currentState
					&& currentState != null
					&& it.pages.any { page -> page.chapterId == currentState.chapterId } -> currentState

				// Otherwise, use content.state (normal flow, mode switch, chapter change)
				else -> it.state
			}
			// An empty content emission must not blank the reader while the loader still
			// holds the pages that were just loaded for the pending chapter (transient
			// clear emissions and racing updates otherwise dead-end in the error snackbar).
			val pages = if (it.pages.isEmpty() && pendingState != null) {
				viewModel.getChapterPages(pendingState.chapterId)
					.mapIndexed { i, page -> ReaderPage(page, i, pendingState.chapterId) }
					.ifEmpty { it.pages }
			} else {
				it.pages
			}
			onPagesChanged(pages, pendingState)
		}
	}

	override fun onApplyWindowInsets(v: View, insets: WindowInsetsCompat): WindowInsetsCompat = insets

	override fun onPause() {
		super.onPause()
		viewModel.saveCurrentState(getCurrentState())
	}

	override fun onDestroyView() {
		viewModel.saveCurrentState(getCurrentState())
		readerAdapter = null
		super.onDestroyView()
	}

	protected fun requireAdapter() = checkNotNull(readerAdapter) {
		"Adapter was not created or already destroyed"
	}

	protected fun isAnimationEnabled(): Boolean {
		return context?.isAnimationsEnabled == true && viewModel.pageAnimation.value != ReaderAnimation.NONE
	}

	abstract fun switchPageBy(delta: Int)

	abstract fun switchPageTo(position: Int, smooth: Boolean)

	open fun scrollBy(delta: Int, smooth: Boolean): Boolean = false

	/**
	 * Position of the pending reading state inside [pages]: exact page → first page of the
	 * same chapter → first page overall. A stale saved state (chapter ids changed since the
	 * history was written) must degrade to reading from the top instead of dead-ending with
	 * an error snackbar and a stuck position. Returns -1 only when there are no pages at all.
	 */
	protected fun resolveRestorePosition(pages: List<ReaderPage>, pendingState: ReaderState): Int {
		val exact = pages.indexOfFirst {
			it.chapterId == pendingState.chapterId && it.index == pendingState.page
		}
		if (exact != -1) return exact
		val sameChapter = pages.indexOfFirst { it.chapterId == pendingState.chapterId }
		if (sameChapter != -1) return sameChapter
		return if (pages.isEmpty()) -1 else 0
	}

	abstract fun getCurrentState(): ReaderState?

	protected abstract fun onCreateAdapter(): BaseReaderAdapter<*>

	protected abstract suspend fun onPagesChanged(pages: List<ReaderPage>, pendingState: ReaderState?)
}
