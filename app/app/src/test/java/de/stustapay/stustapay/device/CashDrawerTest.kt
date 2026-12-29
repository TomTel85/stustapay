package de.stustapay.stustapay.device

import com.ionspin.kotlin.bignum.integer.toBigInteger
import de.stustapay.api.models.CompletedSale
import de.stustapay.api.models.CompletedTicketSale
import de.stustapay.api.models.CompletedTopUp
import de.stustapay.api.models.PaymentMethod
import de.stustapay.libssp.net.Response
import de.stustapay.stustapay.model.InfallibleApiResponse
import de.stustapay.stustapay.offline.SaleBookingOutcome
import de.stustapay.stustapay.offline.pendingSale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.OffsetDateTime
import java.util.UUID

class CashDrawerTest {
    private val id = UUID.randomUUID()
    private val now = OffsetDateTime.now()
    private val one = 1.toBigInteger()
    private val zero = 0.toBigInteger()
    private val sale = CompletedSale(id, 0.0, 0.0, zero, zero, null, PaymentMethod.cash, emptyList(),
        emptyList(), one, now, one, one, "", zero, one, 1.0)

    @Test fun adminOverrideTakesPrecedenceWithoutBypassingDeviceSupport() {
        for (local in listOf(false, true)) {
            assertEquals(local, cashDrawerEnabled(supported = true, managed = null, local = local))
            for (managed in listOf(false, true)) {
                assertEquals(managed, cashDrawerEnabled(supported = true, managed = managed, local = local))
                assertEquals(false, cashDrawerEnabled(supported = false, managed = managed, local = local))
            }
        }
    }

    @Test fun onlyConfirmedCashWithMoneyChangingHandsOpensDrawer() {
        fun confirmed(receipt: CompletedSale) = Response.OK(SaleBookingOutcome.Confirmed(receipt)).confirmedCashId()
        assertEquals(id, confirmed(sale))
        assertEquals(id, confirmed(sale.copy(totalPrice = -1.0)))
        assertNull(confirmed(sale.copy(totalPrice = 0.0)))
        for (method in PaymentMethod.entries.filterNot { it == PaymentMethod.cash }) {
            assertNull(confirmed(sale.copy(paymentMethod = method)))
        }
        assertNull(Response.OK(SaleBookingOutcome.LocalAccepted(sale.pendingSale(), "", "")).confirmedCashId())
        assertNull(Response.Error.Service.Generic("rejected").confirmedCashId())
    }

    @Test fun ticketAndTopUpUseConfirmedPaymentMethodAndAmount() {
        val ticket = CompletedTicketSale(id, PaymentMethod.cash, emptyList(), emptyList(), now, null, one, one, one, 1.0)
        val topUp = CompletedTopUp(PaymentMethod.cash, one, one, 1.0, 0.0, 1.0, id, now, one, one)
        fun ticketId(receipt: CompletedTicketSale) = InfallibleApiResponse.TicketSale(Response.OK(receipt)).confirmedCashId()
        fun topUpId(receipt: CompletedTopUp) = InfallibleApiResponse.TopUp(Response.OK(receipt)).confirmedCashId()
        assertEquals(id, ticketId(ticket))
        assertEquals(id, topUpId(topUp))
        assertNull(ticketId(ticket.copy(totalPrice = 0.0)))
        assertNull(topUpId(topUp.copy(amount = 0.0)))
        assertNull(ticketId(ticket.copy(paymentMethod = PaymentMethod.sumup)))
        assertNull(topUpId(topUp.copy(paymentMethod = PaymentMethod.sumup)))
        assertNull(InfallibleApiResponse.TicketSale(Response.Error.Service.Generic("rejected")).confirmedCashId())
        assertNull(InfallibleApiResponse.TopUp(Response.Error.Server("failed", 500)).confirmedCashId())
    }
}
