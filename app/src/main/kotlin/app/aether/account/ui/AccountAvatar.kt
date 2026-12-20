package app.aether.account.ui

import android.graphics.BitmapFactory
import android.widget.ImageView
import app.aether.R
import java.io.File

/** Shows the account's avatar, or the Aether icon when none is set. */
object AccountAvatar {

	fun bind(view: ImageView, avatarPath: String?) {
		val file = avatarPath?.let { File(it) }?.takeIf { it.exists() }
		val bitmap = file?.let {
			BitmapFactory.decodeFile(it.absolutePath, BitmapFactory.Options().apply { inSampleSize = 2 })
		}
		if (bitmap != null) {
			view.setImageBitmap(bitmap)
		} else {
			view.setImageResource(R.drawable.ic_default_avatar)
		}
	}
}
