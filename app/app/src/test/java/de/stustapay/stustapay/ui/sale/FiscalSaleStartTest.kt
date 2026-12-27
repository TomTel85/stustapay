package de.stustapay.stustapay.ui.sale

import de.stustapay.libssp.net.Response
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.UUID

class FiscalSaleStartTest {
    @Test
    fun `failed start retries the same UUID and empty cart cancels before the next start`() = runBlocking {
        val first = UUID.randomUUID()
        val second = UUID.randomUUID()
        val calls = mutableListOf<String>()
        var failStart = true
        val fiscal = FiscalSaleStart(
            start = { id ->
                calls.add("start:$id")
                if (failStart) { failStart = false; Response.Error.Service.Generic("offline") } else Response.OK(Unit)
            },
            cancel = { id -> calls.add("cancel:$id"); Response.OK(Unit) },
        )

        assertTrue(fiscal.reconcile(first) is Response.Error)
        assertTrue(fiscal.reconcile(first) is Response.OK)
        assertTrue(fiscal.reconcile(first) is Response.OK)
        assertTrue(fiscal.reconcile(null) is Response.OK)
        assertTrue(fiscal.reconcile(second) is Response.OK)
        assertEquals(listOf("start:$first", "start:$first", "cancel:$first", "start:$second"), calls)
    }

    @Test
    fun `failed cancellation blocks the next start until retried`() = runBlocking {
        val calls = mutableListOf<UUID>()
        var cancelFails = true
        val fiscal = FiscalSaleStart(
            start = { id -> calls.add(id); Response.OK(Unit) },
            cancel = { if (cancelFails) Response.Error.Service.Generic("offline") else Response.OK(Unit) },
        )
        val first = UUID.randomUUID()
        val second = UUID.randomUUID()
        fiscal.reconcile(first)
        assertTrue(fiscal.reconcile(second) is Response.Error)
        assertEquals(listOf(first), calls)
        cancelFails = false
        assertTrue(fiscal.reconcile(second) is Response.OK)
        assertEquals(listOf(first, second), calls)
    }
}
