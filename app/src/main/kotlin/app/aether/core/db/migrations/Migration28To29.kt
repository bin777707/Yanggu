package app.aether.core.db.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/** Adds the local account table and binds existing local statistics to the default account. */
class Migration28To29 : Migration(28, 29) {

	override fun migrate(db: SupportSQLiteDatabase) {
		db.execSQL(
			"CREATE TABLE IF NOT EXISTS `accounts` (" +
				"`id` INTEGER NOT NULL, " +
				"`nickname` TEXT NOT NULL, " +
				"`avatar_path` TEXT, " +
				"`password_hash` TEXT, " +
				"`social_links` TEXT NOT NULL, " +
				"`created_at` INTEGER NOT NULL, " +
				"PRIMARY KEY(`id`))",
		)
		db.execSQL("ALTER TABLE `stats` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
	}
}
