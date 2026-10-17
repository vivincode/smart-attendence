package com.smartattendance.app.security

import android.content.Context
import android.os.Build
import android.provider.Settings
import java.util.UUID

data class LocalDeviceBindingState(
    val studentRegisterNo: String,
    val deviceBindingId: String?,
    val deviceInstallationId: String,
    val status: String, // "ACTIVE", "NOT_REGISTERED", "REVOKED", "KEY_INVALIDATED", "BOUND_TO_OTHER_DEVICE"
    val registeredAt: String? = null,
    val keyAlgorithm: String? = null,
    val securityLevel: String? = null,
    val deviceModel: String = "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
    val appVersion: String = "2.0.0",
    val isCurrentDeviceBound: Boolean = false
)

object DeviceBindingManager {
    private const val PREF_NAME = "smart_attendance_device_binding"
    private const val KEY_INSTALLATION_ID = "device_installation_id"

    fun getDeviceInstallationId(context: Context): String {
        val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        val cached = prefs.getString(KEY_INSTALLATION_ID, null)
        if (!cached.isNullOrBlank()) {
            return cached
        }

        val androidId = try {
            Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        } catch (_: Exception) {
            null
        }

        val generated = if (!androidId.isNullOrBlank() && androidId != "9774d56d682e549c") {
            "AND-${androidId.uppercase()}"
        } else {
            "AND-${UUID.randomUUID().toString().take(12).uppercase()}"
        }

        prefs.edit().putString(KEY_INSTALLATION_ID, generated).apply()
        return generated
    }

    fun getDeviceModelLabel(): String {
        val manufacturer = Build.MANUFACTURER?.replaceFirstChar { it.uppercase() } ?: "Android"
        val model = Build.MODEL ?: "Device"
        return if (model.startsWith(manufacturer, ignoreCase = true)) {
            model
        } else {
            "$manufacturer $model"
        }
    }

    fun getAndroidVersionLabel(): String {
        return "Android ${Build.VERSION.RELEASE ?: "Unknown"} (API ${Build.VERSION.SDK_INT})"
    }

    fun saveDeviceBinding(
        context: Context,
        studentRegisterNo: String,
        deviceBindingId: String?,
        status: String,
        registeredAt: String? = null,
        keyAlgorithm: String? = null,
        securityLevel: String? = null,
        isCurrentDeviceBound: Boolean = status == "ACTIVE"
    ) {
        val cleanReg = studentRegisterNo.trim().uppercase()
        val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        prefs.edit().apply {
            if (!deviceBindingId.isNullOrBlank()) {
                putString("binding_id_$cleanReg", deviceBindingId)
            } else if (status == "NOT_REGISTERED" || status == "REVOKED") {
                remove("binding_id_$cleanReg")
            }
            putString("status_$cleanReg", status)
            if (!registeredAt.isNullOrBlank()) putString("registered_at_$cleanReg", registeredAt)
            if (!keyAlgorithm.isNullOrBlank()) putString("key_alg_$cleanReg", keyAlgorithm)
            if (!securityLevel.isNullOrBlank()) putString("sec_level_$cleanReg", securityLevel)
            putBoolean("is_current_bound_$cleanReg", isCurrentDeviceBound)
        }.apply()
    }

    fun getLocalBindingState(context: Context, studentRegisterNo: String): LocalDeviceBindingState {
        val cleanReg = studentRegisterNo.trim().uppercase()
        val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        val installationId = getDeviceInstallationId(context)
        val bindingId = prefs.getString("binding_id_$cleanReg", null)
        val savedStatus = prefs.getString("status_$cleanReg", "NOT_REGISTERED") ?: "NOT_REGISTERED"
        val hasKey = KeystoreManager.hasActiveKey(cleanReg)

        val effectiveStatus = when {
            savedStatus == "REVOKED" -> "REVOKED"
            savedStatus == "BOUND_TO_OTHER_DEVICE" -> "BOUND_TO_OTHER_DEVICE"
            savedStatus == "KEY_INVALIDATED" -> "KEY_INVALIDATED"
            savedStatus == "ACTIVE" && !bindingId.isNullOrBlank() && hasKey -> "ACTIVE"
            else -> "NOT_REGISTERED"
        }

        return LocalDeviceBindingState(
            studentRegisterNo = cleanReg,
            deviceBindingId = bindingId,
            deviceInstallationId = installationId,
            status = effectiveStatus,
            registeredAt = prefs.getString("registered_at_$cleanReg", null),
            keyAlgorithm = prefs.getString("key_alg_$cleanReg", "SHA256withECDSA"),
            securityLevel = prefs.getString("sec_level_$cleanReg", "TEE"),
            deviceModel = getDeviceModelLabel(),
            appVersion = "2.0.0",
            isCurrentDeviceBound = prefs.getBoolean("is_current_bound_$cleanReg", effectiveStatus == "ACTIVE")
        )
    }

    fun clearLocalBinding(context: Context, studentRegisterNo: String) {
        val cleanReg = studentRegisterNo.trim().uppercase()
        val prefs = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .remove("binding_id_$cleanReg")
            .putString("status_$cleanReg", "NOT_REGISTERED")
            .putBoolean("is_current_bound_$cleanReg", false)
            .apply()
        KeystoreManager.deleteKey(cleanReg)
    }

    /**
     * Builds the canonical payload string signed by Android Keystore and reconstructed by Backend/ESP32:
     * SMART_ATTENDANCE_V1|<challengeId>|<studentRegisterNo>|<deviceBindingId>|<period>|<session>|<timestamp>
     */
    fun buildCanonicalAttendancePayload(
        challengeId: String,
        studentRegisterNo: String,
        deviceBindingId: String,
        period: Int,
        session: String,
        timestamp: String
    ): String {
        return "SMART_ATTENDANCE_V1|${challengeId.trim()}|${studentRegisterNo.trim().uppercase()}|${deviceBindingId.trim()}|$period|${session.trim().uppercase()}|${timestamp.trim()}"
    }
}
