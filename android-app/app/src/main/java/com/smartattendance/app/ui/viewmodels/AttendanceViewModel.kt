package com.smartattendance.app.ui.viewmodels

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartattendance.app.data.local.AttendanceEntity
import com.smartattendance.app.data.remote.CurrentSessionData
import com.smartattendance.app.data.remote.Esp32AttendanceResponse
import com.smartattendance.app.data.remote.MarkAttendanceResult
import com.smartattendance.app.data.remote.StudentHistoryData
import com.smartattendance.app.data.remote.TimeSyncManager
import com.smartattendance.app.data.repository.AttendanceRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

sealed interface MarkAttendanceUiState {
    object Idle : MarkAttendanceUiState
    object VerifyingBiometric : MarkAttendanceUiState
    object Submitting : MarkAttendanceUiState
    data class Success(val response: Esp32AttendanceResponse, val result: MarkAttendanceResult) : MarkAttendanceUiState
    data class Error(val message: String) : MarkAttendanceUiState
}

enum class NetworkStatus {
    ONLINE, LOCAL_NETWORK, OFFLINE
}

class AttendanceViewModel(private val repository: AttendanceRepository) : ViewModel() {

    // Authoritative Classroom Time Manager
    val timeSyncManager = TimeSyncManager(repository, viewModelScope)
    val authoritativeTime: StateFlow<String> = timeSyncManager.authoritativeTime
    val authoritativeDate: StateFlow<String> = timeSyncManager.authoritativeDate
    val isTimeSynchronized: StateFlow<Boolean> = timeSyncManager.isSynchronized
    val remainingCountdown: StateFlow<Int> = timeSyncManager.remainingCountdownSeconds

    private val _studentId = MutableStateFlow("25EC001")
    val studentId: StateFlow<String> = _studentId.asStateFlow()

    private val _studentName = MutableStateFlow("Aarav Sharma")
    val studentName: StateFlow<String> = _studentName.asStateFlow()

    private val _currentSession = MutableStateFlow<CurrentSessionData?>(null)
    val currentSession: StateFlow<CurrentSessionData?> = _currentSession.asStateFlow()

    private val _markState = MutableStateFlow<MarkAttendanceUiState>(MarkAttendanceUiState.Idle)
    val markState: StateFlow<MarkAttendanceUiState> = _markState.asStateFlow()

    var latestSuccessResult: MarkAttendanceResult? = null
        private set

    private val _historyData = MutableStateFlow<StudentHistoryData?>(null)
    val historyData: StateFlow<StudentHistoryData?> = _historyData.asStateFlow()

    private val _networkStatus = MutableStateFlow(NetworkStatus.LOCAL_NETWORK)
    val networkStatus: StateFlow<NetworkStatus> = _networkStatus.asStateFlow()

    val cachedRecords = repository.cachedAttendance

    init {
        // Collect logged-in student profile from Room cache
        viewModelScope.launch {
            repository.cachedProfile.collect { profile ->
                if (profile != null) {
                    _studentId.value = profile.studentId
                    _studentName.value = profile.name
                }
            }
        }

        checkNetworkAndLoad()
    }

    fun checkNetworkAndLoad() {
        viewModelScope.launch {
            val healthRes = repository.checkHealth()
            healthRes.onSuccess {
                _networkStatus.value = NetworkStatus.LOCAL_NETWORK
            }.onFailure {
                _networkStatus.value = NetworkStatus.OFFLINE
            }
            refreshSession()
            timeSyncManager.syncWithGateway()
        }
    }

    fun refreshSession() {
        viewModelScope.launch {
            val result = repository.fetchCurrentSession("class-ece-c", 2)
            result.onSuccess { sessionData ->
                _currentSession.value = sessionData
                sessionData.remainingSeconds?.let { sec ->
                    timeSyncManager.setCountdown(sec)
                }
            }
        }
    }

    /**
     * Submit attendance directly to ESP32 after on-device biometric or face verification.
     * Transmits ONLY studentId and authenticationMethod.
     */
    fun markAttendance(
        targetStudentId: String? = null,
        period: Int = 2,
        subjectCode: String? = null,
        authMethod: String = "BIOMETRIC"
    ) {
        val effectiveStudentId = targetStudentId ?: _studentId.value

        viewModelScope.launch {
            _markState.value = MarkAttendanceUiState.Submitting
            val result = repository.markAttendance(effectiveStudentId, period, subjectCode, authMethod)

            result.onSuccess { espResponse ->
                val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                val timeString = espResponse.data?.markedAt ?: SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                val presentCount = espResponse.presentCount ?: (espResponse.data?.presentCount ?: 43)

                val displayResult = MarkAttendanceResult(
                    recordId = espResponse.data?.recordId ?: "att-$effectiveStudentId-$period",
                    studentCode = effectiveStudentId,
                    studentName = _studentName.value,
                    subjectName = espResponse.subject ?: "Electronic Circuits",
                    subjectCode = subjectCode ?: "EC302",
                    period = period,
                    date = today,
                    timestamp = timeString,
                    status = espResponse.data?.status ?: "PRESENT",
                    authenticationMethod = authMethod,
                    presentCount = presentCount,
                    absentCount = 58 - presentCount
                )

                latestSuccessResult = displayResult
                _markState.value = MarkAttendanceUiState.Success(espResponse, displayResult)
                refreshSession()
            }.onFailure { err ->
                _markState.value = MarkAttendanceUiState.Error(err.message ?: "Failed to mark attendance.")
            }
        }
    }

    fun resetMarkState() {
        _markState.value = MarkAttendanceUiState.Idle
    }

    fun loadStudentHistory(studentId: String = _studentId.value) {
        viewModelScope.launch {
            val result = repository.refreshHistory(studentId)
            result.onSuccess { data ->
                _historyData.value = data
            }
        }
    }
}

