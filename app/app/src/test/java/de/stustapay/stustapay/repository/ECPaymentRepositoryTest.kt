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
        assertEquals(emptySet<String>(), launchedPayments(emptySet(), "old", false))
        assertEquals(setOf("old"), launchedPayments(emptySet(), "old", true))
        assertEquals(setOf("old"), launchedPayments(emptySet(), "old", null))
        assertEquals(emptySet<String>(), launchedPayments(emptySet(), null, null))
    }

    @Test
    fun `a later checkout preserves unresolved launches across restart and confirmation`() {
        val previous = launchedPayments(emptySet(), "first", null)
        assertEquals(setOf("first"), launchedPayments(previous, "second", false))
        val both = launchedPayments(previous, "second", true)
        assertEquals(setOf("first", "second"), both)
        assertEquals(setOf("first"), launchedPayments(both - "second", null, null))
        assertEquals(setOf("second"), launchedPayments(both - "first", "second", true))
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
