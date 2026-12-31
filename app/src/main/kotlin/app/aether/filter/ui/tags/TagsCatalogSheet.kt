package app.aether.filter.ui.tags

import android.os.Bundle
import android.text.Editable
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.TextView
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.viewModels
import dagger.hilt.android.AndroidEntryPoint
import dagger.hilt.android.lifecycle.withCreationCallback
import app.aether.core.ui.dialog.buildAlertDialog
import app.aether.core.ui.dialog.setEditText
import app.aether.core.nav.AppRouter
import app.aether.core.ui.list.OnListItemClickListener
import app.aether.core.ui.sheet.AdaptiveSheetBehavior
import app.aether.core.ui.sheet.AdaptiveSheetCallback
import app.aether.core.ui.sheet.BaseAdaptiveSheet
import app.aether.core.ui.util.DefaultTextWatcher
import app.aether.core.util.ext.consumeAll
import app.aether.core.util.ext.observe
import app.aether.databinding.SheetTagsBinding
import app.aether.filter.ui.FilterCoordinator
import app.aether.filter.ui.model.TagCatalogItem

@AndroidEntryPoint
class TagsCatalogSheet : BaseAdaptiveSheet<SheetTagsBinding>(),
	OnListItemClickListener<TagCatalogItem>,
	DefaultTextWatcher,
	AdaptiveSheetCallback,
	View.OnFocusChangeListener,
	TextView.OnEditorActionListener {

	private val viewModel by viewModels<TagsCatalogViewModel>(
		extrasProducer = {
			defaultViewModelCreationExtras.withCreationCallback<TagsCatalogViewModel.Factory> { factory ->
				factory.create(
					filter = FilterCoordinator.require(this),
					isExcludeTag = requireArguments().getBoolean(AppRouter.KEY_EXCLUDE),
				)
			}
		},
	)

	override fun onCreateViewBinding(inflater: LayoutInflater, container: ViewGroup?): SheetTagsBinding {
		return SheetTagsBinding.inflate(inflater, container, false)
	}

	override fun onViewBindingCreated(binding: SheetTagsBinding, savedInstanceState: Bundle?) {
		super.onViewBindingCreated(binding, savedInstanceState)
		val adapter = TagsCatalogAdapter(this)
		binding.recyclerView.adapter = adapter
		binding.recyclerView.setHasFixedSize(true)
		binding.editSearch.setText(viewModel.searchQuery.value)
		binding.editSearch.addTextChangedListener(this)
		binding.editSearch.onFocusChangeListener = this
		binding.editSearch.setOnEditorActionListener(this)
		viewModel.content.observe(viewLifecycleOwner, adapter)
		addSheetCallback(this, viewLifecycleOwner)
		disableFitToContents()
	}

	override fun onApplyWindowInsets(v: View, insets: WindowInsetsCompat): WindowInsetsCompat {
		val typeBask = WindowInsetsCompat.Type.systemBars()
		val barsInsets = insets.getInsets(typeBask)
		viewBinding?.recyclerView?.setPadding(
			barsInsets.left,
			barsInsets.top,
			barsInsets.right,
			barsInsets.bottom,
		)
		return insets.consumeAll(typeBask)
	}

	override fun onItemClick(item: TagCatalogItem, view: View) {
		val name = item.tag.title
		if (!item.isChecked && !viewModel.isExcludeMode() && name in viewModel.editableNames.value) {
			// Free-text source filter (e.g. "Tags"): prompt for a value instead
			// of toggling the bare name, which would apply nothing.
			showTextValueDialog(name)
		} else {
			viewModel.handleTagClick(item.tag, item.isChecked)
		}
	}

	private fun showTextValueDialog(name: String) {
		val context = context ?: return
		buildAlertDialog(context) {
			setTitle(name)
			val input = setEditText(
				inputType = android.view.inputmethod.EditorInfo.TYPE_CLASS_TEXT,
				singleLine = true,
			)
			input.setText(viewModel.currentTextValue(name))
			setPositiveButton(app.aether.R.string.confirm) { _, _ ->
				viewModel.handleTextValue(name, input.text?.toString().orEmpty())
			}
			setNegativeButton(app.aether.R.string.cancel, null)
		}.show()
	}

	override fun onFocusChange(v: View?, hasFocus: Boolean) {
		setExpanded(
			isExpanded = hasFocus || isExpanded,
			isLocked = hasFocus,
		)
	}

	override fun onEditorAction(v: TextView, actionId: Int, event: KeyEvent?): Boolean {
		return if (actionId == EditorInfo.IME_ACTION_SEARCH) {
			v.clearFocus()
			true
		} else {
			false
		}
	}

	override fun afterTextChanged(s: Editable?) {
		val q = s?.toString().orEmpty()
		viewModel.searchQuery.value = q
	}

	override fun onStateChanged(sheet: View, newState: Int) {
		viewBinding?.recyclerView?.isFastScrollerEnabled = newState == AdaptiveSheetBehavior.STATE_EXPANDED
	}
}
