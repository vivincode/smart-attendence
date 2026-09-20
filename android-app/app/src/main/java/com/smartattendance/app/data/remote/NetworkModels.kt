package com.smartattendance.app.data.remote

import com.google.gson.annotations.SerializedName

// Generic API response container
data class ApiResponse<T>(
    val success: Boolean,
    val message: String?,
    val data: T?
)

// ------------------------------------------------------------------------------
// ESP32 Direct Access Point Models (REST Endpoints)
// ------------------------------------------------------------------------------

/**
 * GET /api/health
 */
data class Esp32HealthResponse(
    val status: String,
    val device: String,
    @SerializedName("device_id") val deviceId: String?,
    @SerializedName("class") val className: String?,
    val network: String?,
    val ssid: String?,
    val ip: String?,
    val time: String?,
    val date: String?,
    val firmware: String?,
    @SerializedName("uptime_sec") val uptimeSec: Long?,
    @SerializedName("free_heap") val freeHeap: Long?,
    @SerializedName("records_stored") val recordsStored: Int?
)

/**
 * GET /api/time
 */
data class Esp32TimeResponse(
    val success: Boolean,
    val date: String,
    val time: String,
    val timestamp: Long?,
    val timezone: String?,
    val source: String?
)

/**
 * GET /api/current-period
 */
data class Esp32CurrentPeriodResponse(
    val success: Boolean,
    @SerializedName("class") val className: String?,
    val period: Int,
    @SerializedName("period_name") val periodName: String?,
    @SerializedName("subject_code") val subjectCode: String?,
    @SerializedName("subject_name") val subjectName: String?,
    val teacher: String?,
    val room: String?,
    @SerializedName("start_time") val startTime: String?,
    @SerializedName("end_time") val endTime: String?,
    @SerializedName("session_status") val sessionStatus: String?,
    val present: Int,
    val total: Int,
    val absent: Int,
    @SerializedName("attendance_pct") val attendancePct: Int,
    @SerializedName("timetable_version") val timetableVersion: Int?,
    val data: CurrentSessionData?
)

/**
 * GET /api/timetable
 */
data class Esp32TimetableResponse(
    val success: Boolean,
    @SerializedName("class") val className: String?,
    val version: Int,
    val periods: List<Esp32PeriodEntry>?,
    val data: TimetableData?
)

data class Esp32PeriodEntry(
    val period: Int,
    val name: String?,
    @SerializedName("subject_code") val subjectCode: String?,
    @SerializedName("subject_name") val subjectName: String?,
    val time: String?,
    val room: String?,
    val teacher: String?
)

/**
 * GET /api/students
 */
data class Esp32StudentsResponse(
    val success: Boolean,
    @SerializedName("class") val className: String?,
    val count: Int,
    val range: String?,
    val students: List<Esp32StudentDto>?
)

data class Esp32StudentDto(
    @SerializedName("roll_number") val rollNumber: String,
    val name: String,
    @SerializedName("class") val className: String?
)

/**
 * POST /api/attendance
 * Payload sent directly to ESP32: studentId and authenticationMethod: "BIOMETRIC"
 * CRITICAL: Zero raw fingerprint/face templates are ever stored or sent!
 */
data class Esp32MarkAttendanceRequest(
    val studentId: String,
    val period: Int,
    val authenticationMethod: String = "BIOMETRIC"
)

/**
 * Response from POST /api/attendance
 */
data class Esp32AttendanceResponse(
    val success: Boolean,
    val message: String?,
    @SerializedName("error_code") val errorCode: String?,
    val data: Esp32AttendanceRecordData?,
    val period: Int?,
    val subject: String?,
    @SerializedName("authentication_method") val authenticationMethod: String?,
    val gateway: String?,
    @SerializedName("present_count") val presentCount: Int?,
    val total: Int?
)

data class Esp32AttendanceRecordData(
    val recordId: String?,
    val studentId: String?,
    val periodNumber: Int?,
    val status: String?,
    val authenticationMethod: String?,
    val timetableVersion: Int?,
    val markedAt: String?,
    val presentCount: Int?,
    val totalStudents: Int?
)

// ------------------------------------------------------------------------------
// Legacy / Local Compatibility Models
// ------------------------------------------------------------------------------

data class LoginRequest(
    val username: String,
    val password: String
)

data class LoginResponse(
    val success: Boolean,
    val message: String?,
    val token: String?,
    val user: UserDto?
)

data class UserDto(
    val id: String,
    val username: String,
    val name: String,
    val email: String,
    val role: String,
    val studentId: String?,
    val className: String?,
    val rollNumber: Int?,
    val biometricEnabled: Boolean?
)

data class MarkAttendanceRequest(
    val period: Int,
    val studentId: String? = null,
    val subjectCode: String? = null,
    val authenticationMethod: String = "BIOMETRIC"
)

data class MarkAttendanceResult(
    val recordId: String,
    val studentCode: String,
    val studentName: String,
    val subjectName: String,
    val subjectCode: String,
    val period: Int,
    val date: String,
    val timestamp: String,
    val status: String,
    val authenticationMethod: String,
    val presentCount: Int,
    val absentCount: Int
)

data class CurrentSessionResponse(
    val success: Boolean,
    val data: CurrentSessionData?
)

data class CurrentSessionData(
    val session: SessionDto?,
    val status: String,
    val today: String,
    val periodNumber: Int,
    val remainingSeconds: Int? = null,
    val isManualOverride: Boolean? = null,
    val mode: String? = null
)

data class SessionDto(
    val id: String,
    val class_id: String,
    val class_name: String?,
    val subject_id: String,
    val subject_name: String?,
    val subject_code: String?,
    val teacher_name: String?,
    val date: String,
    val period_number: Int,
    val status: String,
    val timetable_version_id: String,
    val is_manual_override: Int? = null,
    val duration_minutes: Int? = null,
    val expires_at: String? = null,
    val reason: String? = null
)

data class TimetableResponse(
    val success: Boolean,
    val data: TimetableData?
)

data class TimetableData(
    val version: TimetableVersionDto?,
    val entries: List<TimetableEntryDto>
)

data class TimetableVersionDto(
    val id: String,
    val version_number: Int,
    val status: String
)

data class TimetableEntryDto(
    val id: String,
    val day: String,
    val period_number: Int,
    val subject_name: String,
    val subject_code: String,
    val teacher_name: String,
    val room: String,
    val start_time: String?,
    val end_time: String?
)

data class StudentHistoryResponse(
    val success: Boolean,
    val data: StudentHistoryData?
)

data class StudentHistoryData(
    val summary: AttendanceSummaryDto,
    val subjectAnalytics: List<SubjectAnalyticsDto>,
    val records: List<AttendanceRecordDto>
)

data class AttendanceSummaryDto(
    val totalClasses: Int,
    val present: Int,
    val absent: Int,
    val percentage: Int
)

data class SubjectAnalyticsDto(
    val code: String,
    val name: String,
    val total: Int,
    val present: Int,
    val percentage: Int
)

data class AttendanceRecordDto(
    val id: String,
    val date: String,
    val period: Int,
    val subject_name: String,
    val subject_code: String,
    val teacher_name: String,
    val status: String,
    val timestamp: String,
    val authentication_method: String,
    val timetable_version: Int
)
