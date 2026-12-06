package com.smartattendance.app.util

import android.content.Context

/**
 * Retained for backward binary compatibility.
 * Wi-Fi disconnection prompt and forced disconnect behaviors have been completely removed.
 * Students and ESP32 communicate over the local classroom router network without disconnecting.
 */
object WifiDisconnectionHelper {

    fun disconnectFromClassroomWifi(context: Context) {
        // No-op: Students remain connected to the local classroom router network.
    }

    fun openWifiSettings(context: Context) {
        // No-op: Wi-Fi settings are not opened after attendance submission.
    }
}
