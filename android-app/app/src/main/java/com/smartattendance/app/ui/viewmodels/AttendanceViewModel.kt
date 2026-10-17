package com.smartattendance.app.ui.viewmodels

import android.content.Context
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartattendance.app.data.remote.AttendanceChallengeResponse
import com.smartattendance.app.data.remote.AttendanceVerifyRequest
import com.smartattendance.app.data.remote.CurrentSessionData
import com.smartattendance.app.data.remote.DeviceRegisterRequest
import com.smartattendance.app.data.remote.Esp32AttendanceResponse
import com.smartattendance.app.data.remote.MarkAttendanceResult
import com.smartattendance.app.data.remote.StudentHistoryData
import com.smartattendance.app.data.remote.TimeSyncManager
import com.smartattendance.app.data.repository.AttendanceRepository
import com.smartattendance.app.security.DeviceBindingManager
import com.smartattendance.app.security.KeystoreManager
import com.smartattendance.app.security.LocalDeviceBindingState
import com.smartattendance.app.security.SignatureInitResult
import java.security.Signature
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

sealed interface MarkAttendanceUiState {
    object Idle : MarkAttendanceUiState
    object RequestingChallenge : MarkAttendanceUiState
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

    private val _studentId = MutableStateFlow("")
    val studentId: StateFlow<String> = _studentId.asStateFlow()

    private val _studentName = MutableStateFlow("Student")
    val studentName: StateFlow<String> = _studentName.asStateFlow()

    private val _currentSession = MutableStateFlow<CurrentSessionData?>(null)
    val currentSession: StateFlow<CurrentSessionData?> = _currentSession.asStateFlow()

    private val _selectedSessionWindow = MutableStateFlow<String?>("FIRST")
    val selectedSessionWindow: StateFlow<String?> = _selectedSessionWindow.asStateFlow()

    private val _firstSessionStatus = MutableStateFlow("NOT_VERIFIED")
    val firstSessionStatus: StateFlow<String> = _firstSessionStatus.asStateFlow()

    private val _secondSessionStatus = MutableStateFlow("NOT_VERIFIED")
    val secondSessionStatus: StateFlow<String> = _secondSessionStatus.asStateFlow()

    private val _finalAttendanceStatus = MutableStateFlow("NOT_MARKED")
    val finalAttendanceStatus: StateFlow<String> = _finalAttendanceStatus.asStateFlow()

    private val _markState = MutableStateFlow<MarkAttendanceUiState>(MarkAttendanceUiState.Idle)
    val markState: StateFlow<MarkAttendanceUiState> = _markState.asStateFlow()

    // Cryptographic Device Binding State
    private val _deviceBindingState = MutableStateFlow<LocalDeviceBindingState?>(null)
    val deviceBindingState: StateFlow<LocalDeviceBindingState?> = _deviceBindingState.asStateFlow()

    private val _showRegisterDevicePrompt = MutableStateFlow(false)
    val showRegisterDevicePrompt: StateFlow<Boolean> = _showRegisterDevicePrompt.asStateFlow()

    private val _showWifiDisconnectDialog = MutableStateFlow(false)
    val showWifiDisconnectDialog: StateFlow<Boolean> = _showWifiDisconnectDialog.asStateFlow()

    private var lastPromptedAttendanceKey: String? = null

    private val _isRegisteringDevice = MutableStateFlow(false)
    val isRegisteringDevice: StateFlow<Boolean> = _isRegisteringDevice.asStateFlow()

    private val _deviceStatusMessage = MutableStateFlow<String?>(null)
    val deviceStatusMessage: StateFlow<String?> = _deviceStatusMessage.asStateFlow()

    var latestSuccessResult: MarkAttendanceResult? = null
        private set

    private val _historyData = MutableStateFlow<StudentHistoryData?>(null)
    val historyData: StateFlow<StudentHistoryData?> = _historyData.asStateFlow()

    private val _networkStatus = MutableStateFlow(NetworkStatus.LOCAL_NETWORK)
    val networkStatus: StateFlow<NetworkStatus> = _networkStatus.asStateFlow()

    val cachedRecords = repository.cachedAttendance

    init {
        viewModelScope.launch {
            repository.cachedProfile.collect { profile ->
                if (profile != null) {
                    val studentChanged = _studentId.value != profile.studentId
                    _studentId.value = profile.studentId
                    _studentName.value = profile.name
                    if (studentChanged) {
                        _firstSessionStatus.value = "NOT_VERIFIED"
                        _secondSessionStatus.value = "NOT_VERIFIED"
                        _finalAttendanceStatus.value = "NOT_MARKED"
                        _historyData.value = null
                        refreshSession()
                        loadStudentHistory(profile.studentId)
                    }
                } else {
                    _studentId.value = ""
                    _studentName.value = "Student"
                    _firstSessionStatus.value = "NOT_VERIFIED"
                    _secondSessionStatus.value = "NOT_VERIFIED"
                    _finalAttendanceStatus.value = "NOT_MARKED"
                    _historyData.value = null
                }
            }
        }

        checkNetworkAndLoad()

        // Adaptive polling of /api/current-period:
        // - Fast poll (900ms) when waiting for session to become ACTIVE or when near window boundaries
        // - Standard poll (2500ms) once session is confirmed ACTIVE or CLOSED to save battery & network
        viewModelScope.launch {
            while (isActive) {
                val currentStatus = _currentSession.value?.status
                val pollIntervalMs = if (currentStatus == "NOT_STARTED" || currentStatus == null) {
                    900L
                } else {
                    2500L
                }
                delay(pollIntervalMs)
                pollLiveSessionQuietly()
            }
        }
    }

    private suspend fun pollLiveSessionQuietly() {
        val tStart = System.currentTimeMillis()
        val wasOffline = _networkStatus.value == NetworkStatus.OFFLINE
        val currentStuId = _studentId.value
        val result = repository.fetchCurrentSession(
            classId = "class-ece-c",
            period = _currentSession.value?.periodNumber ?: 0,
            studentId = currentStuId
        )
        result.onSuccess { sessionData ->
            val elapsed = System.currentTimeMillis() - tStart
            Log.d("AttendanceTiming", "pollLiveSessionQuietly completed in ${elapsed}ms | Status: ${sessionData.status}")
            _networkStatus.value = NetworkStatus.LOCAL_NETWORK
            if (wasOffline || !isTimeSynchronized.value) {
                timeSyncManager.syncWithGateway()
                if (currentStuId.isNotBlank()) {
                    loadStudentHistory(currentStuId)
                }
            }
            _currentSession.value = sessionData

            // Authoritative student attendance status for the current period from ESP32
            if (sessionData.periodNumber > 0) {
                _firstSessionStatus.value = sessionData.studentFirstSession ?: "NOT_VERIFIED"
                _secondSessionStatus.value = sessionData.studentSecondSession ?: "NOT_VERIFIED"
                _finalAttendanceStatus.value = sessionData.studentFinalStatus ?: "NOT_MARKED"
            } else {
                _firstSessionStatus.value = "NOT_VERIFIED"
                _secondSessionStatus.value = "NOT_VERIFIED"
                _finalAttendanceStatus.value = "NOT_MARKED"
            }

            // Smart window selection: always keep "FIRST" or "SECOND" selected
            if (sessionData.secondSessionOpen == true && sessionData.firstSessionOpen != true) {
                _selectedSessionWindow.value = "SECOND"
            } else if (sessionData.firstSessionOpen == true && sessionData.secondSessionOpen != true) {
                _selectedSessionWindow.value = "FIRST"
            } else if (_firstSessionStatus.value == "VERIFIED" && _secondSessionStatus.value != "VERIFIED") {
                _selectedSessionWindow.value = "SECOND"
            } else if (_selectedSessionWindow.value != "FIRST" && _selectedSessionWindow.value != "SECOND") {
                _selectedSessionWindow.value = "FIRST"
            }

            sessionData.remainingSeconds?.let { sec ->
                if (sec > 0) timeSyncManager.setCountdown(sec)
            }
        }.onFailure {
            _networkStatus.value = NetworkStatus.OFFLINE
        }
    }

    fun selectSessionWindow(window: String) {
        _selectedSessionWindow.value = window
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
            if (_studentId.value.isNotBlank()) {
                loadStudentHistory(_studentId.value)
            }
        }
    }

    fun refreshSession() {
        viewModelScope.launch {
            pollLiveSessionQuietly()
        }
    }

    /**
     * Synchronizes device binding status with the classroom backend / ESP32 gateway.
     * Checks local Android Keystore key health (detecting KeyPermanentlyInvalidatedException).
     */
    fun syncDeviceBindingStatus(context: Context, targetStudentId: String? = null) {
        val regNo = (targetStudentId?.takeIf { it.isNotBlank() } ?: _studentId.value).trim().uppercase()
        if (regNo.isBlank()) return

        viewModelScope.launch {
            val installationId = DeviceBindingManager.getDeviceInstallationId(context)
            val localState = DeviceBindingManager.getLocalBindingState(context, regNo)
            _deviceBindingState.value = localState

            val remoteRes = repository.getDeviceStatus(regNo, installationId)
            remoteRes.onSuccess { remote ->
                when (remote.status.uppercase()) {
                    "NOT_REGISTERED" -> {
                        DeviceBindingManager.clearLocalBinding(context, regNo)
                        _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                        _showRegisterDevicePrompt.value = true
                        _deviceStatusMessage.value = "This device is not registered yet. Register this device to mark attendance."
                    }
                    "REVOKED" -> {
                        DeviceBindingManager.saveDeviceBinding(
                            context = context,
                            studentRegisterNo = regNo,
                            deviceBindingId = null,
                            status = "REVOKED",
                            isCurrentDeviceBound = false
                        )
                        KeystoreManager.deleteKey(regNo)
                        _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                        _showRegisterDevicePrompt.value = true
                        _deviceStatusMessage.value = "Previous device binding was revoked by Admin. You may now register this device."
                    }
                    "ACTIVE" -> {
                        val isSameDevice = remote.isCurrentDeviceBound ||
                            (!remote.deviceInstallationId.isNullOrBlank() && remote.deviceInstallationId.equals(installationId, ignoreCase = true)) ||
                            (!remote.deviceBindingId.isNullOrBlank() && remote.deviceBindingId == localState.deviceBindingId)

                        if (!isSameDevice) {
                            DeviceBindingManager.saveDeviceBinding(
                                context = context,
                                studentRegisterNo = regNo,
                                deviceBindingId = remote.deviceBindingId,
                                status = "BOUND_TO_OTHER_DEVICE",
                                registeredAt = remote.registeredAt,
                                keyAlgorithm = remote.keyAlgorithm,
                                securityLevel = remote.keySecurityLevel,
                                isCurrentDeviceBound = false
                            )
                            _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                            _showRegisterDevicePrompt.value = false
                            _deviceStatusMessage.value =
                                "Your account is bound to another device (${remote.deviceModel ?: "Registered Phone"}). Contact Admin to revoke the old device."
                        } else {
                            // Verify local Android Keystore private key is still valid and not invalidated by biometric changes
                            val keyCheck = KeystoreManager.initSignatureForChallenge(regNo)
                            if (keyCheck is SignatureInitResult.KeyInvalidated) {
                                DeviceBindingManager.saveDeviceBinding(
                                    context = context,
                                    studentRegisterNo = regNo,
                                    deviceBindingId = remote.deviceBindingId,
                                    status = "KEY_INVALIDATED",
                                    registeredAt = remote.registeredAt,
                                    keyAlgorithm = remote.keyAlgorithm,
                                    securityLevel = remote.keySecurityLevel,
                                    isCurrentDeviceBound = false
                                )
                                _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                                _showRegisterDevicePrompt.value = false
                                _deviceStatusMessage.value = keyCheck.message
                            } else if (keyCheck is SignatureInitResult.KeyMissing) {
                                // Same physical device installationId, but local Keystore key missing (e.g. app reinstalled on same phone)
                                DeviceBindingManager.clearLocalBinding(context, regNo)
                                _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                                _showRegisterDevicePrompt.value = true
                                _deviceStatusMessage.value =
                                    "Please register your hardware key on this device to mark attendance."
                            } else {
                                DeviceBindingManager.saveDeviceBinding(
                                    context = context,
                                    studentRegisterNo = regNo,
                                    deviceBindingId = remote.deviceBindingId,
                                    status = "ACTIVE",
                                    registeredAt = remote.registeredAt,
                                    keyAlgorithm = remote.keyAlgorithm,
                                    securityLevel = remote.keySecurityLevel,
                                    isCurrentDeviceBound = true
                                )
                                _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                                _showRegisterDevicePrompt.value = false
                                _deviceStatusMessage.value = null
                            }
                        }
                    }
                }
            }.onFailure {
                // Keep local cached state when offline
                if (localState.status == "NOT_REGISTERED") {
                    _showRegisterDevicePrompt.value = true
                }
            }
        }
    }

    fun dismissRegisterDevicePrompt() {
        _showRegisterDevicePrompt.value = false
    }

    fun promptDeviceRegistration() {
        _showRegisterDevicePrompt.value = true
    }

    /**
     * Generates an EC P-256 key pair in Android Keystore and registers the SPKI public key with the server.
     */
    fun registerCurrentDevice(
        context: Context,
        targetStudentId: String? = null,
        onComplete: ((Boolean, String) -> Unit)? = null
    ) {
        val regNo = (targetStudentId?.takeIf { it.isNotBlank() } ?: _studentId.value).trim().uppercase()
        if (regNo.isBlank()) {
            onComplete?.invoke(false, "Student Register Number is missing.")
            return
        }

        viewModelScope.launch {
            _isRegisteringDevice.value = true
            try {
                val keyMeta = KeystoreManager.generateDeviceKeyPair(regNo)
                val installationId = DeviceBindingManager.getDeviceInstallationId(context)

                val request = DeviceRegisterRequest(
                    studentRegisterNo = regNo,
                    deviceInstallationId = installationId,
                    publicKey = keyMeta.publicKeyBase64,
                    keyAlgorithm = keyMeta.keyAlgorithm,
                    keyCurve = keyMeta.keyCurve,
                    keySecurityLevel = keyMeta.securityLevel,
                    deviceModel = DeviceBindingManager.getDeviceModelLabel(),
                    androidVersion = DeviceBindingManager.getAndroidVersionLabel(),
                    appVersion = "2.0.0"
                )

                val res = repository.registerDevice(request)
                res.onSuccess { body ->
                    DeviceBindingManager.saveDeviceBinding(
                        context = context,
                        studentRegisterNo = regNo,
                        deviceBindingId = body.deviceBindingId,
                        status = "ACTIVE",
                        registeredAt = body.registeredAt,
                        keyAlgorithm = keyMeta.keyAlgorithm,
                        securityLevel = keyMeta.securityLevel,
                        isCurrentDeviceBound = true
                    )
                    _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                    _showRegisterDevicePrompt.value = false
                    _deviceStatusMessage.value = null
                    _isRegisteringDevice.value = false
                    onComplete?.invoke(true, body.message ?: "Device registered for cryptographic attendance!")
                }.onFailure { err ->
                    KeystoreManager.deleteKey(regNo)
                    _isRegisteringDevice.value = false
                    val msg = err.message ?: "Failed to register device."
                    _deviceStatusMessage.value = msg
                    onComplete?.invoke(false, msg)
                }
            } catch (e: Exception) {
                _isRegisteringDevice.value = false
                val msg = e.message ?: "Failed to generate Android Keystore key pair."
                _deviceStatusMessage.value = msg
                onComplete?.invoke(false, msg)
            }
        }
    }

    /**
     * Step 1 of Cryptographic Attendance Flow:
     * Verifies Keystore private key availability, requests a single-use challenge from the backend/ESP32,
     * and invokes [onChallengeReady] with the initialized [Signature] and [AttendanceChallengeResponse]
     * so the UI can launch BiometricPrompt with CryptoObject(signature).
     */
    fun initiateCryptoAttendanceVerification(
        context: Context,
        targetStudentId: String? = null,
        period: Int,
        sessionWindow: String? = null,
        onChallengeReady: (Signature, AttendanceChallengeResponse) -> Unit
    ) {
        val regNo = (targetStudentId?.takeIf { it.isNotBlank() } ?: _studentId.value).trim().uppercase()
        val effectiveWindow = (sessionWindow ?: _selectedSessionWindow.value ?: "FIRST").trim().uppercase()

        viewModelScope.launch {
            val localBinding = DeviceBindingManager.getLocalBindingState(context, regNo)
            _deviceBindingState.value = localBinding

            if (localBinding.status == "BOUND_TO_OTHER_DEVICE") {
                _markState.value = MarkAttendanceUiState.Error(
                    "Attendance blocked: Your student account is bound to another device. Ask Admin to revoke the old device."
                )
                return@launch
            }

            if (localBinding.status == "REVOKED") {
                _showRegisterDevicePrompt.value = true
                _markState.value = MarkAttendanceUiState.Error(
                    "This device registration was revoked by Admin. Please re-register this device first."
                )
                return@launch
            }

            val bindingId = localBinding.deviceBindingId
            if (bindingId.isNullOrBlank() || localBinding.status == "NOT_REGISTERED") {
                _showRegisterDevicePrompt.value = true
                _markState.value = MarkAttendanceUiState.Error(
                    "This device is not registered for attendance yet. Please register this device first."
                )
                return@launch
            }

            // Initialize Android Keystore Signature & detect KeyPermanentlyInvalidatedException
            when (val sigInit = KeystoreManager.initSignatureForChallenge(regNo)) {
                is SignatureInitResult.KeyInvalidated -> {
                    DeviceBindingManager.saveDeviceBinding(
                        context = context,
                        studentRegisterNo = regNo,
                        deviceBindingId = bindingId,
                        status = "KEY_INVALIDATED",
                        isCurrentDeviceBound = false
                    )
                    _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                    _deviceStatusMessage.value = sigInit.message
                    _markState.value = MarkAttendanceUiState.Error(sigInit.message)
                }
                is SignatureInitResult.KeyMissing -> {
                    _showRegisterDevicePrompt.value = true
                    _markState.value = MarkAttendanceUiState.Error(sigInit.message)
                }
                is SignatureInitResult.Error -> {
                    _markState.value = MarkAttendanceUiState.Error(sigInit.message)
                }
                is SignatureInitResult.Ready -> {
                    _markState.value = MarkAttendanceUiState.RequestingChallenge
                    val challengeRes = repository.requestAttendanceChallenge(
                        studentRegisterNo = regNo,
                        deviceBindingId = bindingId,
                        period = period,
                        session = effectiveWindow
                    )

                    challengeRes.onSuccess { challenge ->
                        _markState.value = MarkAttendanceUiState.VerifyingBiometric
                        onChallengeReady(sigInit.signature, challenge)
                    }.onFailure { err ->
                        val msg = err.message ?: "Failed to obtain attendance challenge."
                        if (msg.contains("revoked", ignoreCase = true) ||
                            msg.contains("not registered", ignoreCase = true) ||
                            msg.contains("register this device", ignoreCase = true)
                        ) {
                            val newStatus = if (msg.contains("revoked", ignoreCase = true)) "REVOKED" else "NOT_REGISTERED"
                            DeviceBindingManager.saveDeviceBinding(
                                context = context,
                                studentRegisterNo = regNo,
                                deviceBindingId = null,
                                status = newStatus,
                                isCurrentDeviceBound = false
                            )
                            KeystoreManager.deleteKey(regNo)
                            _deviceBindingState.value = DeviceBindingManager.getLocalBindingState(context, regNo)
                            _showRegisterDevicePrompt.value = true
                        }
                        _markState.value = MarkAttendanceUiState.Error(msg)
                    }
                }
            }
        }
    }

    /**
     * Step 2 of Cryptographic Attendance Flow:
     * Signs the canonical payload using the unlocked Keystore [Signature] after BiometricPrompt succeeds,
     * and submits the single-use challenge + ECDSA signature to POST /api/attendance/verify.
     */
    fun completeCryptoAttendanceVerification(
        unlockedSignature: Signature,
        challenge: AttendanceChallengeResponse,
        subjectCode: String? = null
    ) {
        val regNo = (challenge.studentRegisterNo ?: _studentId.value).trim().uppercase()
        val challengeId = challenge.challengeId ?: ""
        val bindingId = challenge.deviceBindingId ?: ""
        val period = challenge.period ?: (_currentSession.value?.periodNumber ?: 0)
        val sessionWin = (challenge.session ?: _selectedSessionWindow.value ?: "FIRST").trim().uppercase()

        viewModelScope.launch {
            _markState.value = MarkAttendanceUiState.Submitting
            try {
                val timestampIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(Date())
                val canonicalPayload = DeviceBindingManager.buildCanonicalAttendancePayload(
                    challengeId = challengeId,
                    studentRegisterNo = regNo,
                    deviceBindingId = bindingId,
                    period = period,
                    session = sessionWin,
                    timestamp = timestampIso
                )

                val signatureBase64 = KeystoreManager.signCanonicalPayload(
                    signature = unlockedSignature,
                    canonicalPayload = canonicalPayload
                )

                val verifyReq = AttendanceVerifyRequest(
                    challengeId = challengeId,
                    studentRegisterNo = regNo,
                    deviceBindingId = bindingId,
                    period = period,
                    session = sessionWin,
                    timestamp = timestampIso,
                    signature = signatureBase64
                )

                val activeSubjectName = _currentSession.value?.session?.subject_name
                val activeSubjectCode = subjectCode ?: _currentSession.value?.session?.subject_code

                val result = repository.verifyAttendance(
                    request = verifyReq,
                    subjectCode = activeSubjectCode,
                    subjectName = activeSubjectName
                )

                result.onSuccess { espResponse ->
                    val today = espResponse.date ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
                    val timeString = espResponse.data?.markedAt ?: espResponse.time
                        ?: SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                    val presentCount = espResponse.presentCount ?: espResponse.data?.presentCount ?: 0
                    val totalCount = espResponse.total ?: espResponse.data?.totalStudents ?: 59

                    val firstSess = espResponse.firstSession ?: espResponse.data?.firstSession ?: _firstSessionStatus.value
                    val secondSess = espResponse.secondSession ?: espResponse.data?.secondSession ?: _secondSessionStatus.value
                    val finalStat = espResponse.finalStatus ?: espResponse.data?.finalStatus ?: espResponse.status ?: "PRESENT"

                    _firstSessionStatus.value = firstSess
                    _secondSessionStatus.value = secondSess
                    _finalAttendanceStatus.value = finalStat

                    val displayResult = MarkAttendanceResult(
                        recordId = espResponse.data?.recordId ?: "att-$regNo-$today-p$period",
                        studentCode = regNo,
                        studentName = _studentName.value,
                        subjectName = espResponse.subject ?: activeSubjectName ?: "Class Session",
                        subjectCode = activeSubjectCode ?: "--",
                        period = period,
                        date = today,
                        timestamp = timeString,
                        status = finalStat,
                        firstSession = firstSess,
                        secondSession = secondSess,
                        finalStatus = finalStat,
                        authenticationMethod = "CRYPTO_BIOMETRIC",
                        presentCount = presentCount,
                        absentCount = (totalCount - presentCount).coerceAtLeast(0)
                    )

                    latestSuccessResult = displayResult
                    _markState.value = MarkAttendanceUiState.Success(espResponse, displayResult)
                    onAttendanceRecordConfirmed(displayResult)
                    refreshSession()
                    loadStudentHistory(regNo)
                }.onFailure { err ->
                    // Requirement 7: If the attendance request times out and the result is uncertain,
                    // verify the record with the ESP32/backend before showing success or requesting disconnection.
                    val isTimeout = err is java.net.SocketTimeoutException ||
                        err.message?.contains("timed out", ignoreCase = true) == true

                    if (isTimeout) {
                        try {
                            val verifyCheck = repository.fetchCurrentSession(
                                classId = "class-ece-c",
                                period = period,
                                studentId = regNo
                            )
                            val isConfirmed = verifyCheck.getOrNull()?.let { sess ->
                                (sess.studentFirstSession == "VERIFIED" ||
                                 sess.studentSecondSession == "VERIFIED" ||
                                 sess.studentFinalStatus == "PRESENT" ||
                                 sess.studentFinalStatus == "LATE")
                            } ?: false

                            if (isConfirmed) {
                                val confirmedSession = verifyCheck.getOrNull()
                                val recoveredResult = MarkAttendanceResult(
                                    recordId = "att-$regNo-verified-p$period",
                                    studentCode = regNo,
                                    studentName = _studentName.value,
                                    subjectName = confirmedSession?.session?.subject_name ?: activeSubjectName ?: "Class Session",
                                    subjectCode = activeSubjectCode ?: "--",
                                    period = period,
                                    date = confirmedSession?.today ?: SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()),
                                    timestamp = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date()),
                                    status = confirmedSession?.studentFinalStatus ?: "PRESENT",
                                    firstSession = confirmedSession?.studentFirstSession ?: "VERIFIED",
                                    secondSession = confirmedSession?.studentSecondSession ?: "NOT_VERIFIED",
                                    finalStatus = confirmedSession?.studentFinalStatus ?: "PRESENT",
                                    authenticationMethod = "CRYPTO_BIOMETRIC",
                                    presentCount = 1,
                                    absentCount = 0
                                )
                                latestSuccessResult = recoveredResult
                                _firstSessionStatus.value = recoveredResult.firstSession
                                _secondSessionStatus.value = recoveredResult.secondSession
                                _finalAttendanceStatus.value = recoveredResult.finalStatus
                                _markState.value = MarkAttendanceUiState.Success(
                                    Esp32AttendanceResponse(success = true, message = "Attendance verified after timeout recovery"),
                                    recoveredResult
                                )
                                onAttendanceRecordConfirmed(recoveredResult)
                                refreshSession()
                                loadStudentHistory(regNo)
                                return@launch
                            }
                        } catch (eCheck: Exception) {
                            // Verification check also failed or record not present
                        }
                    }

                    _markState.value = MarkAttendanceUiState.Error(
                        err.message ?: "Cryptographic attendance verification failed."
                    )
                }
            } catch (e: Exception) {
                _markState.value = MarkAttendanceUiState.Error(
                    e.message ?: "Failed to sign attendance challenge with hardware key."
                )
            }
        }
    }

    /**
     * Requirement 6: Trigger the Wi-Fi disconnect prompt only once per confirmed attendance action.
     */
    fun onAttendanceRecordConfirmed(result: MarkAttendanceResult) {
        val uniqueKey = "${result.studentCode}_${result.date}_${result.period}_${result.firstSession}_${result.secondSession}"
        if (lastPromptedAttendanceKey != uniqueKey) {
            lastPromptedAttendanceKey = uniqueKey
            _showWifiDisconnectDialog.value = true
        }
    }

    fun dismissWifiDisconnectDialog() {
        _showWifiDisconnectDialog.value = false
    }

    fun onBiometricError(message: String) {
        _markState.value = MarkAttendanceUiState.Error(message)
    }

    fun resetMarkState() {
        _markState.value = MarkAttendanceUiState.Idle
    }

    fun loadStudentHistory(studentId: String = _studentId.value) {
        val targetId = studentId.ifBlank { _studentId.value }
        if (targetId.isBlank()) return
        viewModelScope.launch {
            val result = repository.refreshHistory(targetId)
            result.onSuccess { data ->
                _historyData.value = data
            }
        }
    }
}
