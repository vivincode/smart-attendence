package com.smartattendance.app.ui.screens

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.biometric.BiometricAvailability
import com.smartattendance.app.biometric.BiometricPromptManager
import com.smartattendance.app.biometric.BiometricResult
import com.smartattendance.app.data.remote.AttendanceChallengeResponse
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.SkyPrimary
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import com.smartattendance.app.ui.viewmodels.MarkAttendanceUiState

/**
 * Two-Stage Cryptographic Classroom Attendance Verification Screen.
 * Flow:
 * 1. Ensures device has an active Android Keystore key pair bound to the student account.
 * 2. Requests a short-lived, single-use challenge from POST /api/attendance/challenge.
 * 3. Launches BiometricPrompt with CryptoObject(signature) to unlock the hardware private key.
 * 4. Signs canonical payload: SMART_ATTENDANCE_V1|<challengeId>|<studentRegisterNo>|<deviceBindingId>|<period>|<session>|<timestamp>
 * 5. Submits signature to POST /api/attendance/verify.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MarkAttendanceScreen(
    attendanceViewModel: AttendanceViewModel,
    biometricPromptManager: BiometricPromptManager,
    onNavigateBack: () -> Unit,
    onAttendanceSuccess: (String, Int, String, String) -> Unit
) {
    val context = LocalContext.current

    val markState by attendanceViewModel.markState.collectAsState()
    val sessionData by attendanceViewModel.currentSession.collectAsState()
    val currentStudentId by attendanceViewModel.studentId.collectAsState()
    val currentStudentName by attendanceViewModel.studentName.collectAsState()
    val selectedWindow by attendanceViewModel.selectedSessionWindow.collectAsState()
    val firstSessionStatus by attendanceViewModel.firstSessionStatus.collectAsState()
    val secondSessionStatus by attendanceViewModel.secondSessionStatus.collectAsState()
    val finalAttendanceStatus by attendanceViewModel.finalAttendanceStatus.collectAsState()

    val deviceBindingState by attendanceViewModel.deviceBindingState.collectAsState()
    val showRegisterPrompt by attendanceViewModel.showRegisterDevicePrompt.collectAsState()
    val isRegisteringDevice by attendanceViewModel.isRegisteringDevice.collectAsState()

    val authoritativeTime by attendanceViewModel.authoritativeTime.collectAsState()
    val authoritativeDate by attendanceViewModel.authoritativeDate.collectAsState()
    val remainingSeconds by attendanceViewModel.remainingCountdown.collectAsState()

    val activePeriod = sessionData?.periodNumber ?: 0
    val subjectName = sessionData?.session?.subject_name ?: "No Active Subject"
    val subjectCode = sessionData?.session?.subject_code

    var errorMessage by remember { mutableStateOf<String?>(null) }
    var pendingChallenge by remember { mutableStateOf<AttendanceChallengeResponse?>(null) }
    val scrollState = rememberScrollState()

    LaunchedEffect(currentStudentId) {
        if (currentStudentId.isNotBlank()) {
            attendanceViewModel.syncDeviceBindingStatus(context, currentStudentId)
        }
    }

    // Collect BiometricPrompt results (CryptoObject signature unlock)
    LaunchedEffect(biometricPromptManager) {
        biometricPromptManager.promptResults.collect { result ->
            when (result) {
                is BiometricResult.CryptoAuthenticationSuccess -> {
                    val challenge = pendingChallenge
                    if (challenge != null) {
                        errorMessage = null
                        attendanceViewModel.completeCryptoAttendanceVerification(
                            unlockedSignature = result.signature,
                            challenge = challenge,
                            subjectCode = subjectCode
                        )
                    } else {
                        errorMessage = "Attendance challenge expired or missing. Please tap Verify Attendance again."
                        attendanceViewModel.resetMarkState()
                    }
                }
                is BiometricResult.AuthenticationSuccess -> {
                    errorMessage = "Hardware signature object missing. Please try verifying again."
                    attendanceViewModel.resetMarkState()
                }
                is BiometricResult.AuthenticationFailed -> {
                    errorMessage = "Biometric verification failed. Attendance was not marked."
                    attendanceViewModel.resetMarkState()
                }
                is BiometricResult.AuthenticationCancelled -> {
                    errorMessage = "Verification cancelled."
                    attendanceViewModel.resetMarkState()
                }
                is BiometricResult.AuthenticationError -> {
                    errorMessage = result.error
                    attendanceViewModel.resetMarkState()
                }
                is BiometricResult.AuthenticationNotSet -> {
                    errorMessage = "No biometric enrolled on this device. Please enroll a fingerprint or biometric in Android Settings."
                    attendanceViewModel.resetMarkState()
                }
                is BiometricResult.HardwareUnavailable -> {
                    errorMessage = "Biometric hardware is currently unavailable on this device."
                    attendanceViewModel.resetMarkState()
                }
                is BiometricResult.FeatureUnavailable -> {
                    errorMessage = "This device does not support biometric authentication."
                    attendanceViewModel.resetMarkState()
                }
            }
        }
    }

    LaunchedEffect(markState) {
        if (markState is MarkAttendanceUiState.Success) {
            val res = (markState as MarkAttendanceUiState.Success).result
            onAttendanceSuccess(res.subjectName, res.period, res.timestamp, res.authenticationMethod)
            attendanceViewModel.resetMarkState()
        } else if (markState is MarkAttendanceUiState.Error) {
            errorMessage = (markState as MarkAttendanceUiState.Error).message
        }
    }

    if (showRegisterPrompt) {
        AlertDialog(
            onDismissRequest = { attendanceViewModel.dismissRegisterDevicePrompt() },
            icon = {
                Icon(
                    imageVector = Icons.Default.Security,
                    contentDescription = null,
                    tint = SkyPrimary,
                    modifier = Modifier.size(32.dp)
                )
            },
            title = {
                Text(
                    text = "Register this device for attendance?",
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp
                )
            },
            text = {
                Text(
                    text = "This device will be securely linked to your student account. Attendance can only be marked from this registered device.",
                    fontSize = 13.sp
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        attendanceViewModel.registerCurrentDevice(context, currentStudentId) { ok, msg ->
                            if (!ok) errorMessage = msg else errorMessage = null
                        }
                    },
                    enabled = !isRegisteringDevice
                ) {
                    Text(if (isRegisteringDevice) "REGISTERING..." else "REGISTER DEVICE", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { attendanceViewModel.dismissRegisterDevicePrompt() },
                    enabled = !isRegisteringDevice
                ) {
                    Text("CANCEL")
                }
            }
        )
    }

    val formatTime = { sec: Int ->
        val m = sec / 60
        val s = sec % 60
        "%02d:%02d".format(m, s)
    }

    val windowDisplay = when (selectedWindow) {
        "FIRST" -> "First Session (First 5 Minutes)"
        "SECOND" -> "Second Session (Last 5 Minutes)"
        else -> "First Session (First 5 Minutes)"
    }

    val isBusy = markState is MarkAttendanceUiState.Submitting ||
        markState is MarkAttendanceUiState.RequestingChallenge

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        "Verify Attendance",
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = {
                        attendanceViewModel.refreshSession()
                        attendanceViewModel.syncDeviceBindingStatus(context, currentStudentId)
                    }) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh")
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(scrollState)
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Authoritative Classroom Clock Banner
            Card(
                colors = CardDefaults.cardColors(containerColor = Color(0xFF0F172A)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "AUTHORITATIVE CLASSROOM TIME",
                            color = Color(0xFF94A3B8),
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.5.sp
                        )
                        Text(
                            text = authoritativeTime,
                            color = Color(0xFF38BDF8),
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Black
                        )
                        Text(
                            text = "$authoritativeDate • Live Sync Active",
                            color = Color(0xFF94A3B8),
                            fontSize = 11.sp
                        )
                    }

                    if (remainingSeconds > 0) {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = Color(0x33F59E0B)),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.border(1.dp, Color(0x66F59E0B), RoundedCornerShape(10.dp))
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Text(
                                    text = "CLOSES IN",
                                    color = Color(0xFFFBBF24),
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = formatTime(remainingSeconds),
                                    color = Color(0xFFFBBF24),
                                    fontSize = 16.sp,
                                    fontWeight = FontWeight.Black
                                )
                            }
                        }
                    }
                }
            }

            // Subject / Session Summary Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    val isSessionOpen = sessionData?.status == "ACTIVE" ||
                        sessionData?.firstSessionOpen == true ||
                        sessionData?.secondSessionOpen == true
                    val sessionStateDisplay = if (isSessionOpen) {
                        "ACTIVE (${sessionData?.activeWindow ?: "OPEN"})"
                    } else {
                        "${sessionData?.status ?: "NOT_STARTED"} (CLOSED)"
                    }
                    val readableFinal = when (finalAttendanceStatus) {
                        "PRESENT" -> "PRESENT ✓"
                        "FIRST_SESSION_VERIFIED" -> "1st Session Verified (1/2)"
                        "SECOND_SESSION_VERIFIED" -> "2nd Session Verified (1/2)"
                        "ABSENT" -> "ABSENT"
                        else -> "NOT MARKED"
                    }

                    DetailRow(label = "Student", value = "${currentStudentId.ifBlank { "--" }} • $currentStudentName")
                    DetailRow(label = "Period", value = if (activePeriod > 0) "Period $activePeriod" else "No Active Period")
                    DetailRow(label = "Subject", value = if (activePeriod > 0) subjectName else "No Active Period")
                    DetailRow(label = "Room", value = sessionData?.session?.room ?: "E4-403")
                    DetailRow(label = "Attendance Window", value = windowDisplay)
                    DetailRow(
                        label = "Device Binding",
                        value = when (deviceBindingState?.status) {
                            "ACTIVE" -> "ACTIVE (${deviceBindingState?.securityLevel ?: "KEYSTORE"} EC P-256)"
                            "REVOKED" -> "REVOKED"
                            "BOUND_TO_OTHER_DEVICE" -> "BOUND TO OTHER PHONE"
                            "KEY_INVALIDATED" -> "KEY INVALIDATED"
                            else -> "NOT REGISTERED"
                        },
                        valueColor = if (deviceBindingState?.status == "ACTIVE") EmeraldAccent else Color(0xFFD97706)
                    )
                    DetailRow(
                        label = "Session State",
                        value = sessionStateDisplay,
                        valueColor = if (isSessionOpen) EmeraldAccent else MaterialTheme.colorScheme.error
                    )
                    HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                    DetailRow(
                        label = "First Session Status",
                        value = if (firstSessionStatus == "VERIFIED") "VERIFIED ✓" else "NOT MARKED",
                        valueColor = if (firstSessionStatus == "VERIFIED") EmeraldAccent else Color(0xFFD97706)
                    )
                    DetailRow(
                        label = "Second Session Status",
                        value = if (secondSessionStatus == "VERIFIED") "VERIFIED ✓" else "NOT MARKED",
                        valueColor = if (secondSessionStatus == "VERIFIED") EmeraldAccent else Color(0xFFD97706)
                    )
                    DetailRow(
                        label = "Current Status",
                        value = readableFinal,
                        valueColor = when (finalAttendanceStatus) {
                            "PRESENT" -> EmeraldAccent
                            "FIRST_SESSION_VERIFIED", "SECOND_SESSION_VERIFIED" -> Color(0xFFD97706)
                            else -> MaterialTheme.colorScheme.outline
                        }
                    )
                }
            }

            // Session Window Selector (First Session vs Second Session)
            Text(
                text = "Select Attendance Window",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                FilterChip(
                    selected = selectedWindow == "FIRST",
                    onClick = { attendanceViewModel.selectSessionWindow("FIRST") },
                    label = {
                        Text(
                            "1st Session (First 5m)",
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    leadingIcon = {
                        if (firstSessionStatus == "VERIFIED") {
                            Icon(Icons.Default.CheckCircle, contentDescription = null, tint = EmeraldAccent, modifier = Modifier.size(16.dp))
                        }
                    },
                    modifier = Modifier.weight(1f)
                )
                FilterChip(
                    selected = selectedWindow == "SECOND",
                    onClick = { attendanceViewModel.selectSessionWindow("SECOND") },
                    label = {
                        Text(
                            "2nd Session (Last 5m)",
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    leadingIcon = {
                        if (secondSessionStatus == "VERIFIED") {
                            Icon(Icons.Default.CheckCircle, contentDescription = null, tint = EmeraldAccent, modifier = Modifier.size(16.dp))
                        }
                    },
                    modifier = Modifier.weight(1f)
                )
            }

            // Error / Status Banner
            if (errorMessage != null) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                Icons.Default.Warning,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Verification Notice",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onErrorContainer
                            )
                        }
                        Text(
                            text = errorMessage!!,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // Cryptographic Biometric Verification Button
            Button(
                onClick = {
                    errorMessage = null
                    when (val availability = biometricPromptManager.canAuthenticate()) {
                        is BiometricAvailability.Available -> {
                            attendanceViewModel.initiateCryptoAttendanceVerification(
                                context = context,
                                targetStudentId = currentStudentId,
                                period = if (activePeriod > 0) activePeriod else 1,
                                sessionWindow = selectedWindow
                            ) { signature, challenge ->
                                pendingChallenge = challenge
                                biometricPromptManager.showCryptoBiometricPrompt(
                                    signature = signature,
                                    title = "Verify Attendance",
                                    subtitle = "Period ${challenge.period ?: activePeriod} • $subjectName",
                                    description = "Authenticate with biometric to cryptographically sign attendance challenge."
                                )
                            }
                        }
                        is BiometricAvailability.NoBiometricEnrolled -> {
                            errorMessage = availability.message
                        }
                        is BiometricAvailability.NoHardware -> {
                            errorMessage = availability.message
                        }
                        is BiometricAvailability.Unavailable -> {
                            errorMessage = availability.message
                        }
                    }
                },
                enabled = !isBusy,
                shape = RoundedCornerShape(14.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0284C7)),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(56.dp)
            ) {
                when (markState) {
                    is MarkAttendanceUiState.RequestingChallenge -> {
                        CircularProgressIndicator(
                            color = Color.White,
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text("REQUESTING CHALLENGE...", fontWeight = FontWeight.Black, fontSize = 14.sp)
                    }
                    is MarkAttendanceUiState.Submitting -> {
                        CircularProgressIndicator(
                            color = Color.White,
                            modifier = Modifier.size(20.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text("VERIFYING SIGNATURE...", fontWeight = FontWeight.Black, fontSize = 14.sp)
                    }
                    else -> {
                        Icon(Icons.Default.Fingerprint, contentDescription = null, modifier = Modifier.size(22.dp))
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = "VERIFY ATTENDANCE",
                            fontWeight = FontWeight.Black,
                            fontSize = 15.sp,
                            letterSpacing = 0.5.sp
                        )
                    }
                }
            }

            Text(
                text = "Signs a single-use server challenge using your hardware-backed Android Keystore EC P-256 private key unlocked via BiometricPrompt.",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.outline,
                textAlign = TextAlign.Center
            )
        }
    }
}

@Composable
private fun DetailRow(
    label: String,
    value: String,
    valueColor: Color = Color.Unspecified
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            fontSize = 13.sp,
            color = MaterialTheme.colorScheme.outline
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            color = if (valueColor != Color.Unspecified) valueColor else MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f)
        )
    }
}
