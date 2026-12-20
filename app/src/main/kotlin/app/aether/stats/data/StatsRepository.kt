package app.aether.stats.data

import androidx.room.withTransaction
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import app.aether.core.db.MangaDatabase
import app.aether.core.db.entity.toManga
import app.aether.core.prefs.AppSettings
import app.aether.core.prefs.observeAsFlow
import app.aether.stats.domain.StatsPeriod
import app.aether.stats.domain.StatsRecord
import java.util.NavigableMap
import java.util.TreeMap
import java.util.concurrent.TimeUnit
import javax.inject.Inject

class StatsRepository @Inject constructor(
	private val settings: AppSettings,
	private val db: MangaDatabase,
) {

	/** Daily reading duration for the last 53 weeks; null account means primary-authorized overview. */
	suspend fun getHeatmap(accountId: Long?): Map<Long, Long> {
		val fromDate = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(370)
		return db.getStatsDao().getDailyDurations(fromDate, accountId).associate { it.day to it.duration }
	}

	/** [accountId] null means the overview across all accounts. */
	suspend fun getReadingStats(period: StatsPeriod, categories: Set<Long>, accountId: Long?): List<StatsRecord> {
		val fromDate = if (period == StatsPeriod.ALL) {
			0L
		} else {
			System.currentTimeMillis() - TimeUnit.DAYS.toMillis(period.days.toLong())
		}
		val stats = db.getStatsDao().getDurationStats(fromDate, null, categories, accountId)
		val result = ArrayList<StatsRecord>(stats.size)
		var other = StatsRecord(null, 0)
		val total = stats.values.sum()
		for ((mangaEntity, duration) in stats) {
			val manga = mangaEntity.toManga(emptySet(), null)
			val percent = duration.toDouble() / total
			if (percent < 0.05) {
				other = other.copy(duration = other.duration + duration)
			} else {
				result += StatsRecord(
					manga = manga,
					duration = duration,
				)
			}
		}
		if (other.duration != 0L) {
			result += other
		}
		return result
	}

	suspend fun getTimePerPage(mangaId: Long): Long = db.withTransaction {
		val dao = db.getStatsDao()
		val pages = dao.getReadPagesCount(mangaId)
		val time = if (pages >= 10) {
			dao.getAverageTimePerPage(mangaId)
		} else {
			dao.getAverageTimePerPage()
		}
		time
	}

	suspend fun getTotalPagesRead(mangaId: Long): Int {
		return db.getStatsDao().getReadPagesCount(mangaId)
	}

	suspend fun getMangaTimeline(mangaId: Long): NavigableMap<Long, Int> {
		val entities = db.getStatsDao().findAll(mangaId)
		val map = TreeMap<Long, Int>()
		for (e in entities) {
			map[e.startedAt] = e.pages
		}
		return map
	}

	/** Clears one account's statistics, or everything when [accountId] is null (overview). */
	suspend fun clearStats(accountId: Long?) {
		if (accountId == null) {
			db.getStatsDao().clear()
		} else {
			db.getStatsDao().deleteForAccount(accountId)
		}
	}

	fun observeHasStats(mangaId: Long): Flow<Boolean> = db.getStatsDao().observeRowCount(mangaId).map { it > 0 }.distinctUntilChanged()
}
