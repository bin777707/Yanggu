package app.aether.download.ui.list

import org.junit.Assert.assertEquals
import org.junit.Test

class SequenceProgressTest {
    @Test fun empty() = assertEquals(0, sequenceProgress(emptyList()))
    @Test fun queued() = assertEquals(0, sequenceProgress(listOf(0f, 0f, 0f)))
    @Test fun partial() = assertEquals(500, sequenceProgress(listOf(1f, .5f, 0f)))
    @Test fun complete() = assertEquals(1000, sequenceProgress(listOf(1f, 1f)))
    @Test fun clamps() = assertEquals(500, sequenceProgress(listOf(-1f, 2f)))
    @Test fun nonFinite() = assertEquals(250, sequenceProgress(listOf(Float.NaN, Float.POSITIVE_INFINITY, 0f, 1f)))
}
