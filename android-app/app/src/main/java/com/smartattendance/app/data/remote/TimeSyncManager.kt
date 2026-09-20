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
 * Synchronizes local device display with the ESP32 RTC / Classroom server time.
 * Calculates clock delta offset and ticks locally second-by-second so the student
 * sees the exact classroom time regardless of local phone clock deviations.
 */
class TimeSyncManager(
    private val repository: AttendanceRepository,
    private val scope: CoroutineScope
) {
    private var timeDeltaOffsetMs: Long = 0L

    private val _authoritativeTime = MutableStateFlow("10:00:00")
    val authoritativeTime: StateFlow<String> = _authoritativeTime.asStateFlow()

    private val _authoritativeDate = MutableStateFlow("2026-09-20")
    val authoritativeDate: StateFlow<String> = _authoritativeDate.asStateFlow()

    private val _isSynchronized = MutableStateFlow(false)
    val isSynchronized: StateFlow<Boolean> = _isSynchronized.asStateFlow()

    private val _remainingCountdownSeconds = MutableStateFlow(0)
    val remainingCountdownSeconds: StateFlow<Int> = _remainingCountdownSeconds.asStateFlow()

    private val timeFormat = SimpleDateFormat("HH:mm:ss", Locale.US)
    private val dateFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)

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

        // Trigger initial sync
        syncWithGateway()
    }

    fun syncWithGateway() {
        scope.launch(Dispatchers.IO) {
            val result = repository.getTime()
            result.onSuccess { timeResp ->
                val serverTimeString = "${timeResp.date} ${timeResp.time}"
                val parsedDate = try {
                    SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).parse(serverTimeString)
                } catch (e: Exception) {
                    null
                }

                if (parsedDate != null) {
                    timeDeltaOffsetMs = parsedDate.time - System.currentTimeMillis()
                    _isSynchronized.value = true
                    _authoritativeTime.value = timeResp.time
                    _authoritativeDate.value = timeResp.date
                }
            }.onFailure {
                // Fallback to health endpoint date/time if available
                val healthResult = repository.checkHealth()
                healthResult.onSuccess { health ->
                    if (health.time != null && health.date != null) {
                        val parsed = try {
                            SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).parse("${health.date} ${health.time}")
                        } catch (e: Exception) {
                            null
                        }
                        if (parsed != null) {
                            timeDeltaOffsetMs = parsed.time - System.currentTimeMillis()
                            _isSynchronized.value = true
                            _authoritativeTime.value = health.time
                            _authoritativeDate.value = health.date
                        }
                    }
                }
            }
        }
    }

    fun setCountdown(seconds: Int) {
        _remainingCountdownSeconds.value = seconds
    }
}
