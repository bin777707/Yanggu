package app.aether.core.exceptions

import app.aether.core.model.UnknownMangaSource
import app.aether.parsers.model.MangaSource
import app.aether.parsers.network.CloudFlareHelper

class CloudFlareBlockedException(
	override val url: String,
	source: MangaSource?,
) : CloudFlareException("Blocked by CloudFlare", CloudFlareHelper.PROTECTION_BLOCKED) {

	override val source: MangaSource = source ?: UnknownMangaSource
}
