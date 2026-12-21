package app.aether.parsers.util

import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions
import org.junit.jupiter.api.Test
import app.aether.parsers.MangaLoaderContextMock
import app.aether.parsers.model.MangaParserSource
import kotlin.time.Duration.Companion.minutes

internal class LinkResolverTest {

	private val context = MangaLoaderContextMock

	@Test
	fun supportedSource() = runTest(timeout = 2.minutes) {
		val resolver = context.newLinkResolver("https://mangadex.org/title/00000000-0000-0000-0000-000000000000")
		Assertions.assertEquals(MangaParserSource.MANGADEX, resolver.getSource())
	}

	@Test
	fun unsupportedSource() = runTest(timeout = 2.minutes) {
		val resolver = context.newLinkResolver("https://not-a-configured-source.invalid/title/1")
		Assertions.assertNull(resolver.getSource())
		Assertions.assertNull(resolver.getManga())
	}
}
