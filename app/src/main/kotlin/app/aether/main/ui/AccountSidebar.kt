package app.aether.main.ui

import android.app.Dialog
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MenuItem
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.view.isVisible
import com.google.android.material.card.MaterialCardView
import app.aether.R
import app.aether.account.ui.AccountAvatar
import app.aether.core.util.ext.getThemeColor
import app.aether.databinding.SheetAccountSidebarBinding
import kotlin.math.min

/** Account and current-page options shown in a themed, right-side modal panel. */
class AccountSidebar(
    private val context: Context,
    private val animationStyleResId: Int,
    private val displayName: String,
    private val subtitle: String,
    private val avatarPath: String?,
    private val isIncognito: Boolean,
    private val pageOptions: List<MenuItem>,
    private val onManage: () -> Unit,
    private val onIncognitoChanged: (Boolean) -> Unit,
    private val onSettings: () -> Unit,
    private val onOptionSelected: (MenuItem) -> Unit,
) {

    private var dialog: Dialog? = null

    fun show() {
        if (dialog?.isShowing == true) return

        val binding = SheetAccountSidebarBinding.inflate(LayoutInflater.from(context))
        val sheet = Dialog(context, R.style.ThemeOverlay_Aether_SideSheetDialog)
        sheet.requestWindowFeature(Window.FEATURE_NO_TITLE)

        val density = context.resources.displayMetrics.density
        val root = object : FrameLayout(context) {
            private var downX = 0f
            private var downY = 0f

            override fun dispatchTouchEvent(event: android.view.MotionEvent): Boolean {
                if (event.actionMasked == android.view.MotionEvent.ACTION_DOWN) {
                    downX = event.x
                    downY = event.y
                }
                val handled = super.dispatchTouchEvent(event)
                if (event.actionMasked == android.view.MotionEvent.ACTION_UP) {
                    val dx = event.x - downX
                    val dy = event.y - downY
                    if (downX > width * 0.35f && dx > 72f * density && kotlin.math.abs(dy) < 64f * density) {
                        sheet.dismiss()
                    }
                }
                return handled
            }
        }.apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }
        root.addView(
            View(context).apply {
                setBackgroundColor(0x70000000)
                isClickable = true
                contentDescription = context.getString(R.string.close)
                setOnClickListener { sheet.dismiss() }
            },
            FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
        )

        val desiredWidth = context.resources.getDimensionPixelSize(R.dimen.account_sidebar_width)
        val availableWidth = (context.resources.displayMetrics.widthPixels - (32f * density).toInt())
            .coerceAtLeast(1)
        val panelWidth = min(desiredWidth, availableWidth)
        val panel = MaterialCardView(context).apply {
            radius = 28f * density
            cardElevation = 8f * density
            strokeWidth = 0
            setCardBackgroundColor(
                context.getThemeColor(
                    com.google.android.material.R.attr.colorSurfaceContainerHigh,
                    Color.BLACK,
                ),
            )
            clipToOutline = true
            addView(
                binding.root,
                FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
            )
        }
        root.addView(
            panel,
            FrameLayout.LayoutParams(panelWidth, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.END).apply {
                topMargin = (16f * density).toInt()
                bottomMargin = (16f * density).toInt()
                marginStart = (16f * density).toInt()
                marginEnd = 0
            },
        )

        sheet.setContentView(root)
        sheet.setCancelable(true)
        sheet.setCanceledOnTouchOutside(false)
        sheet.setOnDismissListener { dialog = null }
        sheet.window?.let { window ->
            window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            window.setGravity(Gravity.END)
            // The SideSheetBehavior replaces window animations with its fixed default motion.
            // This plain Dialog uses the selected animation resource for both entry and exit.
            window.setWindowAnimations(animationStyleResId)
        }

        AccountAvatar.bind(binding.imageViewAvatar, avatarPath)
        binding.textViewName.text = displayName
        binding.textViewSubtitle.text = subtitle
        binding.switchIncognito.isChecked = isIncognito

        binding.cardProfile.setOnClickListener {
            dismiss()
            onManage()
        }
        binding.rowIncognito.setOnClickListener {
            val next = !binding.switchIncognito.isChecked
            dismiss()
            onIncognitoChanged(next)
        }
        binding.rowSettings.setOnClickListener {
            dismiss()
            onSettings()
        }

        bindOptions(binding)
        dialog = sheet
        sheet.show()
    }

    private fun bindOptions(binding: SheetAccountSidebarBinding) {
        val container = binding.layoutOptions
        container.removeAllViews()
        val hasOptions = pageOptions.isNotEmpty()
        binding.textViewOptionsTitle.isVisible = hasOptions
        container.isVisible = hasOptions
        binding.textViewNoOptions.isVisible = !hasOptions
        if (!hasOptions) return

        val inflater = LayoutInflater.from(context)
        for (option in pageOptions) {
            val row = inflater.inflate(R.layout.item_account_sidebar_option, container, false)
            row.findViewById<TextView>(R.id.textView_option_title).text = option.title
            row.findViewById<View>(R.id.imageView_check).isVisible = option.isCheckable && option.isChecked
            row.setOnClickListener {
                dismiss()
                onOptionSelected(option)
            }
            container.addView(row)
        }
    }

    private fun dismiss() {
        dialog?.dismiss()
    }
}
