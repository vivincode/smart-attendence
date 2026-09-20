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
 * Repository orchestrating direct communication with the ESP32 Access Point REST API
 * and local Room database caching.
 *
 * Standalone offline architecture:
 * - Direct ESP32 SoftAP communication at http://192.168.4.1/api/
 * - Zero external router, cloud, Firebase, or SAP dependency
 * - Native hardware biometrics: Zero biometric templates transmitted or stored
 * - Duplicate attendance protection and clear error handling
 */
class AttendanceRepository(
    private val api: ApiService,
    private val dao: AttendanceDao
) {
    // Room Cache Flows
    val cachedAttendance: Flow<List<AttendanceEntity>> = dao.getAllAttendanceFlow()
    val cachedProfile: Flow<StudentProfileEntity?> = dao.getProfileFlow()

    fun getTimetableForDay(day: String): Flow<List<TimetableEntity>> = dao.getTimetableForDay(day)

    /**
     * Mark Attendance with ESP32 direct validation
     * Offline rule: NEVER falsely claim success. Only confirm after ESP32 confirms it!
     * Sends studentId and authenticationMethod: "BIOMETRIC" or "FACE_VERIFICATION".
     */
    suspend fun markAttendance(
        studentId: String,
        period: Int = 2,
        subjectCode: String? = null,
        authMethod: String = "BIOMETRIC"
    ): Result<Esp32AttendanceResponse> {
        return try {
            val request = Esp32MarkAttendanceRequest(
                studentId = studentId,
                period = period,
                authenticationMethod = authMethod
            )

            val response = api.markAttendance(request)

            if (response.isSuccessful && response.body() != null) {
                val body = response.body()!!

                if (body.success) {
                    val record = body.data
                    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                    val timeString = record?.markedAt ?: SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())

                    // Cache newly confirmed attendance into Room database
                    dao.insertAttendanceRecord(
                        AttendanceEntity(
                            id = record?.recordId ?: "att-$studentId-$period",
                            studentId = studentId,
                            subjectName = body.subject ?: "Electronic Circuits",
                            subjectCode = subjectCode ?: "EC302",
                            date = today,
                            period = period,
                            status = record?.status ?: "PRESENT",
                            timestamp = timeString,
                            authenticationMethod = authMethod,
                            timetableVersion = record?.timetableVersion ?: 1
                        )
                    )

                    Result.success(body)
                } else {
                    Result.failure(Exception(body.message ?: "Attendance rejected by ESP32 gateway."))
                }
            } else {
                // Read and parse error JSON from ESP32 (e.g. 400 Bad Request duplicate attendance)
                val errorRaw = response.errorBody()?.string() ?: ""
                val errorMessage = try {
                    val json = JsonParser.parseString(errorRaw).asJsonObject
                    json.get("message")?.asString ?: errorRaw
                } catch (e: Exception) {
                    errorRaw.ifEmpty { "ESP32 returned error code ${response.code()}" }
                }

                Result.failure(Exception(errorMessage))
            }
        } catch (e: ConnectException) {
            Result.failure(
                Exception(
                    "Cannot connect to ESP32 Gateway at ${RetrofitClient.getBaseUrlWithoutApi()}.\n" +
                    "Please ensure phone Wi-Fi is connected to 'ESP32-ECEC-GATEWAY' (Password: ECEC@2025)."
                )
            )
        } catch (e: SocketTimeoutException) {
            Result.failure(
                Exception("ESP32 response timed out. Please verify your connection to 'ESP32-ECEC-GATEWAY' Wi-Fi.")
            )
        } catch (e: UnknownHostException) {
            Result.failure(
                Exception("Cannot resolve ESP32 Gateway. Make sure phone is connected to 'ESP32-ECEC-GATEWAY' (192.168.4.1).")
            )
        } catch (e: Exception) {
            Result.failure(Exception(e.message ?: "Failed to mark attendance on ESP32."))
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
            Result.failure(Exception("Not connected to ESP32 Access Point (ESP32-ECEC-GATEWAY)."))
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
     * GET /api/current-period
     * Fetches active session from ESP32 and maps to CurrentSessionData
     */
    suspend fun fetchCurrentSession(classId: String = "class-ece-c", period: Int = 2): Result<CurrentSessionData> {
        return try {
            val response = api.getCurrentPeriod()
            if (response.isSuccessful && response.body() != null) {
                val esp = response.body()!!

                // If ESP32 returned nested data.session, use it; otherwise build from top-level fields
                val sessionDto = esp.data?.session ?: SessionDto(
                    id = "ses-ecec-p${esp.period}",
                    class_id = esp.className ?: "ECE-C",
                    class_name = esp.className ?: "ECE-C",
                    subject_id = esp.subjectCode ?: "EC302",
                    subject_name = esp.subjectName ?: "Electronic Circuits",
                    subject_code = esp.subjectCode ?: "EC302",
                    teacher_name = esp.teacher ?: "Prof. S. Meenakshi",
                    date = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()),
                    period_number = esp.period,
                    status = esp.sessionStatus ?: "ACTIVE",
                    timetable_version_id = "v${esp.timetableVersion ?: 1}"
                )

                val sessionData = CurrentSessionData(
                    session = sessionDto,
                    status = esp.sessionStatus ?: "ACTIVE",
                    today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()),
                    periodNumber = esp.period
                )

                Result.success(sessionData)
            } else {
                Result.failure(Exception("Failed to fetch current period from ESP32"))
            }
        } catch (e: Exception) {
            Result.failure(Exception("Classroom network unavailable. Connect to 'SMART-ATTENDANCE' Wi-Fi."))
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
                        val times = p.time?.split("-") ?: listOf("09:00", "09:50")
                        val start = times.getOrNull(0)?.trim() ?: "09:00"
                        val end = times.getOrNull(1)?.trim() ?: "09:50"

                        allEntities.add(
                            TimetableEntity(
                                id = "$day-p${p.period}",
                                day = day,
                                periodNumber = p.period,
                                subjectName = p.subjectName ?: p.name ?: "ECE Subject",
                                subjectCode = p.subjectCode ?: "EC30${p.period}",
                                teacherName = p.teacher ?: "Faculty In-Charge",
                                room = p.room ?: "EC-101",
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
     * Fetches roster of 58 students from ESP32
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
     * Refresh student attendance history and cache to Room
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
                dao.insertAttendanceList(entities)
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
    }
}
