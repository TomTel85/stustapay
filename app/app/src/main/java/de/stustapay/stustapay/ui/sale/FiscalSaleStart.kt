package de.stustapay.stustapay.ui.sale

import de.stustapay.libssp.net.Response
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID

internal class FiscalSaleStart(
    private val start: suspend (UUID) -> Response<Unit>,
    private val cancel: suspend (UUID) -> Response<Unit>,
) {
    private val mutex = Mutex()
    private var active: UUID? = null
    private var started = false

    suspend fun reconcile(uuid: UUID?): Response<Unit> = mutex.withLock {
        val previous = active
        if (previous != null && previous != uuid) {
            val result = cancel(previous)
            if (result is Response.Error) return@withLock result
            active = null
            started = false
        }
        if (uuid == null || started) return@withLock Response.OK(Unit)
        // A failed request may have reached the server; retry with the same UUID.
        active = uuid
        val result = start(uuid)
        started = result is Response.OK
        result
    }

    suspend fun completed(uuid: UUID) = mutex.withLock {
        if (active == uuid) {
            active = null
            started = false
        }
    }
}
