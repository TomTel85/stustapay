package de.stustapay.stustapay.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.platform.app.InstrumentationRegistry
import dagger.hilt.android.EntryPointAccessors
import de.stustapay.stustapay.R
import de.stustapay.stustapay.ui.hilt.DeviceConfigEntryPoint
import de.stustapay.stustapay.ui.settings.SettingsView
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class CashDrawerSettingsTest {
    @get:Rule val compose = createComposeRule()

    @Test fun localSwitchIsOnlyAvailableOnSupportedDevices() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val drawer = EntryPointAccessors.fromApplication(context, DeviceConfigEntryPoint::class.java).cashDrawer()
        val initial = drawer.localEnabled
        compose.setContent { SettingsView() }
        val tile = compose.onNodeWithText(context.getString(R.string.cash_drawer_title))
        if (!drawer.supported) {
            tile.assertDoesNotExist()
            return
        }
        try {
            tile.performScrollTo().assertIsDisplayed().performClick()
            compose.runOnIdle { assertEquals(!initial, drawer.localEnabled) }
            if (initial) tile.assertIsOff() else tile.assertIsOn()
            tile.performClick()
            if (initial) tile.assertIsOn() else tile.assertIsOff()
            compose.runOnIdle { assertEquals(initial, drawer.localEnabled) }
        } finally {
            drawer.localEnabled = initial
        }
    }
}
