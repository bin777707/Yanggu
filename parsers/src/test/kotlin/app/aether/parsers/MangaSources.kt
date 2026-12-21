package app.aether.parsers

import org.junit.jupiter.api.extension.ExtensionContext
import org.junit.jupiter.params.provider.Arguments
import org.junit.jupiter.params.provider.ArgumentsProvider
import org.junit.jupiter.params.provider.ArgumentsSource
import app.aether.parsers.model.MangaParserSource
import java.util.stream.Stream

/**
 * Select live parser checks with -Daether.sources=SOURCE_A,SOURCE_B.
 * An empty selection intentionally runs no live-source checks, avoiding accidental
 * mass traffic against third-party sites during an ordinary unit-test run.
 */
@ArgumentsSource(MangaSourcesProvider::class)
internal annotation class MangaSources

internal class MangaSourcesProvider : ArgumentsProvider {
    override fun provideArguments(context: ExtensionContext): Stream<out Arguments> {
        val names = System.getProperty("aether.sources")
            ?.split(',')
            ?.map(String::trim)
            ?.filter(String::isNotEmpty)
            .orEmpty()
        if (names.isEmpty()) return Stream.empty()

        val known = MangaParserSource.entries.associateBy { it.name }
        val unknown = names.filterNot(known::containsKey)
        require(unknown.isEmpty()) {
            "Unknown source name(s): ${unknown.joinToString()}. Valid names are generated in MangaParserSource."
        }
        return names.distinct().map { Arguments.of(checkNotNull(known[it])) }.stream()
    }
}
