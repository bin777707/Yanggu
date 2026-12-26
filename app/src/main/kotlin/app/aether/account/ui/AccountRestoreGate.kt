package app.aether.account.ui

import android.widget.Toast
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import com.google.android.material.textfield.TextInputEditText
import kotlinx.coroutines.launch
import app.aether.R
import app.aether.core.ui.dialog.buildAlertDialog

/**
 * Asks for the account password before a backup restore starts.
 * [onVerified] runs only when [verify] accepts the entered password; otherwise a message is shown.
 * The entered password is passed to [onVerified] so callers can unlock an encrypted vault.
 */
fun Fragment.requireAccountPassword(
	verify: suspend (String) -> Boolean,
	onVerified: (String) -> Unit,
) {
	val context = requireContext()
	val view = layoutInflater.inflate(R.layout.dialog_password_input, null)
	val editText = view.findViewById<TextInputEditText>(R.id.editText_password)
	buildAlertDialog(context) {
		setTitle(R.string.account_password_restore_title)
		setMessage(R.string.account_password_restore_message)
		setView(view)
		setNegativeButton(android.R.string.cancel, null)
		setPositiveButton(android.R.string.ok) { _, _ ->
			val input = editText.text?.toString().orEmpty()
			lifecycleScope.launch {
				if (verify(input)) {
					onVerified(input)
				} else {
					Toast.makeText(context, R.string.account_password_restore_wrong, Toast.LENGTH_SHORT).show()
				}
			}
		}
	}.show()
}
