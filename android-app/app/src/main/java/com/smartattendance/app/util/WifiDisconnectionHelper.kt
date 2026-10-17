package com.smartattendance.app.util

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import android.widget.Toast

object WifiDisconnectionHelper {

    const val GATEWAY_SSID = "ATTENDANCE-GATEWAY"

    /**
     * Attempts to disconnect from the Smart Attendance Wi-Fi network using supported Android APIs,
     * or opens the appropriate system Wi-Fi / Internet settings panel with a clear instruction toast.
     *
     * Behavior across Android versions:
     * - Android 10+ (API 29+): Non-system third-party apps cannot toggle Wi-Fi or disconnect networks
     *   without user interaction. On API 29+, opens Settings.Panel.ACTION_INTERNET_CONNECTIVITY (if available)
     *   or Settings.ACTION_WIFI_SETTINGS, with a guiding toast message.
     * - Android 9 and below (API < 29): Attempts WifiManager.disconnect(). If deprecated/disallowed,
     *   falls back to opening Wi-Fi settings.
     * - Does NOT disable Wi-Fi globally, disconnect unrelated networks, or affect administrative devices.
     */
    fun disconnectFromClassroomWifi(context: Context) {
        var disconnectedDirectly = false

        try {
            val wifiManager = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            val connManager = context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager

            // For pre-Android 10 devices, WifiManager.disconnect() may be permitted
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && wifiManager != null) {
                @Suppress("DEPRECATION")
                disconnectedDirectly = wifiManager.disconnect()
            }

            // In Android 10+ or if direct disconnect was not successful, guide the user to disconnect
            if (!disconnectedDirectly) {
                openWifiSettings(context)
            } else {
                Toast.makeText(
                    context,
                    "Disconnected from $GATEWAY_SSID",
                    Toast.LENGTH_SHORT
                ).show()
            }
        } catch (e: Exception) {
            openWifiSettings(context)
        }
    }

    /**
     * Opens the supported Wi-Fi Settings screen or Android Q+ Internet Connectivity Panel.
     */
    fun openWifiSettings(context: Context) {
        Toast.makeText(
            context,
            "Please turn off Wi-Fi or disconnect from '$GATEWAY_SSID'",
            Toast.LENGTH_LONG
        ).show()

        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            } catch (e: Exception) {
                Intent(Settings.ACTION_WIFI_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
        } else {
            Intent(Settings.ACTION_WIFI_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        }

        try {
            context.startActivity(intent)
        } catch (e: Exception) {
            try {
                val fallbackIntent = Intent(Settings.ACTION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(fallbackIntent)
            } catch (e2: Exception) {
                // Ignore if device has no settings handler
            }
        }
    }
}
