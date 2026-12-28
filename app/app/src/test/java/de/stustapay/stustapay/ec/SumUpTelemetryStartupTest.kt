package de.stustapay.stustapay.ec

import io.opentelemetry.sdk.trace.SdkTracerProvider
import org.junit.Test

class SumUpTelemetryStartupTest {
    @Test
    fun sumUpCanBuildItsTracerProvider() {
        // The SumUp reader does this on startup, before a payment is initiated.
        SdkTracerProvider.builder().build().close()
    }
}
