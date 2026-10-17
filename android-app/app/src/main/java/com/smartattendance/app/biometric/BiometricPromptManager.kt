package com.smartattendance.app.biometric

import android.content.Context
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import java.security.Signature
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow

sealed interface BiometricAvailability {
    data object Available : BiometricAvailability
    data class NoBiometricEnrolled(
        val message: String = "Please register fingerprint or device biometric in phone settings before marking attendance."
    ) : BiometricAvailability
    data class NoHardware(
        val message: String = "Biometric authentication is not supported on this device."
    ) : BiometricAvailability
    data class Unavailable(
        val message: String = "Biometric hardware is currently unavailable on this device."
    ) : BiometricAvailability
}

sealed interface BiometricResult {
    data object HardwareUnavailable : BiometricResult
    data object FeatureUnavailable : BiometricResult
    data object AuthenticationNotSet : BiometricResult
    data class AuthenticationCancelled(val message: String = "Verification cancelled.") : BiometricResult
    data class AuthenticationError(val error: String, val isCancelled: Boolean = false) : BiometricResult
    data object AuthenticationFailed : BiometricResult
    data class AuthenticationSuccess(val method: String = "BIOMETRIC") : BiometricResult
    data class CryptoAuthenticationSuccess(
        val signature: Signature,
        val method: String = "CRYPTO_BIOMETRIC"
    ) : BiometricResult
}

class BiometricPromptManager(
    private val activity: AppCompatActivity
) {
    private val resultChannel = Channel<BiometricResult>(Channel.BUFFERED)
    val promptResults: Flow<BiometricResult> = resultChannel.receiveAsFlow()

    fun canAuthenticate(context: Context = activity): BiometricAvailability {
        val manager = BiometricManager.from(context)
        val authenticators = BIOMETRIC_STRONG or BIOMETRIC_WEAK or DEVICE_CREDENTIAL
        return when (manager.canAuthenticate(authenticators)) {
            BiometricManager.BIOMETRIC_SUCCESS -> BiometricAvailability.Available
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> BiometricAvailability.NoBiometricEnrolled()
            BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE,
            BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> BiometricAvailability.NoHardware()
            else -> BiometricAvailability.Unavailable()
        }
    }

    /**
     * Launches Android BiometricPrompt bound to a hardware-backed Keystore Signature CryptoObject.
     * Unlocks the private key for signing the single-use attendance challenge.
     */
    fun showCryptoBiometricPrompt(
        signature: Signature,
        title: String = "Verify Attendance",
        subtitle: String = "Cryptographic Biometric Verification",
        description: String = "Authenticate with your fingerprint or biometric to cryptographically sign this attendance challenge.",
        onResult: ((BiometricResult) -> Unit)? = null
    ) {
        val emitResult: (BiometricResult) -> Unit = { res ->
            resultChannel.trySend(res)
            onResult?.invoke(res)
        }

        val manager = BiometricManager.from(activity)
        val allAuthenticators = BIOMETRIC_STRONG or BIOMETRIC_WEAK or DEVICE_CREDENTIAL

        when (manager.canAuthenticate(allAuthenticators)) {
            BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> {
                emitResult(BiometricResult.HardwareUnavailable)
                return
            }
            BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE,
            BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> {
                emitResult(BiometricResult.FeatureUnavailable)
                return
            }
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> {
                emitResult(BiometricResult.AuthenticationNotSet)
                return
            }
            else -> Unit
        }

        val executor = ContextCompat.getMainExecutor(activity)
        val callback = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                super.onAuthenticationError(errorCode, errString)
                val isCancel = errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                    errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                    errorCode == BiometricPrompt.ERROR_CANCELED
                if (isCancel) {
                    emitResult(BiometricResult.AuthenticationCancelled("Verification cancelled."))
                } else {
                    emitResult(
                        BiometricResult.AuthenticationError(
                            error = errString.toString(),
                            isCancelled = false
                        )
                    )
                }
            }

            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                super.onAuthenticationSucceeded(result)
                val unlockedSig = result.cryptoObject?.signature ?: signature
                emitResult(BiometricResult.CryptoAuthenticationSuccess(unlockedSig, "CRYPTO_BIOMETRIC"))
            }

            override fun onAuthenticationFailed() {
                super.onAuthenticationFailed()
                emitResult(BiometricResult.AuthenticationFailed)
            }
        }

        val prompt = BiometricPrompt(activity, executor, callback)

        // Prefer BIOMETRIC_STRONG with CryptoObject; fallback to standard prompt if device only has BIOMETRIC_WEAK/CREDENTIAL
        val canStrong = manager.canAuthenticate(BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS
        if (canStrong) {
            try {
                val strongPromptInfo = BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle)
                    .setDescription(description)
                    .setAllowedAuthenticators(BIOMETRIC_STRONG)
                    .setNegativeButtonText("Cancel")
                    .build()
                prompt.authenticate(strongPromptInfo, BiometricPrompt.CryptoObject(signature))
                return
            } catch (_: Exception) {
                // Fall through to standard prompt if CryptoObject binding fails on specific OEM ROM
            }
        }

        val fallbackPromptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setDescription(description)
            .setAllowedAuthenticators(allAuthenticators)
            .build()
        prompt.authenticate(fallbackPromptInfo)
    }

    fun showBiometricPrompt(
        title: String = "Verify Attendance",
        subtitle: String = "Biometric Verification Required",
        description: String = "Use your registered biometric to mark attendance.",
        onResult: ((BiometricResult) -> Unit)? = null
    ) {
        val emitResult: (BiometricResult) -> Unit = { res ->
            resultChannel.trySend(res)
            onResult?.invoke(res)
        }

        val manager = BiometricManager.from(activity)
        val authenticators = BIOMETRIC_STRONG or BIOMETRIC_WEAK or DEVICE_CREDENTIAL

        when (manager.canAuthenticate(authenticators)) {
            BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> {
                emitResult(BiometricResult.HardwareUnavailable)
                return
            }
            BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE,
            BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED -> {
                emitResult(BiometricResult.FeatureUnavailable)
                return
            }
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> {
                emitResult(BiometricResult.AuthenticationNotSet)
                return
            }
            else -> Unit
        }

        val executor = ContextCompat.getMainExecutor(activity)
        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setDescription(description)
            .setAllowedAuthenticators(authenticators)
            .build()

        val prompt = BiometricPrompt(
            activity,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    super.onAuthenticationError(errorCode, errString)
                    val isCancel = errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                        errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                        errorCode == BiometricPrompt.ERROR_CANCELED
                    if (isCancel) {
                        emitResult(BiometricResult.AuthenticationCancelled("Verification cancelled."))
                    } else {
                        emitResult(
                            BiometricResult.AuthenticationError(
                                error = errString.toString(),
                                isCancelled = false
                            )
                        )
                    }
                }

                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    super.onAuthenticationSucceeded(result)
                    emitResult(BiometricResult.AuthenticationSuccess("BIOMETRIC"))
                }

                override fun onAuthenticationFailed() {
                    super.onAuthenticationFailed()
                    emitResult(BiometricResult.AuthenticationFailed)
                }
            }
        )

        prompt.authenticate(promptInfo)
    }
}
