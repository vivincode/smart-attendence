package com.smartattendance.app.data.remote

import retrofit2.Response
import retrofit2.http.*

/**
 * Retrofit interface communicating directly with the ESP32 Direct Access Point REST API.
 * Base URL: http://192.168.4.1/api/
 *
 * Implements:
 * - GET  /api/health
 * - GET  /api/current-period
 * - GET  /api/timetable
 * - GET  /api/students
 * - POST /api/attendance
 */
interface ApiService {

    /**
     * GET /api/health
     * Check gateway status, connectivity, and local RTC time
     */
    @GET("health")
    suspend fun getHealth(): Response<Esp32HealthResponse>

    /**
     * GET /api/time
     * Synchronize authoritative classroom time
     */
    @GET("time")
    suspend fun getTime(): Response<Esp32TimeResponse>

    /**
     * GET /api/current-period
     * Fetches current academic period, subject, room, teacher, and attendance stats
     */
    @GET("current-period")
    suspend fun getCurrentPeriod(): Response<Esp32CurrentPeriodResponse>

    /**
     * GET /api/timetable
     * Fetches the 8-period timetable with attached versioning
     */
    @GET("timetable")
    suspend fun getTimetable(): Response<Esp32TimetableResponse>

    /**
     * GET /api/students
     * Fetches roster of all 58 students in class ECE-C
     */
    @GET("students")
    suspend fun getStudents(): Response<Esp32StudentsResponse>

    /**
     * POST /api/attendance
     * Submits biometric attendance directly to ESP32.
     * Contains ONLY studentId and authenticationMethod: "BIOMETRIC".
     * Zero fingerprint or face data is ever transmitted.
     */
    @POST("attendance")
    suspend fun markAttendance(
        @Body request: Esp32MarkAttendanceRequest
    ): Response<Esp32AttendanceResponse>

    // --------------------------------------------------------------------------
    // Compatibility Methods
    // --------------------------------------------------------------------------

    @GET("health")
    suspend fun checkHealth(): Response<Map<String, Any>>

    @GET("attendance/session/current")
    suspend fun getCurrentSession(
        @Query("classId") classId: String = "class-ece-c",
        @Query("period") period: Int = 2
    ): Response<CurrentSessionResponse>

    @GET("attendance/student/{id}")
    suspend fun getStudentAttendance(
        @Path("id") studentId: String
    ): Response<StudentHistoryResponse>

    @POST("auth/login")
    suspend fun login(
        @Body request: LoginRequest
    ): Response<LoginResponse>

    @GET("timetable")
    suspend fun getActiveTimetable(
        @Query("classId") classId: String = "class-ece-c"
    ): Response<TimetableResponse>
}
