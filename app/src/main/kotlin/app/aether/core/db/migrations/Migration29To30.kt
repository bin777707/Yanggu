package app.aether.core.db.migrations

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/** Adds account_id to shared tables so data stays isolated per account on switch. */
class Migration29To30 : Migration(29, 30) {

	override fun migrate(db: SupportSQLiteDatabase) {
		db.execSQL("ALTER TABLE `history` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
		db.execSQL("ALTER TABLE `favourites` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
		db.execSQL("ALTER TABLE `bookmarks` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
		db.execSQL("ALTER TABLE `tracks` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
		db.execSQL("ALTER TABLE `track_logs` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
		db.execSQL("ALTER TABLE `local_index` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
		db.execSQL("ALTER TABLE `favourite_categories` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
		db.execSQL("ALTER TABLE `preferences` ADD COLUMN `account_id` INTEGER NOT NULL DEFAULT 1")
	}
}
