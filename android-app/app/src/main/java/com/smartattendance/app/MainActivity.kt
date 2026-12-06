package com.smartattendance.app

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.smartattendance.app.biometric.BiometricPromptManager
import com.smartattendance.app.navigation.Screen
import com.smartattendance.app.ui.screens.*
import com.smartattendance.app.ui.theme.SmartAttendanceTheme
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import com.smartattendance.app.ui.viewmodels.AuthViewModel
import com.smartattendance.app.ui.viewmodels.TimetableViewModel

class MainActivity : AppCompatActivity() {

    private val biometricPromptManager by lazy {
        BiometricPromptManager(this)
    }

    private var wifiNetworkCallback: ConnectivityManager.NetworkCallback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val app = application as SmartAttendanceApp
        val authViewModel = AuthViewModel(app.repository)
        val attendanceViewModel = AttendanceViewModel(app.repository)
        val timetableViewModel = TimetableViewModel(app.repository)

        // Automatically sync mobile time to ESP32 as soon as phone connects to ESP32 Wi-Fi
        try {
            val connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val wifiRequest = NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .build()
            val callback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    super.onAvailable(network)
                    attendanceViewModel.checkNetworkAndLoad()
                }
            }
            wifiNetworkCallback = callback
            connectivityManager.registerNetworkCallback(wifiRequest, callback)
        } catch (_: Exception) {
            // Ignore if network callback registration fails
        }

        setContent {
            SmartAttendanceTheme {
                AppNavHost(
                    authViewModel = authViewModel,
                    attendanceViewModel = attendanceViewModel,
                    timetableViewModel = timetableViewModel,
                    biometricPromptManager = biometricPromptManager
                )
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        try {
            val connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            wifiNetworkCallback?.let { connectivityManager.unregisterNetworkCallback(it) }
        } catch (_: Exception) {
        }
    }
}

@Composable
fun AppNavHost(
    authViewModel: AuthViewModel,
    attendanceViewModel: AttendanceViewModel,
    timetableViewModel: TimetableViewModel,
    biometricPromptManager: BiometricPromptManager
) {
    val navController = rememberNavController()

    NavHost(
        navController = navController,
        startDestination = Screen.Splash.route,
        enterTransition = { androidx.compose.animation.fadeIn(animationSpec = androidx.compose.animation.core.tween(220)) },
        exitTransition = { androidx.compose.animation.fadeOut(animationSpec = androidx.compose.animation.core.tween(180)) },
        popEnterTransition = { androidx.compose.animation.fadeIn(animationSpec = androidx.compose.animation.core.tween(220)) },
        popExitTransition = { androidx.compose.animation.fadeOut(animationSpec = androidx.compose.animation.core.tween(180)) }
    ) {
        composable(Screen.Splash.route) {
            SplashScreen(
                onNavigateNext = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(Screen.Splash.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.Login.route) {
            LoginScreen(
                viewModel = authViewModel,
                onLoginSuccess = {
                    attendanceViewModel.checkNetworkAndLoad()
                    navController.navigate(Screen.Home.route) {
                        popUpTo(Screen.Login.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.Home.route) {
            StudentHomeScreen(
                authViewModel = authViewModel,
                attendanceViewModel = attendanceViewModel,
                onNavigateToMarkAttendance = { navController.navigate(Screen.MarkAttendance.route) },
                onNavigateToTimetable = { navController.navigate(Screen.Timetable.route) },
                onNavigateToHistory = { navController.navigate(Screen.History.route) },
                onNavigateToAnalytics = { navController.navigate(Screen.Analytics.route) },
                onNavigateToProfile = { navController.navigate(Screen.Profile.route) },
                onNavigateToSettings = { navController.navigate(Screen.Settings.route) }
            )
        }

        composable(Screen.CurrentPeriod.route) {
            CurrentPeriodScreen(
                attendanceViewModel = attendanceViewModel,
                onNavigateBack = { navController.popBackStack() },
                onNavigateToMarkAttendance = { navController.navigate(Screen.MarkAttendance.route) }
            )
        }

        composable(Screen.MarkAttendance.route) {
            MarkAttendanceScreen(
                attendanceViewModel = attendanceViewModel,
                biometricPromptManager = biometricPromptManager,
                onNavigateBack = { navController.popBackStack() },
                onAttendanceSuccess = { _, _, _, _ ->
                    navController.navigate(Screen.AttendanceSuccess.route) {
                        popUpTo(Screen.MarkAttendance.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.AttendanceSuccess.route) {
            val result = attendanceViewModel.latestSuccessResult
            val sessionWindow = if (result?.firstSession == "VERIFIED" && result.secondSession == "VERIFIED") {
                "BOTH SESSIONS"
            } else if (result?.firstSession == "VERIFIED") {
                "FIRST SESSION (Start Window)"
            } else if (result?.secondSession == "VERIFIED") {
                "SECOND SESSION (End Window)"
            } else {
                "ACTIVE WINDOW"
            }
            AttendanceSuccessScreen(
                studentCode = result?.studentCode ?: "ECE-STUDENT",
                subject = result?.subjectName ?: "Class Session",
                period = result?.period ?: 0,
                time = result?.timestamp ?: "--:--:--",
                sessionWindow = sessionWindow,
                authMethod = result?.authenticationMethod ?: "CRYPTO_BIOMETRIC",
                onNavigateHome = {
                    navController.navigate(Screen.Home.route) {
                        popUpTo(Screen.Home.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.Timetable.route) {
            TimetableScreen(
                timetableViewModel = timetableViewModel,
                onNavigateBack = { navController.popBackStack() }
            )
        }

        composable(Screen.History.route) {
            HistoryScreen(
                attendanceViewModel = attendanceViewModel,
                onNavigateBack = { navController.popBackStack() }
            )
        }

        composable(Screen.Analytics.route) {
            AnalyticsScreen(
                attendanceViewModel = attendanceViewModel,
                onNavigateBack = { navController.popBackStack() }
            )
        }

        composable(Screen.Profile.route) {
            ProfileScreen(
                authViewModel = authViewModel,
                attendanceViewModel = attendanceViewModel,
                onNavigateBack = { navController.popBackStack() }
            )
        }

        composable(Screen.Settings.route) {
            SettingsScreen(
                authViewModel = authViewModel,
                attendanceViewModel = attendanceViewModel,
                onNavigateBack = { navController.popBackStack() },
                onLogout = {
                    navController.navigate(Screen.Login.route) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
    }
}
