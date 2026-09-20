package com.smartattendance.app.navigation

sealed class Screen(val route: String) {
    object Splash : Screen("splash")
    object Login : Screen("login")
    object BiometricSetup : Screen("biometric_setup")
    object Home : Screen("home")
    object CurrentPeriod : Screen("current_period")
    object MarkAttendance : Screen("mark_attendance")
    object FaceVerification : Screen("face_verification")
    object AttendanceSuccess : Screen("attendance_success")
    object Timetable : Screen("timetable")
    object History : Screen("history")
    object Analytics : Screen("analytics")
    object Profile : Screen("profile")
    object Settings : Screen("settings")
}
