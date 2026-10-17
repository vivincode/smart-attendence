package com.smartattendance.app.security

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

data class GeneratedKeyMetadata(
    val alias: String,
    val publicKeyBase64: String,
    val keyAlgorithm: String, // "SHA256withECDSA" or "SHA256withRSA"
    val keyCurve: String,     // "secp256r1" or "RSA-2048"
    val securityLevel: String // "STRONGBOX", "TEE", or "KEYSTORE"
)

sealed interface SignatureInitResult {
    data class Ready(val signature: Signature, val algorithm: String) : SignatureInitResult
    data class KeyInvalidated(
        val message: String = "Your biometric/device security configuration has changed. Please re-register this device."
    ) : SignatureInitResult
    data class KeyMissing(
        val message: String = "This device is not registered for your student account. Please register this device first."
    ) : SignatureInitResult
    data class Error(val message: String) : SignatureInitResult
}

object KeystoreManager {
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val KEY_PREFIX = "smart_attendance_key_"

    fun getKeyAlias(studentRegisterNo: String): String {
        return "$KEY_PREFIX${studentRegisterNo.trim().uppercase()}"
    }

    fun hasActiveKey(studentRegisterNo: String): Boolean {
        return try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val alias = getKeyAlias(studentRegisterNo)
            keyStore.containsAlias(alias)
        } catch (_: Exception) {
            false
        }
    }

    fun deleteKey(studentRegisterNo: String) {
        try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val alias = getKeyAlias(studentRegisterNo)
            if (keyStore.containsAlias(alias)) {
                keyStore.deleteEntry(alias)
            }
        } catch (_: Exception) {
            // Ignore cleanup errors
        }
    }

    /**
     * Generates a hardware-backed asymmetric key pair inside Android Keystore.
     * Prefers EC P-256 (secp256r1 / SHA256withECDSA) with StrongBox -> TEE fallback,
     * and falls back to RSA-2048 (SHA256withRSA) if EC is unavailable.
     */
    fun generateDeviceKeyPair(studentRegisterNo: String): GeneratedKeyMetadata {
        val alias = getKeyAlias(studentRegisterNo)
        deleteKey(studentRegisterNo)

        // 1. Try EC P-256 with StrongBox (if API >= 28), then TEE, then non-biometric-bound fallback if emulator lacks biometric enrollment for per-use keys
        return try {
            generateEcKeyPair(alias, tryStrongBox = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P, requireBiometricPerUse = true)
        } catch (_: Exception) {
            try {
                generateEcKeyPair(alias, tryStrongBox = false, requireBiometricPerUse = true)
            } catch (_: Exception) {
                try {
                    generateEcKeyPair(alias, tryStrongBox = false, requireBiometricPerUse = false)
                } catch (_: Exception) {
                    generateRsaKeyPair(alias)
                }
            }
        }
    }

    private fun generateEcKeyPair(
        alias: String,
        tryStrongBox: Boolean,
        requireBiometricPerUse: Boolean
    ): GeneratedKeyMetadata {
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
        val builder = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
        )
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)

        if (requireBiometricPerUse) {
            builder.setUserAuthenticationRequired(true)
            builder.setInvalidatedByBiometricEnrollment(true)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setUserAuthenticationParameters(
                    0,
                    KeyProperties.AUTH_BIOMETRIC_STRONG
                )
            } else {
                @Suppress("DEPRECATION")
                builder.setUserAuthenticationValidityDurationSeconds(-1)
            }
        }

        if (tryStrongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            builder.setIsStrongBoxBacked(true)
        }

        kpg.initialize(builder.build())
        val keyPair = kpg.generateKeyPair()
        val publicKeyBase64 = Base64.encodeToString(keyPair.public.encoded, Base64.NO_WRAP)
        val securityLevel = resolveSecurityLevel(keyPair.private, tryStrongBox)

        return GeneratedKeyMetadata(
            alias = alias,
            publicKeyBase64 = publicKeyBase64,
            keyAlgorithm = "SHA256withECDSA",
            keyCurve = "secp256r1",
            securityLevel = securityLevel
        )
    }

    private fun generateRsaKeyPair(alias: String): GeneratedKeyMetadata {
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, ANDROID_KEYSTORE)
        val builder = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
        )
            .setKeySize(2048)
            .setSignaturePaddings(KeyProperties.SIGNATURE_PADDING_RSA_PKCS1)
            .setDigests(KeyProperties.DIGEST_SHA256)

        kpg.initialize(builder.build())
        val keyPair = kpg.generateKeyPair()
        val publicKeyBase64 = Base64.encodeToString(keyPair.public.encoded, Base64.NO_WRAP)
        val securityLevel = resolveSecurityLevel(keyPair.private, false)

        return GeneratedKeyMetadata(
            alias = alias,
            publicKeyBase64 = publicKeyBase64,
            keyAlgorithm = "SHA256withRSA",
            keyCurve = "RSA-2048",
            securityLevel = securityLevel
        )
    }

    private fun resolveSecurityLevel(privateKey: PrivateKey, requestedStrongBox: Boolean): String {
        return try {
            val factory = KeyFactory.getInstance(privateKey.algorithm, ANDROID_KEYSTORE)
            val keyInfo = factory.getKeySpec(privateKey, KeyInfo::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                when (keyInfo.securityLevel) {
                    KeyProperties.SECURITY_LEVEL_STRONGBOX -> "STRONGBOX"
                    KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT -> "TEE"
                    else -> if (requestedStrongBox) "STRONGBOX" else "TEE"
                }
            } else {
                @Suppress("DEPRECATION")
                if (requestedStrongBox) "STRONGBOX" else if (keyInfo.isInsideSecureHardware) "TEE" else "KEYSTORE"
            }
        } catch (_: Exception) {
            if (requestedStrongBox) "STRONGBOX" else "TEE"
        }
    }

    /**
     * Initializes a cryptographic Signature object backed by the student's Android Keystore private key.
     * Detects KeyPermanentlyInvalidatedException when device biometrics or lockscreen changes.
     */
    fun initSignatureForChallenge(studentRegisterNo: String): SignatureInitResult {
        return try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val alias = getKeyAlias(studentRegisterNo)
            if (!keyStore.containsAlias(alias)) {
                return SignatureInitResult.KeyMissing()
            }

            val privateKey = keyStore.getKey(alias, null) as? PrivateKey
                ?: return SignatureInitResult.KeyMissing()

            val algorithm = if (privateKey.algorithm.equals("RSA", ignoreCase = true)) {
                "SHA256withRSA"
            } else {
                "SHA256withECDSA"
            }

            val signature = Signature.getInstance(algorithm)
            signature.initSign(privateKey)
            SignatureInitResult.Ready(signature, algorithm)
        } catch (_: KeyPermanentlyInvalidatedException) {
            SignatureInitResult.KeyInvalidated(
                "Your biometric/device security configuration has changed. Please re-register this device."
            )
        } catch (e: Exception) {
            SignatureInitResult.Error(e.message ?: "Failed to initialize hardware cryptographic key.")
        }
    }

    /**
     * Signs the canonical attendance payload using the unlocked Signature object.
     */
    fun signCanonicalPayload(signature: Signature, canonicalPayload: String): String {
        signature.update(canonicalPayload.toByteArray(Charsets.UTF_8))
        val sigBytes = signature.sign()
        return Base64.encodeToString(sigBytes, Base64.NO_WRAP)
    }
}
