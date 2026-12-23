package de.stustapay.stustapay.device

import android.content.Context
import com.sunmi.peripheral.printer.InnerPrinterCallback
import com.sunmi.peripheral.printer.InnerPrinterManager
import com.sunmi.peripheral.printer.InnerResultCallback
import com.sunmi.peripheral.printer.SunmiPrinterService
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull

internal suspend fun <T : Any> withSunmiPrinter(context: Context, action: suspend (SunmiPrinterService) -> T): T {
    val manager = InnerPrinterManager.getInstance()
    val connection = CompletableDeferred<SunmiPrinterService>()
    val callback = object : InnerPrinterCallback() {
        override fun onConnected(service: SunmiPrinterService) {
            connection.complete(service)
        }

        override fun onDisconnected() {
            connection.completeExceptionally(IllegalStateException("SUNMI printer disconnected"))
        }
    }
    try {
        check(manager.bindService(context, callback)) { "SUNMI printer service unavailable" }
        return withTimeoutOrNull(3000) { action(connection.await()) }
            ?: error("SUNMI printer timed out")
    } finally {
        manager.unBindService(context, callback)
    }
}

internal suspend fun openSunmiDrawer(context: Context) = withSunmiPrinter(context) { printer ->
    val result = CompletableDeferred<Boolean>()
    printer.openDrawer(object : InnerResultCallback() {
        override fun onRunResult(success: Boolean) {
            result.complete(success)
        }

        override fun onRaiseException(code: Int, message: String?) {
            result.completeExceptionally(IllegalStateException("SUNMI drawer error $code: $message"))
        }

        override fun onReturnString(value: String?) = Unit
        override fun onPrintResult(code: Int, message: String?) = Unit
    })
    check(result.await()) { "SUNMI rejected drawer command" }
}
