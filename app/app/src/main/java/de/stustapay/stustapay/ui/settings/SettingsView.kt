package de.stustapay.stustapay.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.Switch
import androidx.compose.material.SwitchDefaults
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PointOfSale
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import dagger.hilt.android.EntryPointAccessors
import de.stustapay.stustapay.R
import de.stustapay.stustapay.device.cashDrawerOverride
import de.stustapay.stustapay.ui.common.operator.OperatorActionCard
import de.stustapay.stustapay.ui.common.operator.OperatorPalette
import de.stustapay.stustapay.ui.common.operator.OperatorScaffold
import de.stustapay.stustapay.ui.hilt.DeviceConfigEntryPoint
import de.stustapay.stustapay.ui.nav.NavDest


object SettingsNavDest {
    val root = NavDest("root")
    val connection = NavDest("connection")
    val display = NavDest("display")
    val ecreader = NavDest("ecreader")
    val about = NavDest("about")
}


@Composable
fun SettingsRootView(
    navController: NavHostController,
    navigateBack: () -> Unit,
    onOpenUserManagement: () -> Unit,
) {
    val context = LocalContext.current
    val drawer = if (LocalInspectionMode.current) null else remember(context) {
        EntryPointAccessors.fromApplication(context.applicationContext, DeviceConfigEntryPoint::class.java).cashDrawer()
    }
    OperatorScaffold(
        title = stringResource(R.string.root_item_settings),
        subtitle = stringResource(R.string.settings_subtitle),
        icon = Icons.Filled.Edit,
        iconPainter = painterResource(id = R.drawable.tfpay_logo_mark),
        terminalLabel = stringResource(R.string.settings_terminal_label),
        footerHint = stringResource(R.string.settings_footer_hint),
        footerSection = stringResource(R.string.settings_footer_section),
        footerStatus = stringResource(R.string.settings_footer_status),
        showFooter = false,
        onBack = navigateBack,
    ) {
        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val compactLayout = maxWidth < 760.dp

            Column(
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                if (compactLayout) {
                    OperatorActionCard(
                        title = stringResource(R.string.settings_core_connection),
                        description = stringResource(R.string.settings_core_connection_desc),
                        icon = Icons.Filled.Link,
                        onClick = { navController.navigate(SettingsNavDest.connection.route) },
                        modifier = Modifier.fillMaxWidth(),
                        emphasized = true,
                    )
                    OperatorActionCard(
                        title = stringResource(R.string.settings_ec_reader),
                        description = stringResource(R.string.settings_ec_reader_desc),
                        icon = Icons.Filled.ShoppingCart,
                        onClick = { navController.navigate(SettingsNavDest.ecreader.route) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OperatorActionCard(
                        title = stringResource(R.string.settings_selfservice_display),
                        description = stringResource(R.string.settings_selfservice_display_desc),
                        icon = Icons.Filled.WbSunny,
                        onClick = { navController.navigate(SettingsNavDest.display.route) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        OperatorActionCard(
                            title = stringResource(R.string.settings_core_connection),
                            description = stringResource(R.string.settings_core_connection_desc),
                            icon = Icons.Filled.Link,
                            onClick = { navController.navigate(SettingsNavDest.connection.route) },
                            modifier = Modifier.weight(1f),
                            emphasized = true,
                        )
                        OperatorActionCard(
                            title = stringResource(R.string.settings_ec_reader),
                            description = stringResource(R.string.settings_ec_reader_desc),
                            icon = Icons.Filled.ShoppingCart,
                            onClick = { navController.navigate(SettingsNavDest.ecreader.route) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    OperatorActionCard(
                        title = stringResource(R.string.settings_selfservice_display),
                        description = stringResource(R.string.settings_selfservice_display_desc),
                        icon = Icons.Filled.WbSunny,
                        onClick = { navController.navigate(SettingsNavDest.display.route) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                if (drawer?.supported == true) {
                    val config by drawer.terminalConfig.collectAsStateWithLifecycle()
                    val managed = config.cashDrawerOverride
                    var localEnabled by remember(drawer) { mutableStateOf(drawer.localEnabled) }
                    val enabled = managed ?: localEnabled
                    OperatorActionCard(
                        title = stringResource(R.string.cash_drawer_title),
                        description = stringResource(
                            if (managed == null) R.string.cash_drawer_description else R.string.cash_drawer_managed
                        ),
                        icon = Icons.Filled.PointOfSale,
                        modifier = Modifier.fillMaxWidth().toggleable(
                            value = enabled, enabled = managed == null, role = Role.Switch,
                        ) {
                            drawer.localEnabled = it
                            localEnabled = it
                        },
                        trailingContent = {
                            Switch(
                                checked = enabled,
                                enabled = managed == null,
                                onCheckedChange = null,
                                colors = SwitchDefaults.colors(
                                    checkedThumbColor = OperatorPalette.accent,
                                    uncheckedThumbColor = OperatorPalette.subtitle,
                                    uncheckedTrackColor = OperatorPalette.subtitle,
                                ),
                            )
                        },
                    )
                }

                OperatorActionCard(
                    title = stringResource(R.string.user_title),
                    description = stringResource(R.string.operator_user_desc),
                    icon = Icons.Filled.Person,
                    onClick = onOpenUserManagement,
                    modifier = Modifier.fillMaxWidth(),
                )

                OperatorActionCard(
                    title = stringResource(R.string.settings_about_app),
                    description = stringResource(R.string.settings_about_app_desc),
                    icon = Icons.Filled.Info,
                    onClick = { navController.navigate(SettingsNavDest.about.route) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}


@Preview
@Composable
fun SettingsView(
    leaveView: () -> Unit = {},
    onOpenUserManagement: () -> Unit = {},
) {
    val navController = rememberNavController()

    NavHost(
        navController = navController,
        startDestination = SettingsNavDest.root.route,
        modifier = Modifier.fillMaxSize(),
    ) {
        composable(SettingsNavDest.root.route) {
            SettingsRootView(
                navController = navController,
                navigateBack = leaveView,
                onOpenUserManagement = onOpenUserManagement,
            )
        }
        composable(SettingsNavDest.connection.route) {
            RegistrationView(navigateBack = { navController.popBackStack() })
        }
        composable(SettingsNavDest.ecreader.route) {
            ECSettingsView(navigateBack = { navController.popBackStack() })
        }
        composable(SettingsNavDest.display.route) {
            SelfServiceDisplaySettingsView(navigateBack = { navController.popBackStack() })
        }
        composable(SettingsNavDest.about.route) {
            AboutView(navigateBack = { navController.popBackStack() })
        }
    }
}
