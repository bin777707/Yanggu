package app.aether.core.db

import android.content.Context
import androidx.room.Database
import androidx.room.InvalidationTracker
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import app.aether.bookmarks.data.BookmarkEntity
import app.aether.bookmarks.data.BookmarksDao
import app.aether.core.db.dao.ChaptersDao
import app.aether.core.db.dao.MangaDao
import app.aether.core.db.dao.MangaSourcesDao
import app.aether.core.db.dao.PreferencesDao
import app.aether.core.db.dao.TagsDao
import app.aether.core.db.dao.TrackLogsDao
import app.aether.core.db.entity.ChapterEntity
import app.aether.core.db.entity.MangaEntity
import app.aether.core.db.entity.MangaPrefsEntity
import app.aether.core.db.entity.MangaSourceEntity
import app.aether.core.db.entity.MangaTagsEntity
import app.aether.core.db.entity.TagEntity
import app.aether.core.db.migrations.Migration10To11
import app.aether.core.db.migrations.Migration11To12
import app.aether.core.db.migrations.Migration12To13
import app.aether.core.db.migrations.Migration13To14
import app.aether.core.db.migrations.Migration14To15
import app.aether.core.db.migrations.Migration15To16
import app.aether.core.db.migrations.Migration16To17
import app.aether.core.db.migrations.Migration17To18
import app.aether.core.db.migrations.Migration18To19
import app.aether.core.db.migrations.Migration19To20
import app.aether.core.db.migrations.Migration1To2
import app.aether.core.db.migrations.Migration20To21
import app.aether.core.db.migrations.Migration21To22
import app.aether.core.db.migrations.Migration22To23
import app.aether.core.db.migrations.Migration23To24
import app.aether.core.db.migrations.Migration24To23
import app.aether.core.db.migrations.Migration24To25
import app.aether.core.db.migrations.Migration25To26
import app.aether.core.db.migrations.Migration26To27
import app.aether.core.db.migrations.Migration27To28
import app.aether.core.db.migrations.Migration28To29
import app.aether.core.db.migrations.Migration29To30
import app.aether.core.db.migrations.Migration2To3
import app.aether.core.db.migrations.Migration3To4
import app.aether.core.db.migrations.Migration4To5
import app.aether.core.db.migrations.Migration5To6
import app.aether.core.db.migrations.Migration6To7
import app.aether.core.db.migrations.Migration7To8
import app.aether.core.db.migrations.Migration8To9
import app.aether.core.db.migrations.Migration9To10
import app.aether.core.util.ext.processLifecycleScope
import app.aether.favourites.data.FavouriteCategoriesDao
import app.aether.favourites.data.FavouriteCategoryEntity
import app.aether.favourites.data.FavouriteEntity
import app.aether.favourites.data.FavouritesDao
import app.aether.account.data.AccountDao
import app.aether.account.data.AccountEntity
import app.aether.history.data.HistoryDao
import app.aether.history.data.HistoryEntity
import app.aether.local.data.index.LocalMangaIndexDao
import app.aether.local.data.index.LocalMangaIndexEntity
import app.aether.stats.data.StatsDao
import app.aether.stats.data.StatsEntity
import app.aether.suggestions.data.SuggestionDao
import app.aether.suggestions.data.SuggestionEntity
import app.aether.tracker.data.TrackEntity
import app.aether.tracker.data.TrackLogEntity
import app.aether.tracker.data.TracksDao

const val DATABASE_VERSION = 30

@Database(
	entities = [
		MangaEntity::class, TagEntity::class, HistoryEntity::class, MangaTagsEntity::class, ChapterEntity::class,
		FavouriteCategoryEntity::class, FavouriteEntity::class, MangaPrefsEntity::class, TrackEntity::class,
		TrackLogEntity::class, SuggestionEntity::class, BookmarkEntity::class,
		MangaSourceEntity::class, StatsEntity::class, LocalMangaIndexEntity::class, AccountEntity::class,
	],
	version = DATABASE_VERSION,
)
abstract class MangaDatabase : RoomDatabase() {

	abstract fun getHistoryDao(): HistoryDao

	abstract fun getTagsDao(): TagsDao

	abstract fun getMangaDao(): MangaDao

	abstract fun getFavouritesDao(): FavouritesDao

	abstract fun getPreferencesDao(): PreferencesDao

	abstract fun getFavouriteCategoriesDao(): FavouriteCategoriesDao

	abstract fun getTracksDao(): TracksDao

	abstract fun getTrackLogsDao(): TrackLogsDao

	abstract fun getSuggestionDao(): SuggestionDao

	abstract fun getBookmarksDao(): BookmarksDao

	abstract fun getSourcesDao(): MangaSourcesDao

	abstract fun getStatsDao(): StatsDao

	abstract fun getLocalMangaIndexDao(): LocalMangaIndexDao

	abstract fun getAccountDao(): AccountDao

	abstract fun getChaptersDao(): ChaptersDao
}

fun getDatabaseMigrations(context: Context): Array<Migration> = arrayOf(
	Migration1To2(),
	Migration2To3(),
	Migration3To4(),
	Migration4To5(),
	Migration5To6(),
	Migration6To7(),
	Migration7To8(),
	Migration8To9(),
	Migration9To10(),
	Migration10To11(),
	Migration11To12(),
	Migration12To13(),
	Migration13To14(),
	Migration14To15(),
	Migration15To16(),
	Migration16To17(context),
	Migration17To18(),
	Migration18To19(),
	Migration19To20(),
	Migration20To21(),
	Migration21To22(),
	Migration22To23(),
	Migration23To24(),
	Migration24To23(),
	Migration24To25(),
	Migration25To26(),
	Migration26To27(),
	Migration27To28(),
	Migration28To29(),
	Migration29To30(),
)

fun MangaDatabase(context: Context): MangaDatabase = Room
	.databaseBuilder(context, MangaDatabase::class.java, "aether-db")
	.addMigrations(*getDatabaseMigrations(context))
	.addCallback(DatabasePrePopulateCallback(context.resources))
	.build()

fun InvalidationTracker.removeObserverAsync(observer: InvalidationTracker.Observer) {
	val scope = processLifecycleScope
	if (scope.isActive) {
		processLifecycleScope.launch(Dispatchers.Default, CoroutineStart.ATOMIC) {
			removeObserver(observer)
		}
	}
}
