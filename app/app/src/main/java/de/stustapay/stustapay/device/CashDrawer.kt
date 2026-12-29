package de.stustapay.stustapay.device

import android.content.Context
import android.util.Log
import android.widget.Toast
import androidx.core.content.edit
import dagger.hilt.android.qualifiers.ApplicationContext
import de.stustapay.api.models.PaymentMethod
import de.stustapay.libssp.net.Response
import de.stustapay.stustapay.R
import de.stustapay.stustapay.model.InfallibleApiResponse
import de.stustapay.stustapay.offline.SaleBookingOutcome
import de.stustapay.stustapay.repository.TerminalConfigRepository
import de.stustapay.stustapay.repository.TerminalConfigState
import de.stustapay.stustapay.ui.device.DeviceConfigProvider
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

private fun cashId(id: UUID, method: PaymentMethod, amount: Double): UUID? =
    id.takeIf { method == PaymentMethod.cash && amount.isFinite() && amount != 0.0 }

internal fun Response<SaleBookingOutcome>.confirmedCashId(): UUID? {
    val result = (this as? Response.OK)?.data as? SaleBookingOutcome.Confirmed ?: return null
    return with(result.sale) { cashId(uuid, paymentMethod, totalPrice) }
}

internal fun InfallibleApiResponse.confirmedCashId(): UUID? = when (this) {
    is InfallibleApiResponse.TopUp -> (topUp as? Response.OK)?.data?.run { cashId(uuid, paymentMethod, amount) }
    is InfallibleApiResponse.TicketSale -> (ticketSale as? Response.OK)?.data?.run { cashId(uuid, paymentMethod, totalPrice) }
}

internal val TerminalConfigState.cashDrawerOverride: Boolean?
    get() = (this as? TerminalConfigState.Success)?.config?.cashDrawerEnabled

internal fun cashDrawerEnabled(supported: Boolean, managed: Boolean?, local: Boolean): Boolean =
    supported && (managed ?: local)

@Singleton
class CashDrawer internal constructor(
    private val context: Context,
    deviceConfigProvider: DeviceConfigProvider,
    internal val terminalConfig: StateFlow<TerminalConfigState>,
) {
    @Inject constructor(
        @ApplicationContext context: Context,
        deviceConfigProvider: DeviceConfigProvider,
        configRepository: TerminalConfigRepository,
    ) : this(context, deviceConfigProvider, configRepository.terminalConfigState)

    val supported = deviceConfigProvider.getDeviceConfig().isSunmiD3Mini
    private val preferences by lazy { context.getSharedPreferences("cash_drawer", Context.MODE_PRIVATE) }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    var localEnabled: Boolean
        get() = preferences.getBoolean("enabled", false)
        set(value) = preferences.edit { putBoolean("enabled", value) }

    // A cached receipt or a retried request can return the same successful booking.
    @Synchronized
    private fun claim(id: UUID): Boolean {
        if (!cashDrawerEnabled(supported, terminalConfig.value.cashDrawerOverride, localEnabled)) return false
        val recent = preferences.getString("recent", null)?.split(',').orEmpty()
        if (id.toString() in recent) return false
        preferences.edit { putString("recent", (recent.takeLast(31) + id.toString()).joinToString(",")) }
        return true
    }

    // Keep hardware errors and timeouts separate from the result of the financial transaction.
    fun onBooking(requestId: UUID, confirmedCashId: UUID?) {
        if (!supported || requestId != confirmedCashId) return
        scope.launch {
            try {
                if (claim(requestId)) openSunmiDrawer(context)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("CashDrawer", "Could not open cash drawer", e)
                withContext(Dispatchers.Main) {
                    Toast.makeText(context, R.string.cash_drawer_error, Toast.LENGTH_LONG).show()
                }
            }
        }
    }
}
