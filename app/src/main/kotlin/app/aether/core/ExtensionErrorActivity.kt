package app.aether.core

import android.app.Activity
import android.os.Bundle
import android.util.TypedValue
import android.widget.TextView
import app.aether.R

/**
 * Minimal dialog-styled screen that surfaces extension runtime errors (missing
 * host classes, JNI failures, ...) instead of letting the process crash. The
 * text is selectable so it can be copied into a bug report.
 */
class ExtensionErrorActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val detail = intent?.getStringExtra(EXTRA_DETAIL).orEmpty()
        val pad = TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            16f,
            resources.displayMetrics,
        ).toInt()
        val textView = TextView(this)
        textView.setTextIsSelectable(true)
        textView.setPadding(pad, pad, pad, pad)
        textView.text = getString(R.string.extension_runtime_error, detail)
        setContentView(textView)
    }

    companion object {
        const val EXTRA_DETAIL = "detail"
    }
}
