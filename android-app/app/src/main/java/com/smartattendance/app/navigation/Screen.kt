package com.smartattendance.app.navigation

sealed class Screen(val route: String) {
    data object Splash : Screen("splash")
    data object Login : Screen("login")
    data object Home : Screen("student_home")
    data object StudentHome : Screen("student_home")
    data object CurrentPeriod : Screen("current_period")
    data object MarkAttendance : Screen("mark_attendance")
    data object AttendanceSuccess : Screen("attendance_success")
    data object Timetable : Screen("timetable")
    data object History : Screen("history")
    data object Analytics : Screen("analytics")
    data object Profile : Screen("profile")
    data object Settings : Screen("settings")
}
