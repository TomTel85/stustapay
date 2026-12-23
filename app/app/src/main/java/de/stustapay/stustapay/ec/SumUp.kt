package de.stustapay.stustapay.ec

import android.app.Activity
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.sumup.checkout.core.models.TransactionInfo
import com.sumup.merchant.reader.api.SumUpAPI
import com.sumup.merchant.reader.api.SumUpCheckoutContract
import com.sumup.merchant.reader.api.SumUpLoginContract
import com.sumup.merchant.reader.api.SumUpCardReaderPageContract
import com.sumup.merchant.reader.models.SavedCardReaderDetailsResult
import com.sumup.merchant.reader.api.SumUpLogin
import com.sumup.merchant.reader.api.SumUpPayment
import de.stustapay.stustapay.R
import de.stustapay.stustapay.repository.TerminalConfigRepository
import de.stustapay.stustapay.repository.TerminalConfigState
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withTimeoutOrNull
import javax.inject.Inject
import javax.inject.Singleton
import com.sumup.reader.sdk.api.SumUpState as SumUpReaderState

internal fun toUserFacingSumUpConfigError(message: String): String {
    val detail = when {
        message == "no terminal ec secrets in config" ->
            "No SumUp credentials are configured for this terminal."
        message.startsWith("invalid affiliate key") ->
            "The configured SumUp affiliate key is invalid."
        message == "no terminal configuration for ec" ->
            "No terminal configuration is available for SumUp payments."

        else -> message.toSentence()
    }

    return "Failed to load SumUp configuration. $detail"
}

private fun String.toSentence(): String {
    val trimmed = trim()
    if (trimmed.isEmpty()) {
        return "Unknown error."
    }

    val capitalized = trimmed.replaceFirstChar { first ->
        if (first.isLowerCase()) {
            first.titlecase()
        } else {
            first.toString()
        }
    }

    return if (capitalized.endsWith('.') || capitalized.endsWith('!') || capitalized.endsWith('?')) {
        capitalized
    } else {
        "$capitalized."
    }
}

data class ECTerminalConfig(
    val name: String,
    val id: String,
    val eventName: String,
    val enableCardPayment: Boolean = false,
)

data class SumUpConfig(
    val affiliateKey: String,
    val apiKey: String,
    val merchantCode: String,
    val terminal: ECTerminalConfig,
)

internal fun shouldEnableTipOnCardReader(terminalConfig: ECTerminalConfig, payment: ECPayment): Boolean {
    return terminalConfig.enableCardPayment && payment.allowTipOnCardReader
}

internal fun isExpectedSumUpMerchant(loggedInMerchantCode: String?, expectedMerchantCode: String): Boolean {
    return expectedMerchantCode.isNotBlank() && loggedInMerchantCode == expectedMerchantCode
}

data class SumUpReaderInfo(
    val connected: Boolean = false,
    val serialNumber: String? = null,
    val model: String? = null,
    val lastKnownBatteryPercentage: Int? = null,
)

/** Pairing is separate from checkout. Returning from settings alone does not prove a connection. */
internal suspend fun connectSumUpReader(
    connected: () -> Boolean,
    hasSavedReader: () -> Boolean,
    reconnect: suspend () -> Unit,
    pair: suspend () -> Unit,
): Boolean {
    if (connected()) return true
    if (hasSavedReader()) {
        reconnect()
        if (connected()) return true
    }
    pair()
    return connected()
}

internal fun sumUpCheckoutFailure(resultCode: Int, message: String?): SumUpState.Error {
    val result = SumUp.SumUpResultCode.fromInt(resultCode)
    val mayHaveCreatedCharge = result == SumUp.SumUpResultCode.ERROR_DUPLICATE_FOREIGN_TX_ID ||
        result == SumUp.SumUpResultCode.ERROR_UNKNOWN_TRANSACTION_STATUS || result == null
    val errorMessage = when (result) {
        SumUp.SumUpResultCode.ERROR_DUPLICATE_FOREIGN_TX_ID ->
            "Duplicate transaction ID. Pending payment will be reconciled by the server."
        SumUp.SumUpResultCode.ERROR_UNKNOWN_TRANSACTION_STATUS, null ->
            "Payment status is unknown. Pending payment will be reconciled by the server."
        else -> "checkout result: $result: $message"
    }
    return SumUpState.Error(errorMessage, mayHaveCreatedCharge)
}

sealed interface SumUpConfigState {
    data class OK(val cfg: SumUpConfig) : SumUpConfigState
    data class Error(val msg: String) : SumUpConfigState
}

enum class SumUpAction {
    None, LoginUserPassword, LoginToken, Checkout, OldSettings, CardReader,
}

/** if the action is requested, does it need a login? */
val sumUpActionDependencies: Map<SumUpAction, Boolean> = mapOf(
    Pair(SumUpAction.LoginUserPassword, false),
    Pair(SumUpAction.LoginToken, false),
    Pair(SumUpAction.Checkout, true),
    Pair(SumUpAction.OldSettings, true),
    Pair(SumUpAction.CardReader, true),
)

data class SumUpPaymentState(
    /**
     * since the activity launching returns by callbacks,
     * we need to remember what we wanted to do...
     */
    var targetAction: SumUpAction = SumUpAction.None,
    var config: SumUpConfig? = null,
    var payment: ECPayment? = null,
    var beforeCheckoutLaunch: (() -> Boolean)? = null,
    var actionsDone: MutableSet<SumUpAction> = mutableSetOf()
)

/**
 * represents the sumup interaction.
 * I'm sorry, but this whole global state machine mess is because all of sumup's state is global.
 */
@Singleton
class SumUp @Inject constructor(
    private val terminalConfigRepository: TerminalConfigRepository,
) {
    private val _paymentStatus = MutableStateFlow<SumUpState>(SumUpState.None)

    /** payment progress */
    val paymentStatus = _paymentStatus.asStateFlow()

    private val _status = MutableStateFlow("no status")

    /** status message */
    val status = _status.asStateFlow()

    private val _loginStatus = MutableStateFlow<String?>(null)

    /** login username/merchant status */
    val loginStatus = _loginStatus.asStateFlow()
    private var _loginApiKeyUsed: String? = null

    enum class SumUpResultCode(val code: Int) {
        SUCCESSFUL(1),
        ERROR_TRANSACTION_FAILED(2),
        ERROR_GEOLOCATION_REQUIRED(3),
        ERROR_INVALID_PARAM(4),
        ERROR_INVALID_TOKEN(5),
        ERROR_NO_CONNECTIVITY(6),
        ERROR_PERMISSION_DENIED(7),
        ERROR_NOT_LOGGED_IN(8),
        ERROR_DUPLICATE_FOREIGN_TX_ID(9),
        ERROR_INVALID_AFFILIATE_KEY(10),
        ERROR_ALREADY_LOGGED_IN(11),
        ERROR_INVALID_AMOUNT_DECIMALS(12),
        ERROR_API_LEVEL_TOO_LOW(13),
        ERROR_CARD_READER_SETTINGS_OFF(14),
        ERROR_UNKNOWN_TRANSACTION_STATUS(15), ;

        companion object {
            private val map = SumUpResultCode.values().associateBy(SumUpResultCode::code)
            fun fromInt(type: Int) = map[type]
        }
    }

    /**
     * global configuration for our statemachine...
     */
    private var sumUpPaymentState = SumUpPaymentState()
    private var attachedActivity: ComponentActivity? = null
    private var loginLauncher: ActivityResultLauncher<SumUpLogin>? = null
    private var checkoutLauncher: ActivityResultLauncher<SumUpPayment>? = null
    private var cardReaderLauncher: ActivityResultLauncher<Void?>? = null
    private var initialized = false

    private val _readerInfo = MutableStateFlow(SumUpReaderInfo())
    val readerInfo = _readerInfo.asStateFlow()

    /** Register before STARTED, using stable keys to receive results after activity recreation. */
    fun attachActivity(activity: ComponentActivity) {
        if (attachedActivity === activity) {
            return
        }
        attachedActivity = activity
        loginLauncher = activity.activityResultRegistry.register(
            "sumup.login", activity, SumUpLoginContract()
        ) { result -> loginResult(activity, result.resultCode, result.data?.extras) }
        checkoutLauncher = activity.activityResultRegistry.register(
            "sumup.checkout", activity, SumUpCheckoutContract()
        ) { result -> paymentResult(activity, result.resultCode, result.data?.extras) }
        cardReaderLauncher = activity.activityResultRegistry.register(
            "sumup.reader", activity, SumUpCardReaderPageContract()
        ) { cardReaderResult(activity) }
        activity.lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onDestroy(owner: LifecycleOwner) {
                if (attachedActivity === activity) {
                    attachedActivity = null
                    loginLauncher = null
                    checkoutLauncher = null
                    cardReaderLauncher = null
                }
            }
        })
        // Initialize before restored results can be delivered when the activity starts.
        ensureInitialized()
    }

    private fun ensureInitialized(): Boolean {
        val activity = attachedActivity
        if (activity == null) {
            _status.update { "sumup activity missing" }
            return false
        }
        if (!initialized) {
            SumUpReaderState.init(activity.applicationContext)
            initialized = true
            updateLoginInfo()
            refreshReaderInfo()
            _status.update { "sumup api initialized" }
        }
        return true
    }

    fun refreshReaderInfo() {
        if (!initialized) {
            return
        }
        val details = SumUpAPI.getSavedCardReaderDetails()
        _readerInfo.value = when (details) {
            is SavedCardReaderDetailsResult.SavedCardReaderDetails -> SumUpReaderInfo(
                connected = SumUpAPI.isCardReaderConnected(),
                serialNumber = details.serialNumber,
                model = details.readerType?.name,
                lastKnownBatteryPercentage = details.lastKnownBatteryPercentage,
            )
            else -> SumUpReaderInfo(connected = SumUpAPI.isCardReaderConnected())
        }
    }

    private fun checkResultCode(stage: String, resultCode: Int): Boolean {
        // the activity result code seems to equals the sumup result code
        // and the sumup result codes are custom, hence >= than the first user definable result code.
        // -1 is default success, 0 is aborted, which we both don't expect.
        if (resultCode < Activity.RESULT_FIRST_USER) {
            _paymentStatus.update { SumUpState.Failed("$stage was aborted or cancelled: $resultCode") }
            return false
        }

        return true
    }


    private fun nextAction(context: Activity) {
        val needsLogin = sumUpActionDependencies[sumUpPaymentState.targetAction]
        if (needsLogin == null) {
            Log.e(
                "TeamFestlichPay",
                "unknown ec action login requirement for ${sumUpPaymentState.targetAction}"
            )
            return
        }

        var nextAction: SumUpAction = sumUpPaymentState.targetAction
        if (nextAction in sumUpPaymentState.actionsDone) {
            return
        }

        val cfg = sumUpPaymentState.config
        if (cfg == null) {
            _paymentStatus.update { SumUpState.Error("no payment state config for next action") }
            return
        }

        // if needed, perform token login.
        if (needsLogin) {
            // logout if we're currently logged in with the wrong api key
            if (_loginApiKeyUsed != cfg.apiKey) {
                SumUpAPI.logout()
            }

            if (!SumUpAPI.isLoggedIn()) {
                nextAction = SumUpAction.LoginToken
            }
        }

        // record the soon-done action.
        sumUpPaymentState.actionsDone.add(
            nextAction
        )

        when (nextAction) {
            SumUpAction.None -> {}
            SumUpAction.LoginUserPassword -> {
                openLogin(context)
            }

            SumUpAction.LoginToken -> {
                openTokenLogin(context)
            }

            SumUpAction.Checkout -> {
                openCheckout(context)
            }

            SumUpAction.CardReader -> {
                openCardReaderPage(context)
            }

            SumUpAction.OldSettings -> {
                openOldSettings(context)
            }
        }
    }


    private suspend fun setState(
        target: SumUpAction,
        payment: ECPayment? = null,
        beforeCheckoutLaunch: (() -> Boolean)? = null,
    ): Boolean {
        return when (val sumUpConfig = fetchConfig()) {
            is SumUpConfigState.Error -> {
                _paymentStatus.update { SumUpState.Failed(toUserFacingSumUpConfigError(sumUpConfig.msg)) }
                false
            }

            is SumUpConfigState.OK -> {
                _paymentStatus.update { SumUpState.None }

                // set up the state machine
                sumUpPaymentState = SumUpPaymentState(
                    targetAction = target,
                    config = sumUpConfig.cfg,
                    payment = payment,
                    beforeCheckoutLaunch = beforeCheckoutLaunch,
                )
                true
            }
        }
    }


    private suspend fun fetchConfig(): SumUpConfigState {
        val sumUpConfig: SumUpConfig

        when (val terminalConfig = terminalConfigRepository.terminalConfigState.value) {
            is TerminalConfigState.Success -> {
                val cfg = terminalConfig.config
                val secrets = cfg.till?.sumupSecrets
                if (secrets == null) {
                    return SumUpConfigState.Error("no terminal ec secrets in config")
                }
                if (!secrets.sumupAffiliateKey.startsWith("sup_afk")) {
                    return SumUpConfigState.Error("invalid affiliate key: '${secrets.sumupAffiliateKey}'")
                }
                if (secrets.sumupMerchantCode.isBlank()) {
                    return SumUpConfigState.Error("no sumup merchant configured")
                }

                sumUpConfig = SumUpConfig(
                    affiliateKey = secrets.sumupAffiliateKey,
                    apiKey = secrets.sumupApiKey,
                    merchantCode = secrets.sumupMerchantCode,
                    terminal = ECTerminalConfig(
                        name = cfg.name,
                        id = cfg.id.toString(),
                        eventName = cfg.eventName,
                        enableCardPayment = cfg.till?.enableCardPayment ?: false
                    )
                )
            }

            else -> {
                return SumUpConfigState.Error("no terminal configuration for ec")
            }
        }

        return SumUpConfigState.OK(sumUpConfig)
    }

    fun isLoggedIn(): Boolean {
        if (!ensureInitialized()) {
            return false
        }
        return SumUpAPI.isLoggedIn()
    }

    /**
     * open the sumup login screen.
     */
    suspend fun login(
        context: Activity,
    ) {
        if (!ensureInitialized()) {
            _paymentStatus.update { SumUpState.Error("sumup api not initialized") }
            return
        }
        if (setState(target = SumUpAction.LoginUserPassword, payment = null)) {
            nextAction(context)
        }
    }

    /**
     * log in via access token
     */
    suspend fun tokenLogin(
        context: Activity,
    ) {
        if (!ensureInitialized()) {
            _paymentStatus.update { SumUpState.Error("sumup api not initialized") }
            return
        }
        if (setState(target = SumUpAction.LoginToken, payment = null)) {
            nextAction(context)
        }
    }

    /**
     * logout from sumup account.
     */
    suspend fun logout() {
        if (!ensureInitialized()) {
            return
        }
        SumUpAPI.logout()
        _loginApiKeyUsed = null
        _loginStatus.update { null }
        _status.update { "logged out." }
        refreshReaderInfo()
    }

    /** No payment or checkout callback is installed while the operator pairs the reader. */
    suspend fun prepareReader(context: Activity): String? {
        if (!ensureInitialized()) return "SumUp API not initialized"
        val cfg = when (val config = fetchConfig()) {
            is SumUpConfigState.OK -> config.cfg
            is SumUpConfigState.Error -> return toUserFacingSumUpConfigError(config.msg)
        }
        if (SumUpAPI.isLoggedIn() && _loginApiKeyUsed != cfg.apiKey) SumUpAPI.logout()
        if (!SumUpAPI.isLoggedIn()) {
            tokenLogin(context)
            val login = paymentStatus.first { it !is SumUpState.None && it !is SumUpState.Started }
            if (login != SumUpState.Ready) return login.msg()
        }
        if (!isExpectedSumUpMerchant(SumUpAPI.getCurrentMerchant()?.merchantCode, cfg.merchantCode)) {
            logout()
            return "SumUp merchant mismatch"
        }
        val connected = connectSumUpReader(
            connected = { SumUpAPI.isCardReaderConnected() },
            hasSavedReader = ::hasSavedReader,
            reconnect = {
                SumUpAPI.prepareForCheckout()
                withTimeoutOrNull(5_000L) {
                    while (!SumUpAPI.isCardReaderConnected()) delay(200)
                }
            },
            pair = {
                cardReaderSettings(context)
                paymentStatus.first { it !is SumUpState.None && it !is SumUpState.Started }
            },
        )
        return if (connected) null else context.getString(R.string.ec_reader_disconnected)
    }

    private fun hasSavedReader() =
        SumUpAPI.getSavedCardReaderDetails() is SavedCardReaderDetailsResult.SavedCardReaderDetails

    /**
     * initiates a ec payment.
     *
     * first, creates the payment definition,
     * then launches the sumup payment activity.
     */
    suspend fun pay(
        context: Activity,
        payment: ECPayment,
        beforeCheckoutLaunch: (() -> Boolean)? = null,
    ) {
        if (!ensureInitialized()) {
            _paymentStatus.update { SumUpState.Error("sumup api not initialized") }
            return
        }
        // Reset the payment state to avoid any leftover state from previous attempts
        _paymentStatus.update { SumUpState.None }
        
        if (setState(
                target = SumUpAction.Checkout,
                payment = payment,
                beforeCheckoutLaunch = beforeCheckoutLaunch,
            )) {
            nextAction(context)
        }
    }

    /**
     * for quicker payments, wake the ec reader in advance.
     */
    suspend fun wakeup() {
        if (!ensureInitialized()) {
            return
        }
        // wake the device for a faster experience
        if (SumUpAPI.isLoggedIn() && hasSavedReader()) {
            SumUpAPI.prepareForCheckout()
        }
    }

    /**
     * show the deprecated settings menu
     */
    suspend fun settingsOld(
        context: Activity
    ) {
        if (!ensureInitialized()) {
            _paymentStatus.update { SumUpState.Error("sumup api not initialized") }
            return
        }
        if (setState(target = SumUpAction.OldSettings, payment = null)) {
            nextAction(context)
        }
    }

    /**
     * opens the card reader settings activity.
     */
    suspend fun cardReaderSettings(
        context: Activity
    ) {
        if (!ensureInitialized()) {
            _paymentStatus.update { SumUpState.Error("sumup api not initialized") }
            return
        }
        if (setState(target = SumUpAction.CardReader, payment = null)) {
            nextAction(context)
        }
    }

    /**
     * Attempt to wake an already connected reader without opening the connection flow.
     * Returns true when direct activation was attempted successfully.
     */
    suspend fun reactivateConnectedReader(): Boolean {
        if (!ensureInitialized()) {
            _paymentStatus.update { SumUpState.Error("sumup api not initialized") }
            return false
        }
        if (!SumUpAPI.isLoggedIn() || !hasSavedReader()) {
            return false
        }

        return try {
            // prepareForCheckout can reconnect a saved reader; it does not confirm a connection.
            SumUpAPI.prepareForCheckout()
            refreshReaderInfo()
            true
        } catch (exc: Exception) {
            _paymentStatus.update {
                SumUpState.Error("failed to activate connected card reader: ${exc.message ?: "unknown error"}")
            }
            false
        }
    }


    /**
     * perform login at sumup api.
     * calls back to loginResult.
     */
    private fun openLogin(context: Activity) {
        val cfg = sumUpPaymentState.config
        if (cfg == null) {
            _paymentStatus.update { SumUpState.Error("no config present in login") }
            return
        }

        val sumupLogin = SumUpLogin.builder(cfg.affiliateKey).build()

        loginLauncher!!.launch(sumupLogin)
    }

    /**
     * perform login at sumup api.
     * calls back to loginResult.
     */
    private fun openTokenLogin(context: Activity) {
        val cfg = sumUpPaymentState.config
        if (cfg == null) {
            _paymentStatus.update { SumUpState.Error("no config present in login") }
            return
        }
        // remember which api key is currently logged in
        _loginApiKeyUsed = cfg.apiKey

        val sumupLogin = SumUpLogin.builder(cfg.affiliateKey).accessToken(cfg.apiKey).build()

        loginLauncher!!.launch(sumupLogin)
    }

    /**
     * called from MainActivity when SumUp Login Activity returns.
     */
    private fun loginResult(context: Activity, resultCode: Int, extras: Bundle?) {
        if (!checkResultCode("login", resultCode)) {
            _paymentStatus.update { SumUpState.Failed("login was aborted or cancelled: $resultCode") }
            _loginApiKeyUsed = null
            return
        }
        if (extras == null) {
            _paymentStatus.update { SumUpState.Error("no sumup login result intent extras") }
            _loginApiKeyUsed = null
            return
        }

        val resultMsg = extras.getString(SumUpAPI.Response.MESSAGE)
        when (val result = SumUpResultCode.fromInt(extras.getInt(SumUpAPI.Response.RESULT_CODE))) {
            SumUpResultCode.SUCCESSFUL, SumUpResultCode.ERROR_ALREADY_LOGGED_IN -> {
                updateLoginInfo()
                if (sumUpPaymentState.targetAction == SumUpAction.LoginToken ||
                    sumUpPaymentState.targetAction == SumUpAction.LoginUserPassword
                ) {
                    _paymentStatus.value = SumUpState.Ready
                } else {
                    nextAction(context)
                }
            }

            SumUpResultCode.ERROR_INVALID_TOKEN -> {
                _loginApiKeyUsed = null
                _paymentStatus.update { SumUpState.Error("sumup login token invalid: $resultMsg") }
            }

            else -> {
                _loginApiKeyUsed = null
                _paymentStatus.update { SumUpState.Error("sumup login result: $result: $resultMsg") }
            }
        }
    }

    /**
     * create a payment.
     * will call back to paymentResult.
     */
    private fun openCheckout(context: Activity) {
        if (!SumUpAPI.isLoggedIn()) {
            _paymentStatus.update { SumUpState.Error("not logged in when checking out") }
            return
        }

        val payment = sumUpPaymentState.payment
        if (payment == null) {
            _paymentStatus.update { SumUpState.Error("no payment status") }
            return
        }

        val cfg = sumUpPaymentState.config
        if (cfg == null) {
            _paymentStatus.update { SumUpState.Error("no payment status") }
            return
        }
        val loggedInMerchantCode = SumUpAPI.getCurrentMerchant()?.merchantCode
        if (!isExpectedSumUpMerchant(loggedInMerchantCode, cfg.merchantCode)) {
            SumUpAPI.logout()
            _loginApiKeyUsed = null
            _loginStatus.update { "no logged in merchant" }
            _paymentStatus.update {
                SumUpState.Error(
                    "SumUp merchant mismatch. Expected ${cfg.merchantCode}, got ${loggedInMerchantCode ?: "no logged in merchant"}."
                )
            }
            return
        }

        // The connection can drop between registration and launch.
        if (sumUpPaymentState.beforeCheckoutLaunch != null && !SumUpAPI.isCardReaderConnected()) {
            _paymentStatus.value = SumUpState.Error(context.getString(R.string.ec_reader_disconnected))
            return
        }

        val sumUpPaymentBuilder = SumUpPayment.builder()
            // minimum 1.00
            .total(payment.amount).currency(SumUpPayment.Currency.EUR)
            // We don't set tip here to avoid issues with the tipOnCardReader option
            // The tip will be handled by the card reader if enabled
            .title("${cfg.terminal.eventName} ${payment.tag.uidHex()} ${payment.id}")
            //.receiptEmail("dummy@sft.lol") // todo: pre-set if the user has provided their email
            //.receiptSMS("+00000000000")
            .addAdditionalInfo("Terminal", cfg.terminal.name)
            .addAdditionalInfo("TerminalID", cfg.terminal.id)
            .addAdditionalInfo("Tag", payment.tag.toString())
            // stustapay order uuid
            .foreignTransactionId(payment.id)
            // optional: skip the success screen
            .skipSuccessScreen()
            // optional: skip the failed screen
            .skipFailedScreen()
            // Return UNKNOWN_TRANSACTION_STATUS on timeout so the server can reconcile a possible charge.
            .configureRetryPolicy(2_000L, 60_000L, false)

        // Only enable tip on card reader if card payment is enabled and the flow allows tipping.
        if (shouldEnableTipOnCardReader(cfg.terminal, payment)) {
            sumUpPaymentBuilder.tipOnCardReader()
        }

        val sumUpPayment = sumUpPaymentBuilder.build()

        _paymentStatus.update { SumUpState.Started(payment.id) }

        if (sumUpPaymentState.beforeCheckoutLaunch?.invoke() == false) {
            _paymentStatus.update { SumUpState.Error("Could not persist payment launch state") }
            return
        }
        checkoutLauncher!!.launch(sumUpPayment)
    }

    private fun paymentResult(context: Activity, resultCode: Int, extras: Bundle?) {
        refreshReaderInfo()
        if (resultCode < Activity.RESULT_FIRST_USER) {
            // Completely reset state machine on failure
            sumUpPaymentState = SumUpPaymentState()
            _paymentStatus.update { SumUpState.Error("Missing checkout result: $resultCode", mayHaveCreatedCharge = true) }
            return
        }

        if (extras == null) {
            // Completely reset state machine on failure
            sumUpPaymentState = SumUpPaymentState()
            _paymentStatus.update { sumUpCheckoutFailure(0, "Missing checkout result") }
            return
        }

        val resultMsg = extras.getString(SumUpAPI.Response.MESSAGE)
        when (SumUpResultCode.fromInt(extras.getInt(SumUpAPI.Response.RESULT_CODE))) {
            SumUpResultCode.SUCCESSFUL -> {
                val resultString = extras.getString(SumUpAPI.Response.MESSAGE)
                val txCode = extras.getString(SumUpAPI.Response.TX_CODE)
                // val receiptSent = extras.getBoolean(SumUpAPI.Response.RECEIPT_SENT)

                // TODO: when we have apilevel 33:
                // val txInfo = extras.getParcelable(SumUpAPI.Response.TX_INFO, TransactionInfo::class.java)
                @Suppress("DEPRECATION") val txInfo =
                    extras.getParcelable<TransactionInfo>(SumUpAPI.Response.TX_INFO)
                _paymentStatus.update {
                    SumUpState.Success(
                        msg = resultString ?: "no info",
                        txCode = txCode ?: "no transaction code",
                        txInfo = txInfo,
                    )
                }

                // Successful payment, set state to None for next payment
                val config = sumUpPaymentState.config
                sumUpPaymentState = SumUpPaymentState(config = config)

                nextAction(context)
            }

            else -> {
                sumUpPaymentState = SumUpPaymentState()
                _paymentStatus.update {
                    sumUpCheckoutFailure(extras.getInt(SumUpAPI.Response.RESULT_CODE), resultMsg)
                }
            }
        }
    }

    private fun openOldSettings(context: Activity) {
        openCardReaderPage(context)
    }

    private fun openCardReaderPage(context: Activity) {
        cardReaderLauncher!!.launch(null)
    }

    private fun cardReaderResult(context: Activity) {
        refreshReaderInfo()
        // A late settings result must never advance a different checkout.
        if (sumUpPaymentState.targetAction != SumUpAction.CardReader &&
            sumUpPaymentState.targetAction != SumUpAction.OldSettings
        ) return
        _paymentStatus.value = if (_readerInfo.value.connected) {
            SumUpState.Ready
        } else {
            SumUpState.Failed(context.getString(R.string.ec_reader_disconnected))
        }
    }

    private fun updateLoginInfo(): String {
        val loggedInMerchant = SumUpAPI.getCurrentMerchant()
        val merchantInfo = if (loggedInMerchant != null) { // == isLoggedIn()
            val loginId = loggedInMerchant.merchantCode
            val currency = loggedInMerchant.currency.isoCode
            "$loginId ($currency)"
        } else {
            "no logged in merchant"
        }
        _loginStatus.update { merchantInfo }
        refreshReaderInfo()
        return merchantInfo
    }
}
