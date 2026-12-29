package de.stustapay.stustapay.net

import de.stustapay.stustapay.model.RegistrationState
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.cio.CIO
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketTimeoutException
import java.util.Collections

class TerminalApiAccessorInnerTest {
    @Test
    fun `heartbeat follows the registered session and pauses during logout`() = runBlocking {
        val server = ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"))
        fun expectSilence() {
            server.soTimeout = 250
            assertThrows(SocketTimeoutException::class.java) { server.accept().close() }
        }
        fun expectHeartbeat(token: String, disconnect: Boolean = false) {
            server.soTimeout = 5_000
            server.accept().use { socket ->
                socket.soTimeout = 2_000
                val input = socket.getInputStream().bufferedReader()
                assertEquals("POST /heartbeat HTTP/1.1", input.readLine())
                val headers = input.lineSequence().takeWhile { it.isNotBlank() }.toList()
                assertTrue(headers.any { it.equals("Authorization: Bearer $token", ignoreCase = true) })
                if (disconnect) return@use
                socket.getOutputStream().write("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n".toByteArray())
            }
        }
        val url = "http://127.0.0.1:${server.localPort}"
        val first = registeredState("first", url)
        val state = MutableStateFlow<RegistrationState>(RegistrationState.Registering(url))
        val accessor = TerminalApiAccessorInner(state, retry = false, logRequests = false, heartbeatIntervalMillis = 100L)
        try {
            waitForSnapshot(accessor)
            expectSilence()
            state.value = first
            expectHeartbeat("first", disconnect = true)
            repeat(2) { expectHeartbeat("first") }
            state.value = first.copy(logoutPending = true)
            waitForSnapshot(accessor) { it.registrationState == state.value }
            expectSilence()
            state.value = registeredState("second", url)
            expectHeartbeat("second")
        } finally {
            accessor.close()
            server.close()
        }
    }

    @Test
    fun `reset publishes replacement apis before retiring previous engine`() = runBlocking {
        val closedEngineIds = Collections.synchronizedList(mutableListOf<Int>())
        val registrationState = MutableStateFlow<RegistrationState>(
            registeredState(token = "token-1", apiUrl = "https://core-1.example"),
        )
        val accessor = createAccessor(registrationState, closedEngineIds)

        try {
            val initialSnapshot = waitForSnapshot(accessor)
            val initialBaseApi = accessor.base()

            accessor.resetClient()

            val resetSnapshot = waitForSnapshot(accessor) { it.engineId != initialSnapshot.engineId }

            assertNotEquals(initialSnapshot.engineId, resetSnapshot.engineId)
            assertNotSame(initialBaseApi, accessor.base())
            assertFalse(closedEngineIds.contains(initialSnapshot.engineId))

            delay(TEST_ENGINE_RETIREMENT_DELAY_MILLIS * 2)

            assertTrue(closedEngineIds.contains(initialSnapshot.engineId))
        } finally {
            accessor.close()
        }
    }

    @Test
    fun `registration changes rebuild the published snapshot`() = runBlocking {
        val closedEngineIds = Collections.synchronizedList(mutableListOf<Int>())
        val registrationState = MutableStateFlow<RegistrationState>(
            registeredState(token = "token-1", apiUrl = "https://core-1.example"),
        )
        val accessor = createAccessor(registrationState, closedEngineIds)

        try {
            val initialSnapshot = waitForSnapshot(accessor)
            val initialUserApi = accessor.user()
            val updatedState = registeredState(token = "token-2", apiUrl = "https://core-2.example")

            registrationState.value = updatedState

            val updatedSnapshot = waitForSnapshot(accessor) {
                it.engineId != initialSnapshot.engineId && it.registrationState == updatedState
            }

            assertEquals(updatedState, updatedSnapshot.registrationState)
            assertNotSame(initialUserApi, accessor.user())

            delay(TEST_ENGINE_RETIREMENT_DELAY_MILLIS * 2)

            assertTrue(closedEngineIds.contains(initialSnapshot.engineId))
        } finally {
            accessor.close()
        }
    }

    @Test
    fun `repeated resets keep a single active snapshot`() = runBlocking {
        val closedEngineIds = Collections.synchronizedList(mutableListOf<Int>())
        val registrationState = MutableStateFlow<RegistrationState>(
            registeredState(token = "token-1", apiUrl = "https://core-1.example"),
        )
        val accessor = createAccessor(registrationState, closedEngineIds)

        try {
            var previousSnapshot = waitForSnapshot(accessor)
            val retiredEngineIds = mutableSetOf<Int>()

            repeat(3) {
                accessor.resetClient()
                val nextSnapshot = waitForSnapshot(accessor) { it.engineId != previousSnapshot.engineId }
                retiredEngineIds += previousSnapshot.engineId
                previousSnapshot = nextSnapshot
            }

            assertNotNull(accessor.auth())
            assertNotNull(accessor.base())
            assertNotNull(accessor.order())

            delay(TEST_ENGINE_RETIREMENT_DELAY_MILLIS * 3)

            assertTrue(closedEngineIds.containsAll(retiredEngineIds))
            assertFalse(closedEngineIds.contains(previousSnapshot.engineId))
        } finally {
            accessor.close()
        }
    }

    private fun createAccessor(
        registrationState: MutableStateFlow<RegistrationState>,
        closedEngineIds: MutableList<Int>,
    ): TerminalApiAccessorInner {
        return TerminalApiAccessorInner(
            registrationState = registrationState,
            retry = false,
            heartbeatIntervalMillis = null,
            engineRetirementDelayMillis = TEST_ENGINE_RETIREMENT_DELAY_MILLIS,
            engineHandleFactory = { id ->
                TrackingApiEngineHandle(
                    id = id,
                    engine = CIO.create { https { } },
                    closedEngineIds = closedEngineIds,
                )
            },
        )
    }

    private suspend fun waitForSnapshot(
        accessor: TerminalApiAccessorInner,
        predicate: (ApiSnapshotDebugInfo) -> Boolean = { true },
    ): ApiSnapshotDebugInfo {
        repeat(200) {
            val snapshot = accessor.currentSnapshotDebugInfo()
            if (snapshot != null && predicate(snapshot)) {
                return snapshot
            }
            delay(10)
        }

        throw AssertionError("Timed out waiting for published API snapshot")
    }

    private fun registeredState(token: String, apiUrl: String): RegistrationState.Registered {
        return RegistrationState.Registered(
            token = token,
            apiUrl = apiUrl,
        )
    }

    private class TrackingApiEngineHandle(
        override val id: Int,
        override val engine: HttpClientEngine,
        private val closedEngineIds: MutableList<Int>,
    ) : ApiEngineHandle {
        override fun close() {
            closedEngineIds += id
            engine.close()
        }
    }

    companion object {
        private const val TEST_ENGINE_RETIREMENT_DELAY_MILLIS = 100L
    }
}
