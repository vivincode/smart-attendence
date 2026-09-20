package com.smartattendance.app.biometric

import android.content.Context
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat

/**
 * Native Android BiometricPrompt Manager
 *
 * CRITICAL SECURITY INVARIANTS:
 * 1. NEVER store raw fingerprint or face data.
 * 2. NEVER transmit biometric data.
 * 3. Biometric templates are hardware-isolated in the Android Secure Element / TEE.
 * 4. The application receives ONLY the cryptographic authentication result.
 */
class BiometricPromptManager(private val activity: AppCompatActivity) {

    sealed interface BiometricResult {
        object HardwareUnavailable : BiometricResult
        object FeatureUnavailable : BiometricResult
        object NoneEnrolled : BiometricResult
        object AuthenticationFailed : BiometricResult
        data class AuthenticationError(val error: String) : BiometricResult
        object AuthenticationSuccess : BiometricResult
    }

    fun canAuthenticate(): BiometricResult? {
        val manager = BiometricManager.from(activity)
        val authenticators = BIOMETRIC_STRONG or DEVICE_CREDENTIAL

        return when (manager.canAuthenticate(authenticators)) {
            BiometricManager.BIOMETRIC_SUCCESS -> null
            BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> BiometricResult.HardwareUnavailable
            BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE -> BiometricResult.FeatureUnavailable
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> BiometricResult.NoneEnrolled
            else -> BiometricResult.FeatureUnavailable
        }
    }

    fun showBiometricPrompt(
        title: String = "Classroom Biometric Attendance",
        subtitle: String = "Verify your identity to mark attendance for Period 2",
        description: String = "Touch the fingerprint scanner or verify Face ID",
        onResult: (BiometricResult) -> Unit
    ) {
        val executor = ContextCompat.getMainExecutor(activity)

        val promptInfo = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setDescription(description)
            .setAllowedAuthenticators(BIOMETRIC_STRONG or DEVICE_CREDENTIAL)
            .build()

        val prompt = BiometricPrompt(activity, executor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                super.onAuthenticationError(errorCode, errString)
                onResult(BiometricResult.AuthenticationError(errString.toString()))
            }

            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                super.onAuthenticationSucceeded(result)
                // Zero biometric data exposed to app: Only the success token
                onResult(BiometricResult.AuthenticationSuccess)
            }

            override fun onAuthenticationFailed() {
                super.onAuthenticationFailed()
                onResult(BiometricResult.AuthenticationFailed)
            }
        })

        prompt.authenticate(promptInfo)
    }
}
