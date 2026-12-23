package de.stustapay.stustapay.repository

import de.stustapay.stustapay.ec.SumUpState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ECPaymentRepositoryTest {
    private val success = SumUpState.Success("Paid", "sumup-code", null)

    @Test
    fun `matching payment may be booked`() {
        assertEquals(
            ECPaymentResult.Success(success),
            verifiedCardPaymentResult(success, "pending-payment", "pending-payment"),
        )
    }

    @Test
    fun `success from another payment must not book or cancel the pending order`() {
        assertRequiresReconciliation("pending-payment", "other-payment")
    }

    @Test
    fun `missing payment identity must not book or cancel the pending order`() {
        assertRequiresReconciliation("pending-payment", null)
        assertRequiresReconciliation("pending-payment", "")
    }

    @Test
    fun `empty pending identity cannot authorize booking`() {
        assertRequiresReconciliation("", "")
        assertRequiresReconciliation(" ", " ")
    }

    @Test
    fun `only definitely unlaunched attempts may be discarded on restart`() {
        assertEquals(false, pendingPaymentMayHaveLaunched(true, false))
        assertEquals(true, pendingPaymentMayHaveLaunched(true, true))
        assertEquals(true, pendingPaymentMayHaveLaunched(true, null))
        assertEquals(false, pendingPaymentMayHaveLaunched(false, null))
    }

    @Test
    fun `another order never waits for the previous terminal payment`() {
        for (launch in listOf(true, false, null)) {
            assertEquals(false, pendingAttemptForOrder("old", "new", launch))
            assertEquals(false, pendingAttemptForOrder(null, "new", launch))
        }
        assertEquals(true, pendingAttemptForOrder("same", "same", true))
        assertEquals(true, pendingAttemptForOrder("same", "same", null))
        assertEquals(false, pendingAttemptForOrder("same", "same", false))
    }

    @Test
    fun `uncertain checkout leaves server order intact and permits an explicit retry`() {
        val result = unconfirmedPayment("Check SumUp")
        assertTrue(result.mayHaveCreatedCharge)
        assertTrue(result.retryWithNewId)
        assertEquals(false, result.shouldCancelPendingOrder)
    }

    @Test
    fun `reader setup failure does not cancel an unregistered order`() {
        val result = ECPaymentResult.Failure("No reader", registered = false)
        assertEquals(false, result.shouldCancelPendingOrder)
        assertEquals(false, result.mayHaveCreatedCharge)
        assertTrue(ECPaymentResult.Failure("Declined").shouldCancelPendingOrder)
    }

    private fun assertRequiresReconciliation(expectedId: String, actualId: String?) {
        val result = verifiedCardPaymentResult(success, expectedId, actualId)
        assertTrue(result is ECPaymentResult.Failure)
        assertTrue((result as ECPaymentResult.Failure).mayHaveCreatedCharge)
    }
}
