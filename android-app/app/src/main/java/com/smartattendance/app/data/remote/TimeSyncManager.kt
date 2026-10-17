package com.smartattendance.app.data.remote

import com.smartattendance.app.data.repository.AttendanceRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Authoritative Classroom Time Synchronization Manager
 *
 * Automatically pushes the mobile device's real local date and time to the
 * standalone ESP32 Classroom Gateway upon Wi-Fi connection, and keeps the UI
 * clock synchronized second-by-second.
 */
class TimeSyncManager(
    private val repository: AttendanceRepository,
    private val scope: CoroutineScope
) {
    private var timeDeltaOffsetMs: Long = 0L

    private val timeFormat = SimpleDateFormat("HH:mm:ss", Locale.US)
    private val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)

    private val _authoritativeTime = MutableStateFlow(timeFormat.format(Date()))
    val authoritativeTime: StateFlow<String> = _authoritativeTime.asStateFlow()

    private val _authoritativeDate = MutableStateFlow(dateFormat.format(Date()))
    val authoritativeDate: StateFlow<String> = _authoritativeDate.asStateFlow()

    private val _isSynchronized = MutableStateFlow(false)
    val isSynchronized: StateFlow<Boolean> = _isSynchronized.asStateFlow()

    private val _remainingCountdownSeconds = MutableStateFlow(0)
    val remainingCountdownSeconds: StateFlow<Int> = _remainingCountdownSeconds.asStateFlow()

    init {
        // Start background second ticker
        scope.launch(Dispatchers.Default) {
            while (isActive) {
                val currentClassroomTimeMs = System.currentTimeMillis() + timeDeltaOffsetMs
                _authoritativeTime.value = timeFormat.format(Date(currentClassroomTimeMs))
                _authoritativeDate.value = dateFormat.format(Date(currentClassroomTimeMs))

                if (_remainingCountdownSeconds.value > 0) {
                    _remainingCountdownSeconds.value -= 1
                }

                delay(1000L)
            }
        }

        // Trigger initial automatic time push & sync with ESP32 Gateway
        syncWithGateway()
    }

    fun syncWithGateway() {
        scope.launch(Dispatchers.IO) {
            val now = Date()
            val localDate = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now)
            val localTime = SimpleDateFormat("HH:mm:ss", Locale.US).format(now)

            // 1. Automatically push mobile phone's real local date & time to ESP32
            val pushRes = repository.syncTime(localDate, localTime)
            pushRes.onSuccess { syncResp ->
                val respDate = syncResp.date?.takeIf { it.isNotBlank() } ?: localDate
                val respTime = syncResp.time?.takeIf { it.isNotBlank() } ?: localTime
                applyServerTime(respDate, respTime)
                return@launch
            }

            // 2. Fallback to GET /api/time (which also carries X-Device-Date and X-Device-Time headers)
            val result = repository.getTime()
            result.onSuccess { timeResp ->
                val respDate = timeResp.date?.takeIf { it.isNotBlank() } ?: localDate
                val respTime = timeResp.time?.takeIf { it.isNotBlank() } ?: localTime
                applyServerTime(respDate, respTime)
            }.onFailure {
                // 3. Fallback to health endpoint date/time if available
                val healthResult = repository.checkHealth()
                healthResult.onSuccess { health ->
                    if (!health.time.isNullOrBlank() && !health.date.isNullOrBlank()) {
                        applyServerTime(health.date, health.time)
                    }
                }
            }
        }
    }

    private fun applyServerTime(dateStr: String, timeStr: String) {
        val parsedDate = try {
            SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).parse("$dateStr $timeStr")
        } catch (_: Exception) {
            null
        }

        if (parsedDate != null) {
            timeDeltaOffsetMs = parsedDate.time - System.currentTimeMillis()
            _isSynchronized.value = true
            _authoritativeTime.value = timeStr
            _authoritativeDate.value = dateStr
        }
    }

    fun setCountdown(seconds: Int) {
        _remainingCountdownSeconds.value = seconds
    }
}
