package app.aether.local.data.index

import android.content.Context
import androidx.core.content.edit
import androidx.room.withTransaction
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.FlowCollector
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import app.aether.account.data.AccountSession
import app.aether.core.db.MangaDatabase
import app.aether.core.parser.MangaDataRepository
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.local.data.LocalMangaRepository
import app.aether.local.data.input.LocalMangaParser
import app.aether.local.domain.model.LocalManga
import app.aether.parsers.util.runCatchingCancellable
import java.io.File
import javax.inject.Inject
import javax.inject.Provider
import javax.inject.Singleton

@Singleton
class LocalMangaIndex @Inject constructor(
	private val mangaDataRepository: MangaDataRepository,
	private val db: MangaDatabase,
	@ApplicationContext context: Context,
	private val accountSession: AccountSession,
	private val localMangaRepositoryProvider: Provider<LocalMangaRepository>,
) : FlowCollector<LocalManga?> {

	private val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
	private val mutex = Mutex()

	private var currentVersion: Int
		get() = prefs.getInt(KEY_VERSION, 0)
		set(value) = prefs.edit {
			putInt(KEY_VERSION, value)
			putLong(KEY_INDEXED_ACCOUNT_ID, accountSession.activeId)
		}

	override suspend fun emit(value: LocalManga?) {
		if (value != null) {
			put(value)
		}
	}

	suspend fun update(): Int = mutex.withLock {
		var count = 0
		val accountId = accountSession.activeId
		db.withTransaction {
			val dao = db.getLocalMangaIndexDao()
			dao.clear(accountId)
			localMangaRepositoryProvider.get()
				.getRawListAsFlow()
				.collect { manga ->
					upsert(manga, accountId)
					count++
				}
		}
		currentVersion = VERSION
		count
	}

	suspend fun updateIfRequired() {
		if (isUpdateRequired()) {
			// A broken or half-migrated file must never take the observers down with it:
			// favourites/history load through here even when the local scan fails.
			runCatchingCancellable { update() }
				.onFailure { it.printStackTraceDebug() }
		}
	}

	suspend fun get(mangaId: Long, withDetails: Boolean): LocalManga? {
		updateIfRequired()
		val accountId = accountSession.activeId
		var path = db.getLocalMangaIndexDao().findPath(mangaId, accountId)
		if (path == null && mutex.isLocked) { // wait for updating complete
			path = mutex.withLock { db.getLocalMangaIndexDao().findPath(mangaId, accountId) }
		}
		if (path == null) {
			return null
		}
		return runCatchingCancellable {
			LocalMangaParser(File(path)).getManga(withDetails)
		}.onFailure {
			it.printStackTraceDebug()
		}.getOrNull()
	}

	suspend operator fun contains(mangaId: Long): Boolean {
		return db.getLocalMangaIndexDao().findPath(mangaId, accountSession.activeId) != null
	}

	suspend fun put(manga: LocalManga) = mutex.withLock {
		db.withTransaction {
			upsert(manga, accountSession.activeId)
		}
	}

	suspend fun delete(mangaId: Long) {
		db.getLocalMangaIndexDao().delete(mangaId, accountSession.activeId)
	}

	suspend fun getAvailableTags(skipNsfw: Boolean): List<String> {
		val dao = db.getLocalMangaIndexDao()
		val accountId = accountSession.activeId
		return if (skipNsfw) {
			dao.findTags(isNsfw = false, accountId = accountId)
		} else {
			dao.findTags(accountId = accountId)
		}
	}

	private suspend fun upsert(manga: LocalManga, accountId: Long) {
		mangaDataRepository.storeManga(manga.manga, replaceExisting = true)
		db.getLocalMangaIndexDao().upsert(manga.toEntity(accountId))
	}

	private fun LocalManga.toEntity(accountId: Long) = LocalMangaIndexEntity(
		mangaId = manga.id,
		path = file.path,
		accountId = accountId,
	)

	private fun isUpdateRequired() = currentVersion < VERSION ||
		prefs.getLong(KEY_INDEXED_ACCOUNT_ID, Long.MIN_VALUE) != accountSession.activeId

	companion object {

		private const val PREF_NAME = "_local_index"
		private const val KEY_VERSION = "ver"
		private const val KEY_INDEXED_ACCOUNT_ID = "indexed_account_id"
		private const val VERSION = 2
	}
}
