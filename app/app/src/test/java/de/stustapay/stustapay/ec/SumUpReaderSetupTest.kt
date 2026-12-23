package de.stustapay.stustapay.ec

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SumUpReaderSetupTest {
    @Test
    fun `first pairing must actually connect and cancellation allows another attempt`() = runBlocking {
        var connected = false
        var opened = 0
        suspend fun attempt() = connectSumUpReader(
            connected = { connected },
            hasSavedReader = { false },
            reconnect = { error("No saved reader") },
            pair = { connected = ++opened == 2 },
        )

        assertFalse(attempt())
        assertTrue(attempt())
        assertTrue(attempt())
        assertEquals(2, opened)
    }

    @Test
    fun `saved reader reconnects without opening settings`() = runBlocking {
        var connected = false
        assertTrue(connectSumUpReader(
            connected = { connected },
            hasSavedReader = { true },
            reconnect = { connected = true },
            pair = { error("Already reconnected") },
        ))
    }

    @Test
    fun `unreachable saved reader can be replaced before checkout`() = runBlocking {
        val events = mutableListOf<String>()
        assertTrue(connectSumUpReader(
            connected = { "paired" in events },
            hasSavedReader = { true },
            reconnect = { events += "reconnect" },
            pair = { events += "paired" },
        ))
        assertEquals(listOf("reconnect", "paired"), events)
    }
}
