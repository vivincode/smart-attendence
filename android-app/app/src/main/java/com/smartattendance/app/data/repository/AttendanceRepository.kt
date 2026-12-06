package com.smartattendance.app.data.repository

import com.google.gson.JsonParser
import com.smartattendance.app.data.local.*
import com.smartattendance.app.data.remote.*
import kotlinx.coroutines.flow.Flow
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Repository orchestrating direct communication with the ESP32 Access Point / Classroom Server REST API
 * and local Room database caching.
 *
 * Security Architecture:
 * - Student Login: Register Number + Password
 * - Device Binding: Android Keystore EC P-256 public key bound via /api/device/register
 * - Attendance Verification: Single-use challenge (/api/attendance/challenge) + ECDSA signature (/api/attendance/verify)
 * - Zero biometric templates or private keys ever leave the device
 */
class AttendanceRepository(
    private val dao: AttendanceDao,
    private val apiOverride: ApiService? = null
) {
    constructor(api: ApiService, dao: AttendanceDao) : this(dao, api)

    private val api: ApiService
        get() = apiOverride ?: RetrofitClient.apiService
    // Room Cache Flows
    val cachedAttendance: Flow<List<AttendanceEntity>> = dao.getAllAttendanceFlow()
    val cachedProfile: Flow<StudentProfileEntity?> = dao.getProfileFlow()

    fun getTimetableForDay(day: String): Flow<List<TimetableEntity>> = dao.getTimetableForDay(day)

    private fun parseErrorMessage(errorRaw: String, fallback: String): String {
        return try {
            val json = JsonParser.parseString(errorRaw).asJsonObject
            json.get("message")?.asString ?: fallback
        } catch (_: Exception) {
            errorRaw.ifEmpty { fallback }
        }
    }

    /**
     * Authenticate student with Register Number + Password + Device Installation ID
     */
    suspend fun login(
        registerNumber: String,
        password: String,
        deviceInstallationId: String? = null
    ): Result<LoginResponse> {
        return try {
            val response = api.login(
                LoginRequest(
                    username = registerNumber,
                    registerNumber = registerNumber,
                    password = password,
                    deviceInstallationId = deviceInstallationId
                )
            )
            if (response.isSuccessful && response.body() != null && response.body()!!.success) {
                Result.success(response.body()!!)
            } else {
                val errorRaw = response.errorBody()?.string() ?: ""
                val msg = parseErrorMessage(
                    errorRaw,
                    response.body()?.message ?: "Invalid Register Number or Password."
                )
                Result.failure(Exception(msg))
            }
        } catch (e: ConnectException) {
            Result.failure(
                Exception(
                    "Cannot connect to Classroom Gateway at ${RetrofitClient.getBaseUrlWithoutApi()}.\n" +
                        "Please verify your classroom Wi-Fi connection and ESP32 IP address in Settings."
                )
            )
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    /**
     * GET /api/device/status
     */
    suspend fun getDeviceStatus(
        studentRegisterNo: String,
        deviceInstallationId: String
    ): Result<DeviceStatusResponse> {
        return try {
            val response = api.getDeviceStatus(studentRegisterNo, deviceInstallationId)
            if (response.isSuccessful && response.body() != null) {
                Result.success(response.body()!!)
            } else {
                val errorRaw = response.errorBody()?.string() ?: ""
                Result.failure(Exception(parseErrorMessage(errorRaw, "Failed to check device binding status.")))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    /**
     * POST /api/device/register
     */
    suspend fun registerDevice(request: DeviceRegisterRequest): Result<DeviceRegisterResponse> {
        return try {
            val response = api.registerDevice(request)
            if (response.isSuccessful && response.body() != null && response.body()!!.success) {
                Result.success(response.body()!!)
            } else {
                val errorRaw = response.errorBody()?.string() ?: ""
                val msg = parseErrorMessage(
                    errorRaw,
                    response.body()?.message ?: "Device registration rejected."
                )
                Result.failure(Exception(msg))
            }
        } catch (e: Exception) {
            Result.failure(Exception(e.message ?: "Failed to register device."))
        }
    }

    /**
     * POST /api/attendance/challenge
     */
    suspend fun requestAttendanceChallenge(
        studentRegisterNo: String,
        deviceBindingId: String,
        period: Int,
        session: String
    ): Result<AttendanceChallengeResponse> {
        return try {
            val response = api.requestAttendanceChallenge(
                AttendanceChallengeRequest(
                    studentRegisterNo = studentRegisterNo,
                    deviceBindingId = deviceBindingId,
                    period = period,
                    session = session
                )
            )
            if (response.isSuccessful && response.body() != null && response.body()!!.success) {
                Result.success(response.body()!!)
            } else {
                val errorRaw = response.errorBody()?.string() ?: ""
                val msg = parseErrorMessage(
                    errorRaw,
                    response.body()?.message ?: "Failed to issue attendance challenge."
                )
                Result.failure(Exception(msg))
            }
        } catch (e: Exception) {
            Result.failure(Exception(e.message ?: "Unable to request attendance challenge."))
        }
    }

    /**
     * POST /api/attendance/verify
     * Submits single-use challenge + hardware-backed ECDSA/RSA signature to mark attendance
     */
    suspend fun verifyAttendance(
        request: AttendanceVerifyRequest,
        subjectCode: String? = null,
        subjectName: String? = null
    ): Result<Esp32AttendanceResponse> {
        return try {
            val response = api.verifyAttendance(request)
            if (response.isSuccessful && response.body() != null) {
                val body = response.body()!!
                if (body.success) {
                    val record = body.data
                    val today = body.date ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                    val timeString = record?.markedAt ?: body.time ?: SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())

                    dao.insertAttendanceRecord(
                        AttendanceEntity(
                            id = record?.recordId ?: "att-${request.studentRegisterNo}-$today-p${request.period}",
                            studentId = request.studentRegisterNo,
                            subjectName = body.subject ?: subjectName ?: "Class Session",
                            subjectCode = subjectCode ?: "--",
                            date = today,
                            period = request.period,
                            status = record?.finalStatus ?: body.finalStatus ?: record?.status ?: body.status ?: "PRESENT",
                            timestamp = timeString,
                            authenticationMethod = "CRYPTO_BIOMETRIC",
                            timetableVersion = record?.timetableVersion ?: body.timetableVersion ?: 1
                        )
                    )
                    Result.success(body)
                } else {
                    Result.failure(Exception(body.message ?: "Cryptographic attendance verification failed."))
                }
            } else {
                val errorRaw = response.errorBody()?.string() ?: ""
                val errorMessage = parseErrorMessage(
                    errorRaw,
                    "Verification failed with status ${response.code()}"
                )
                Result.failure(Exception(errorMessage))
            }
        } catch (e: ConnectException) {
            Result.failure(
                Exception(
                    "Cannot connect to ESP32 Gateway at ${RetrofitClient.getBaseUrlWithoutApi()}.\n" +
                        "Please verify phone Wi-Fi connection and ESP32 LAN IP in Settings."
                )
            )
        } catch (e: SocketTimeoutException) {
            Result.failure(
                Exception("Gateway response timed out at ${RetrofitClient.getBaseUrlWithoutApi()}. Please verify your local Wi-Fi connection.")
            )
        } catch (e: UnknownHostException) {
            Result.failure(
                Exception("Cannot resolve ESP32 IP (${RetrofitClient.getBaseUrlWithoutApi()}). Please check the configured LAN IP.")
            )
        } catch (e: Exception) {
            Result.failure(Exception(e.message ?: "Failed to verify attendance signature."))
        }
    }

    /**
     * GET /api/health
     * Checks ESP32 Gateway availability and RTC health
     */
    suspend fun checkHealth(): Result<Esp32HealthResponse> {
        return try {
            val response = api.getHealth()
            if (response.isSuccessful && response.body() != null) {
                Result.success(response.body()!!)
            } else {
                Result.failure(Exception("ESP32 Health check failed (${response.code()})"))
            }
        } catch (e: ConnectException) {
            Result.failure(Exception("Cannot reach ESP32 Gateway at ${RetrofitClient.getBaseUrlWithoutApi()}."))
        } catch (e: Exception) {
            Result.failure(Exception("ESP32 Gateway unreachable: ${e.message}"))
        }
    }

    /**
     * GET /api/time
     * Synchronize authoritative classroom time
     */
    suspend fun getTime(): Result<Esp32TimeResponse> {
        return try {
            val response = api.getTime()
            if (response.isSuccessful && response.body() != null) {
                Result.success(response.body()!!)
            } else {
                Result.failure(Exception("ESP32 time fetch failed (${response.code()})"))
            }
        } catch (e: Exception) {
            Result.failure(Exception("ESP32 time unavailable: ${e.message}"))
        }
    }

    /**
     * POST /api/time/sync
     * Automatically pushes mobile device local date/time to ESP32 when connected to ESP32 Wi-Fi
     */
    suspend fun syncTime(date: String, time: String): Result<Esp32TimeResponse> {
        return try {
            val response = api.syncTime(Esp32TimeSyncRequest(date = date, time = time))
            if (response.isSuccessful && response.body() != null) {
                Result.success(response.body()!!)
            } else {
                Result.failure(Exception("ESP32 time sync failed (${response.code()})"))
            }
        } catch (e: Exception) {
            Result.failure(Exception("ESP32 time sync unavailable: ${e.message}"))
        }
    }

    /**
     * GET /api/current-period
     * Fetches active session from ESP32 and maps to CurrentSessionData without hardcoded subject/teacher fallbacks
     */
    suspend fun fetchCurrentSession(
        classId: String = "class-ece-c",
        period: Int = 0,
        studentId: String? = null
    ): Result<CurrentSessionData> {
        return try {
            val response = api.getCurrentPeriod(studentId?.takeIf { it.isNotBlank() })
            if (response.isSuccessful && response.body() != null) {
                val esp = response.body()!!
                val resolvedPeriod = if (esp.period > 0) esp.period else (esp.data?.periodNumber ?: 0)

                val sessionDto = esp.data?.session ?: SessionDto(
                    id = "ses-ecec-p$resolvedPeriod",
                    class_id = esp.className ?: "ECE-C",
                    class_name = esp.className ?: "ECE-C",
                    subject_id = esp.subjectCode ?: "--",
                    subject_name = esp.subjectName ?: "No Active Subject",
                    subject_code = esp.subjectCode ?: "--",
                    teacher_name = esp.teacher ?: "--",
                    room = esp.room ?: "E4-403",
                    date = esp.date ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()),
                    period_number = resolvedPeriod,
                    status = esp.sessionStatus ?: "NOT_STARTED",
                    timetable_version_id = "v${esp.timetableVersion ?: 1}",
                    active_window = esp.activeWindow
                )

                val sessionData = CurrentSessionData(
                    session = sessionDto,
                    status = esp.sessionStatus ?: esp.data?.status ?: "NOT_STARTED",
                    today = esp.date ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()),
                    periodNumber = resolvedPeriod,
                    remainingSeconds = esp.remainingSeconds ?: esp.data?.remainingSeconds,
                    isManualOverride = esp.isManualOverride ?: esp.data?.isManualOverride,
                    firstSessionOpen = esp.firstSessionOpen ?: esp.data?.firstSessionOpen,
                    secondSessionOpen = esp.secondSessionOpen ?: esp.data?.secondSessionOpen,
                    activeWindow = esp.activeWindow ?: esp.data?.activeWindow ?: sessionDto.active_window,
                    isBreak = esp.isBreak ?: esp.data?.isBreak,
                    studentFirstSession = esp.studentFirstSession ?: esp.data?.studentFirstSession ?: "NOT_VERIFIED",
                    studentSecondSession = esp.studentSecondSession ?: esp.data?.studentSecondSession ?: "NOT_VERIFIED",
                    studentFinalStatus = esp.studentFinalStatus ?: esp.data?.studentFinalStatus ?: "NOT_MARKED"
                )

                Result.success(sessionData)
            } else {
                Result.failure(Exception("Failed to fetch current period from ESP32"))
            }
        } catch (e: Exception) {
            Result.failure(Exception("Classroom network unavailable at ${RetrofitClient.getBaseUrlWithoutApi()}."))
        }
    }

    /**
     * GET /api/timetable
     * Fetches timetable from ESP32 and caches to Room database
     */
    suspend fun refreshTimetable(): Result<List<TimetableEntity>> {
        return try {
            val response = api.getTimetable()
            if (response.isSuccessful && response.body() != null) {
                val espTimetable = response.body()!!
                val versionNum = espTimetable.version
                val periods = espTimetable.periods ?: emptyList()

                val daysOfWeek = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday")
                val allEntities = mutableListOf<TimetableEntity>()

                for (day in daysOfWeek) {
                    for (p in periods) {
                        val times = p.time?.split("-") ?: listOf("08:30", "09:20")
                        val start = times.getOrNull(0)?.trim() ?: "08:30"
                        val end = times.getOrNull(1)?.trim() ?: "09:20"

                        allEntities.add(
                            TimetableEntity(
                                id = "$day-p${p.period}",
                                day = day,
                                periodNumber = p.period,
                                subjectName = p.subjectName ?: p.name ?: "Subject P${p.period}",
                                subjectCode = p.subjectCode ?: "P${p.period}",
                                teacherName = p.teacher ?: "--",
                                room = p.room ?: "E4-403",
                                startTime = start,
                                endTime = end,
                                timetableVersion = versionNum
                            )
                        )
                    }
                }

                if (allEntities.isNotEmpty()) {
                    dao.clearTimetable()
                    dao.insertTimetable(allEntities)
                }

                Result.success(allEntities)
            } else {
                Result.failure(Exception("Failed to fetch timetable from ESP32"))
            }
        } catch (e: Exception) {
            Result.failure(Exception("Offline: Displaying cached timetable."))
        }
    }

    /**
     * GET /api/students
     * Fetches roster of 59 students from ESP32
     */
    suspend fun fetchStudents(): Result<List<Esp32StudentDto>> {
        return try {
            val response = api.getStudents()
            if (response.isSuccessful && response.body()?.students != null) {
                Result.success(response.body()!!.students!!)
            } else {
                Result.failure(Exception("Failed to load students roster from ESP32"))
            }
        } catch (e: Exception) {
            Result.failure(Exception("Could not reach ESP32 to fetch student list: ${e.message}"))
        }
    }

    /**
     * Refresh student attendance history and sync Room cache with authoritative ESP32 records
     */
    suspend fun refreshHistory(studentId: String): Result<StudentHistoryData> {
        return try {
            val response = api.getStudentAttendance(studentId)
            if (response.isSuccessful && response.body()?.data != null) {
                val data = response.body()!!.data!!

                val entities = data.records.map { r ->
                    AttendanceEntity(
                        id = r.id,
                        studentId = studentId,
                        subjectName = r.subject_name,
                        subjectCode = r.subject_code,
                        date = r.date,
                        period = r.period,
                        status = r.status,
                        timestamp = r.timestamp,
                        authenticationMethod = r.authentication_method,
                        timetableVersion = r.timetable_version
                    )
                }
                dao.clearStudentAttendance(studentId)
                if (entities.isNotEmpty()) {
                    dao.insertAttendanceList(entities)
                }
                Result.success(data)
            } else {
                Result.failure(Exception("No remote history available"))
            }
        } catch (e: Exception) {
            Result.failure(Exception("Offline: Displaying cached records."))
        }
    }

    suspend fun saveProfile(profile: StudentProfileEntity) {
        dao.saveProfile(profile)
    }

    suspend fun clearSession() {
        dao.clearProfile()
        dao.clearAllAttendance()
    }
}
