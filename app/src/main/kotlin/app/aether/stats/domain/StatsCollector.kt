package app.aether.stats.domain

import dagger.hilt.android.ViewModelLifecycle
import dagger.hilt.android.scopes.ViewModelScoped
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import app.aether.account.data.AccountSession
import app.aether.core.db.MangaDatabase
import app.aether.core.prefs.AppSettings
import app.aether.core.util.RetainedLifecycleCoroutineScope
import app.aether.core.util.ext.printStackTraceDebug
import app.aether.parsers.util.runCatchingCancellable
import app.aether.reader.ui.ReaderState
import app.aether.stats.data.StatsEntity
import javax.inject.Inject

@ViewModelScoped
class StatsCollector @Inject constructor(
	private val db: MangaDatabase,
	private val settings: AppSettings,
	private val accountSession: AccountSession,
	lifecycle: ViewModelLifecycle,
) {

	private val viewModelScope = RetainedLifecycleCoroutineScope(lifecycle)
	// A manga may be read under multiple local profiles during one retained reader session.
	private val stats = HashMap<ReadingKey, Entry>(2)

	@Synchronized
	fun onStateChanged(mangaId: Long, state: ReaderState) {
		val accountId = accountSession.activeId
		val key = ReadingKey(accountId, mangaId)
		val now = System.currentTimeMillis()
		val entry = stats[key]
		if (entry == null) {
			stats[key] = Entry(
				state = state,
				stats = StatsEntity(
					mangaId = mangaId,
					startedAt = now,
					duration = 0,
					pages = 0,
					accountId = accountId,
				),
			)
			return
		}
		val pagesDelta = if (entry.state.page != state.page || entry.state.chapterId != state.chapterId) 1 else 0
		val newEntry = entry.copy(
			stats = StatsEntity(
				mangaId = mangaId,
				startedAt = entry.stats.startedAt,
				duration = now - entry.stats.startedAt,
				pages = entry.stats.pages + pagesDelta,
				accountId = entry.stats.accountId,
			),
		)
		stats[key] = newEntry
		commit(newEntry.stats)
	}

	@Synchronized
	fun onPause(mangaId: Long) {
		stats.keys.removeAll { it.mangaId == mangaId }
	}

	private fun commit(entity: StatsEntity) {
		viewModelScope.launch(Dispatchers.Default) {
			runCatchingCancellable {
				db.getStatsDao().upsert(entity)
			}.onFailure { e ->
				e.printStackTraceDebug()
			}
		}
	}

	private data class ReadingKey(val accountId: Long, val mangaId: Long)

	private data class Entry(
		val state: ReaderState,
		val stats: StatsEntity,
	)
}
