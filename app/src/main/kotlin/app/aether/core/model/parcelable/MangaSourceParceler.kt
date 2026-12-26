package app.aether.core.model.parcelable

import android.os.Parcel
import kotlinx.parcelize.Parceler
import app.aether.core.model.MangaSource
import app.aether.parsers.model.MangaSource

class MangaSourceParceler : Parceler<MangaSource> {

	override fun create(parcel: Parcel): MangaSource = MangaSource(parcel.readString())

	override fun MangaSource.write(parcel: Parcel, flags: Int) {
		parcel.writeString(name)
	}
}
