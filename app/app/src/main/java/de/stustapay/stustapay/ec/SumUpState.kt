package de.stustapay.stustapay.ec

import com.sumup.checkout.core.models.TransactionInfo

sealed interface SumUpState {
    fun msg(): String

    object None : SumUpState {
        override fun msg(): String {
            return "sumup idle"
        }
    }

    /** Login or reader settings returned without starting a transaction. */
    data object Ready : SumUpState {
        override fun msg() = "sumup ready"
    }

    data class Started(
        val transactionId: String
    ) : SumUpState {
        override fun msg(): String {
            return "sumup transaction started: $transactionId"
        }
    }

    data class Failed(
        val msg: String,
        val canceled: Boolean = false,
    ) : SumUpState {
        override fun msg(): String {
            return msg
        }
    }

    data class Success(
        val msg: String,
        val txCode: String,
        val txInfo: TransactionInfo?,
    ) : SumUpState {
        override fun msg(): String {
            return "sumup transaction success: $msg"
        }
    }

    data class Error(
        val msg: String,
        val mayHaveCreatedCharge: Boolean = false,
        val readerFallbackAllowed: Boolean = false,
    ) : SumUpState {
        override fun msg(): String {
            return "sumup transaction error: $msg"
        }
    }
}
