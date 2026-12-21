package app.aether.parsers

import app.aether.parsers.config.ConfigKey
import app.aether.parsers.config.MangaSourceConfig

internal class SourceConfigMock : MangaSourceConfig {

	override fun <T> get(key: ConfigKey<T>): T = key.defaultValue
}