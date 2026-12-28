package de.stustapay.stustapay.ec

import io.opentelemetry.exporter.otlp.http.metrics.OtlpHttpMetricExporter
import io.opentelemetry.sdk.metrics.SdkMeterProvider
import io.opentelemetry.sdk.metrics.export.PeriodicMetricReader
import io.opentelemetry.sdk.trace.SdkTracerProvider
import org.junit.Test

class SumUpTelemetryStartupTest {
    @Test
    fun sumUpCanBuildItsTracerProvider() {
        // The SumUp reader does this on startup, before a payment is initiated.
        SdkTracerProvider.builder().build().close()
    }

    @Test
    fun sumUpCanRegisterItsMetricReader() {
        val exporter = OtlpHttpMetricExporter.builder().setEndpoint("http://127.0.0.1:4318/v1/metrics").build()
        val reader = PeriodicMetricReader.builder(exporter).build()
        SdkMeterProvider.builder().registerMetricReader(reader).build().close()
    }
}
