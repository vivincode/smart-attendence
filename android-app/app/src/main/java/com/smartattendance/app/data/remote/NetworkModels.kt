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
    val date: String?,
    val time: String?,
    val timestamp: Long? = null,
    val timezone: String? = null,
    val source: String? = null,
    val message: String? = null
)

/**
 * POST /api/time/sync
 */
data class Esp32TimeSyncRequest(
    val date: String,
    val time: String
)

/**
 * GET /api/current-period
 */
data class Esp32CurrentPeriodResponse(
    val success: Boolean,
    @SerializedName("class") val className: String? = null,
    val period: Int = 0,
    @SerializedName(value = "period_name", alternate = ["periodName"]) val periodName: String? = null,
    @SerializedName(value = "subject_code", alternate = ["subjectCode"]) val subjectCode: String? = null,
    @SerializedName(value = "subject_name", alternate = ["subjectName"]) val subjectName: String? = null,
    val teacher: String? = null,
    val room: String? = null,
    @SerializedName(value = "start_time", alternate = ["startTime"]) val startTime: String? = null,
    @SerializedName(value = "end_time", alternate = ["endTime"]) val endTime: String? = null,
    @SerializedName(value = "session_status", alternate = ["sessionStatus"]) val sessionStatus: String? = null,
    @SerializedName(value = "first_session_open", alternate = ["firstSessionOpen"]) val firstSessionOpen: Boolean? = null,
    @SerializedName(value = "second_session_open", alternate = ["secondSessionOpen"]) val secondSessionOpen: Boolean? = null,
    @SerializedName(value = "active_window", alternate = ["activeWindow"]) val activeWindow: String? = null,
    @SerializedName(value = "is_break", alternate = ["isBreak"]) val isBreak: Boolean? = null,
    @SerializedName(value = "is_manual_override", alternate = ["isManualOverride"]) val isManualOverride: Boolean? = null,
    @SerializedName(value = "remaining_seconds", alternate = ["remainingSeconds"]) val remainingSeconds: Int? = null,
    val date: String? = null,
    val time: String? = null,
    val present: Int = 0,
    val total: Int = 0,
    val absent: Int = 0,
    @SerializedName(value = "attendance_pct", alternate = ["attendancePct", "percentage"]) val attendancePct: Int? = 0,
    @SerializedName(value = "timetable_version", alternate = ["timetableVersion"]) val timetableVersion: Int? = null,
    @SerializedName(value = "student_first_session", alternate = ["studentFirstSession"]) val studentFirstSession: String? = null,
    @SerializedName(value = "student_second_session", alternate = ["studentSecondSession"]) val studentSecondSession: String? = null,
    @SerializedName(value = "student_final_status", alternate = ["studentFinalStatus"]) val studentFinalStatus: String? = null,
    val data: CurrentSessionData? = null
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
    @SerializedName(value = "roll_number", alternate = ["student_id", "studentId"]) val rollNumber: String,
    val name: String,
    @SerializedName("class") val className: String? = null
)

/**
 * POST /api/attendance (and /api/attendance/first-session, /api/attendance/second-session)
 */
data class Esp32MarkAttendanceRequest(
    val studentId: String,
    val period: Int,
    val authenticationMethod: String = "BIOMETRIC",
    val sessionWindow: String? = null,
    val deviceId: String? = null
)

/**
 * Response from POST /api/attendance
 */
data class Esp32AttendanceResponse(
    val success: Boolean,
    val message: String?,
    @SerializedName(value = "error_code", alternate = ["errorCode"]) val errorCode: String? = null,
    val data: Esp32AttendanceRecordData? = null,
    val period: Int? = null,
    val subject: String? = null,
    @SerializedName(value = "authentication_method", alternate = ["authenticationMethod"]) val authenticationMethod: String? = null,
    val gateway: String? = null,
    @SerializedName(value = "present_count", alternate = ["presentCount", "present"]) val presentCount: Int? = null,
    @SerializedName(value = "total_students", alternate = ["totalStudents", "total"]) val total: Int? = null,
    val studentId: String? = null,
    val status: String? = null,
    @SerializedName(value = "firstSession", alternate = ["first_session"]) val firstSession: String? = null,
    @SerializedName(value = "secondSession", alternate = ["second_session"]) val secondSession: String? = null,
    @SerializedName(value = "finalStatus", alternate = ["final_status"]) val finalStatus: String? = null,
    val timetableVersion: Int? = null,
    val date: String? = null,
    val time: String? = null
)

data class Esp32AttendanceRecordData(
    val recordId: String? = null,
    val studentId: String? = null,
    val periodNumber: Int? = null,
    val status: String? = null,
    val firstSession: String? = null,
    val secondSession: String? = null,
    val finalStatus: String? = null,
    val authenticationMethod: String? = null,
    val timetableVersion: Int? = null,
    val markedAt: String? = null,
    val presentCount: Int? = null,
    val totalStudents: Int? = null
)

// ------------------------------------------------------------------------------
// Legacy / Local Compatibility Models
// ------------------------------------------------------------------------------

data class LoginRequest(
    val username: String,
    val registerNumber: String,
    val password: String,
    val deviceId: String? = null,
    val deviceInstallationId: String? = null
)

data class LoginResponse(
    val success: Boolean,
    val message: String?,
    val token: String?,
    val user: UserDto?
)

data class UserDto(
    val id: String?,
    val username: String?,
    val name: String?,
    val email: String?,
    val role: String?,
    val studentId: String?,
    val registerNumber: String?,
    val className: String?,
    val rollNumber: Int?,
    val biometricEnabled: Boolean?,
    val boundDeviceId: String?,
    val deviceBindingStatus: String? = null,
    val deviceBindingId: String? = null,
    val isCurrentDeviceBound: Boolean? = null
)

// ------------------------------------------------------------------------------
// Cryptographic Device Binding & Single-Use Challenge-Response Models
// ------------------------------------------------------------------------------

data class DeviceStatusResponse(
    val success: Boolean,
    val studentRegisterNo: String? = null,
    val status: String = "NOT_REGISTERED", // "ACTIVE", "NOT_REGISTERED", "REVOKED"
    val deviceBindingId: String? = null,
    val deviceInstallationId: String? = null,
    val isCurrentDeviceBound: Boolean = false,
    val registeredAt: String? = null,
    val lastSeenAt: String? = null,
    val keyAlgorithm: String? = null,
    val keySecurityLevel: String? = null,
    val deviceModel: String? = null,
    val appVersion: String? = null,
    val message: String? = null
)

data class DeviceRegisterRequest(
    val studentRegisterNo: String,
    val deviceInstallationId: String,
    val publicKey: String,
    val keyAlgorithm: String,
    val keyCurve: String = "secp256r1",
    val keySecurityLevel: String = "TEE",
    val deviceModel: String,
    val androidVersion: String,
    val appVersion: String = "2.0.0"
)

data class DeviceRegisterResponse(
    val success: Boolean,
    val message: String? = null,
    val errorCode: String? = null,
    val deviceBindingId: String? = null,
    val studentRegisterNo: String? = null,
    val status: String? = null,
    val registeredAt: String? = null,
    val keyAlgorithm: String? = null,
    val keySecurityLevel: String? = null
)

data class AttendanceChallengeRequest(
    val studentRegisterNo: String,
    val deviceBindingId: String,
    val period: Int,
    val session: String // "FIRST", "SECOND", or "BOTH"
)

data class AttendanceChallengeResponse(
    val success: Boolean,
    val message: String? = null,
    val errorCode: String? = null,
    val challengeId: String? = null,
    val nonce: String? = null,
    val studentRegisterNo: String? = null,
    val deviceBindingId: String? = null,
    val period: Int? = null,
    val session: String? = null,
    val issuedAt: Any? = null,
    val expiresAt: Any? = null
)

data class AttendanceVerifyRequest(
    val challengeId: String,
    val studentRegisterNo: String,
    val deviceBindingId: String,
    val period: Int,
    val session: String,
    val timestamp: String,
    val signature: String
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
    val firstSession: String = "NOT_VERIFIED",
    val secondSession: String = "NOT_VERIFIED",
    val finalStatus: String = "NOT_MARKED",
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
    val mode: String? = null,
    val firstSessionOpen: Boolean? = null,
    val secondSessionOpen: Boolean? = null,
    val activeWindow: String? = null,
    val isBreak: Boolean? = null,
    val studentFirstSession: String? = null,
    val studentSecondSession: String? = null,
    val studentFinalStatus: String? = null
)

data class SessionDto(
    val id: String,
    val class_id: String,
    val class_name: String?,
    val subject_id: String,
    val subject_name: String?,
    val subject_code: String?,
    val teacher_name: String?,
    val room: String? = "E4-403",
    val date: String,
    val period_number: Int,
    val status: String,
    val timetable_version_id: String,
    val is_manual_override: Int? = null,
    val duration_minutes: Int? = null,
    val expires_at: String? = null,
    val reason: String? = null,
    val active_window: String? = null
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
