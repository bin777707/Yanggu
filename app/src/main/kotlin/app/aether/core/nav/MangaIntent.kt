package app.aether.core.nav

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.lifecycle.SavedStateHandle
import app.aether.core.model.parcelable.ParcelableManga
import app.aether.core.nav.AppRouter.Companion.KEY_ID
import app.aether.core.nav.AppRouter.Companion.KEY_MANGA
import app.aether.core.nav.AppRouter.Companion.KEY_PREFER_LOCAL
import app.aether.core.util.ext.getParcelableCompat
import app.aether.core.util.ext.getParcelableExtraCompat
import app.aether.parsers.model.Manga

class MangaIntent private constructor(
	@JvmField val manga: Manga?,
	@JvmField val id: Long,
	@JvmField val uri: Uri?,
	@JvmField val preferLocal: Boolean,
) {

	constructor(intent: Intent?) : this(
		manga = intent?.getParcelableExtraCompat<ParcelableManga>(KEY_MANGA)?.manga,
		id = intent?.getLongExtra(KEY_ID, ID_NONE) ?: ID_NONE,
		uri = intent?.data,
		preferLocal = intent?.getBooleanExtra(KEY_PREFER_LOCAL, true) ?: true,
	)

	constructor(savedStateHandle: SavedStateHandle) : this(
		manga = savedStateHandle.get<ParcelableManga>(KEY_MANGA)?.manga,
		id = savedStateHandle[KEY_ID] ?: ID_NONE,
		uri = savedStateHandle[AppRouter.KEY_DATA],
		preferLocal = savedStateHandle[KEY_PREFER_LOCAL] ?: true,
	)

	constructor(args: Bundle?) : this(
		manga = args?.getParcelableCompat<ParcelableManga>(KEY_MANGA)?.manga,
		id = args?.getLong(KEY_ID, ID_NONE) ?: ID_NONE,
		uri = null,
		preferLocal = args?.getBoolean(KEY_PREFER_LOCAL, true) ?: true,
	)

	val mangaId: Long
		get() = if (id != ID_NONE) id else manga?.id ?: uri?.lastPathSegment?.toLongOrNull() ?: ID_NONE

	companion object {

		const val ID_NONE = 0L

		fun of(manga: Manga, preferLocal: Boolean = true) = MangaIntent(manga, manga.id, null, preferLocal)
	}
}
