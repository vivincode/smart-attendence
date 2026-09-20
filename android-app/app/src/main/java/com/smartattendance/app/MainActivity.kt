package com.smartattendance.app

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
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
import com.smartattendance.app.ui.viewmodels.MarkAttendanceUiState

class MainActivity : AppCompatActivity() {

    private lateinit var promptManager: BiometricPromptManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        promptManager = BiometricPromptManager(this)

        val app = application as SmartAttendanceApp
        val authViewModel = AuthViewModel(app.repository)
        val attendanceViewModel = AttendanceViewModel(app.repository)
        val timetableViewModel = TimetableViewModel(app.repository)

        setContent {
            SmartAttendanceTheme {
                AppNavHost(
                    authViewModel = authViewModel,
                    attendanceViewModel = attendanceViewModel,
                    timetableViewModel = timetableViewModel,
                    onTriggerBiometricLogin = { onLoginSuccess ->
                        promptManager.showBiometricPrompt(
                            title = "Biometric Quick Login",
                            subtitle = "Log into classroom student portal",
                            description = "Scan your fingerprint or verify Face ID",
                            onResult = { result ->
                                if (result is BiometricPromptManager.BiometricResult.AuthenticationSuccess) {
                                    authViewModel.login("25EC001", "Demo@123")
                                    onLoginSuccess()
                                }
                            }
                        )
                    }
                )
            }
        }
    }
}

@Composable
fun AppNavHost(
    authViewModel: AuthViewModel,
    attendanceViewModel: AttendanceViewModel,
    timetableViewModel: TimetableViewModel,
    onTriggerBiometricLogin: (() -> Unit) -> Unit
) {
    val navController = rememberNavController()

    NavHost(
        navController = navController,
        startDestination = Screen.Splash.route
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
                onLoginSuccess = { biometricEnabled ->
                    if (!biometricEnabled) {
                        navController.navigate(Screen.BiometricSetup.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                    } else {
                        navController.navigate(Screen.Home.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                    }
                },
                onBiometricLoginClick = {
                    onTriggerBiometricLogin {
                        navController.navigate(Screen.Home.route) {
                            popUpTo(Screen.Login.route) { inclusive = true }
                        }
                    }
                }
            )
        }

        composable(Screen.BiometricSetup.route) {
            BiometricSetupScreen(
                onEnableBiometric = {
                    navController.navigate(Screen.Home.route) {
                        popUpTo(Screen.BiometricSetup.route) { inclusive = true }
                    }
                },
                onSkip = {
                    navController.navigate(Screen.Home.route) {
                        popUpTo(Screen.BiometricSetup.route) { inclusive = true }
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
                onNavigateBack = { navController.popBackStack() },
                onNavigateToFaceVerification = { navController.navigate(Screen.FaceVerification.route) },
                onAttendanceSuccess = { subject, period, time, authMethod ->
                    navController.navigate(Screen.AttendanceSuccess.route) {
                        popUpTo(Screen.MarkAttendance.route) { inclusive = true }
                    }
                }
            )
        }

        composable(Screen.FaceVerification.route) {
            val sessionData by attendanceViewModel.currentSession.collectAsState()
            val studentId by attendanceViewModel.studentId.collectAsState()
            val markState by attendanceViewModel.markState.collectAsState()
            val activePeriod = sessionData?.periodNumber ?: 2
            val subjectName = sessionData?.session?.subject_name ?: "Electronic Circuits"

            LaunchedEffect(markState) {
                if (markState is MarkAttendanceUiState.Success) {
                    navController.navigate(Screen.AttendanceSuccess.route) {
                        popUpTo(Screen.MarkAttendance.route) { inclusive = true }
                    }
                }
            }

            FaceVerificationScreen(
                studentId = studentId,
                period = activePeriod,
                subjectName = subjectName,
                onFaceVerified = {
                    attendanceViewModel.markAttendance(
                        targetStudentId = studentId,
                        period = activePeriod,
                        subjectCode = sessionData?.session?.subject_code,
                        authMethod = "FACE_VERIFICATION"
                    )
                },
                onCancel = { navController.popBackStack() }
            )
        }

        composable(Screen.AttendanceSuccess.route) {
            val result = attendanceViewModel.latestSuccessResult
            AttendanceSuccessScreen(
                subject = result?.subjectName ?: "Electronic Circuits",
                period = result?.period ?: 2,
                time = result?.timestamp ?: "10:15:32 AM",
                authMethod = result?.authenticationMethod ?: "Biometric (Device Verified)",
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
