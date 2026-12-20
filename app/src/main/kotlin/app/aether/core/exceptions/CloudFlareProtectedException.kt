package app.aether.core.exceptions

import okhttp3.Headers
import app.aether.core.model.UnknownMangaSource
import app.aether.parsers.model.MangaSource
import app.aether.parsers.network.CloudFlareHelper

class CloudFlareProtectedException(
	override val url: String,
	source: MangaSource?,
	@Transient val headers: Headers,
) : CloudFlareException("Protected by CloudFlare", CloudFlareHelper.PROTECTION_CAPTCHA) {

	override val source: MangaSource = source ?: UnknownMangaSource
}
