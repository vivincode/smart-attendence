package com.smartattendance.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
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
import com.smartattendance.app.ui.theme.*
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import com.smartattendance.app.ui.viewmodels.MarkAttendanceUiState

/**
 * Two-Stage Cryptographic Classroom Attendance Verification Screen.
 * Hardware-backed ECDSA signature challenge-response authentication.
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

    // Collect BiometricPrompt results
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
                    errorMessage = "No biometric enrolled on this phone. Please enroll a fingerprint in Android Settings."
                    attendanceViewModel.resetMarkState()
                }
                is BiometricResult.HardwareUnavailable -> {
                    errorMessage = "Biometric sensor is currently unavailable on this device."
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
                Surface(
                    color = PrimaryBlueContainer,
                    shape = CircleShape,
                    modifier = Modifier.size(48.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Default.Security,
                            contentDescription = null,
                            tint = PrimaryBlue,
                            modifier = Modifier.size(24.dp)
                        )
                    }
                }
            },
            title = {
                Text(
                    text = "Register Device Key",
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    textAlign = TextAlign.Center
                )
            },
            text = {
                Text(
                    text = "Link this device to your student account using hardware-backed Android Keystore cryptography. Only your public key is sent to the classroom gateway.",
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurface
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        attendanceViewModel.registerCurrentDevice(context, currentStudentId) { ok, msg ->
                            if (!ok) errorMessage = msg else errorMessage = null
                        }
                    },
                    enabled = !isRegisteringDevice,
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = PrimaryBlue)
                ) {
                    Text(if (isRegisteringDevice) "Registering..." else "Register Device", fontWeight = FontWeight.SemiBold)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { attendanceViewModel.dismissRegisterDevicePrompt() },
                    enabled = !isRegisteringDevice
                ) {
                    Text("Cancel")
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
        "FIRST" -> "1st Session (First 5m)"
        "SECOND" -> "2nd Session (Last 5m)"
        else -> "1st Session (First 5m)"
    }

    val isBusy = markState is MarkAttendanceUiState.Submitting ||
        markState is MarkAttendanceUiState.RequestingChallenge

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "Verify Attendance",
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
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(scrollState)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Authoritative Classroom Clock Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                shape = MaterialTheme.shapes.large,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(2.dp)
                    ) {
                        Text(
                            text = "AUTHORITATIVE GATEWAY TIME",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.5.sp
                        )
                        Text(
                            text = authoritativeTime,
                            color = PrimaryBlue,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "$authoritativeDate • Local Time Sync Active",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.sp
                        )
                    }

                    if (remainingSeconds > 0) {
                        Surface(
                            color = StatusWarningBg,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, StatusWarningBorder)
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Text(
                                    text = "CLOSES IN",
                                    color = StatusWarning,
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = formatTime(remainingSeconds),
                                    color = StatusWarning,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }

            // Subject / Session Summary Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                shape = MaterialTheme.shapes.large,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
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
                        "PRESENT" -> "Present (Verified)"
                        "FIRST_SESSION_VERIFIED" -> "1st Session Verified (1/2)"
                        "SECOND_SESSION_VERIFIED" -> "2nd Session Verified (1/2)"
                        "ABSENT" -> "Absent"
                        else -> "Not Marked"
                    }

                    DetailRow(label = "Student", value = "${currentStudentId.ifBlank { "--" }} • $currentStudentName")
                    DetailRow(label = "Period", value = if (activePeriod > 0) "Period $activePeriod" else "No Active Period")
                    DetailRow(label = "Subject", value = if (activePeriod > 0) subjectName else "No Active Period")
                    DetailRow(label = "Room / Venue", value = sessionData?.session?.room ?: "E4-403")
                    DetailRow(label = "Selected Window", value = windowDisplay)
                    DetailRow(
                        label = "Device Key",
                        value = when (deviceBindingState?.status) {
                            "ACTIVE" -> "ACTIVE (${deviceBindingState?.securityLevel ?: "KEYSTORE"})"
                            "REVOKED" -> "REVOKED"
                            "BOUND_TO_OTHER_DEVICE" -> "BOUND TO OTHER PHONE"
                            "KEY_INVALIDATED" -> "KEY INVALIDATED"
                            else -> "NOT REGISTERED"
                        },
                        valueColor = if (deviceBindingState?.status == "ACTIVE") StatusSuccess else StatusWarning
                    )
                    DetailRow(
                        label = "Session State",
                        value = sessionStateDisplay,
                        valueColor = if (isSessionOpen) StatusSuccess else StatusNeutral
                    )

                    HorizontalDivider(
                        color = MaterialTheme.colorScheme.outlineVariant,
                        modifier = Modifier.padding(vertical = 4.dp)
                    )

                    DetailRow(
                        label = "1st Session Status",
                        value = if (firstSessionStatus == "VERIFIED") "Verified ✓" else "Not Marked",
                        valueColor = if (firstSessionStatus == "VERIFIED") StatusSuccess else StatusNeutral
                    )
                    DetailRow(
                        label = "2nd Session Status",
                        value = if (secondSessionStatus == "VERIFIED") "Verified ✓" else "Not Marked",
                        valueColor = if (secondSessionStatus == "VERIFIED") StatusSuccess else StatusNeutral
                    )
                    DetailRow(
                        label = "Final Period Status",
                        value = readableFinal,
                        valueColor = when (finalAttendanceStatus) {
                            "PRESENT" -> StatusSuccess
                            "FIRST_SESSION_VERIFIED", "SECOND_SESSION_VERIFIED" -> StatusWarning
                            "ABSENT" -> StatusError
                            else -> MaterialTheme.colorScheme.onSurfaceVariant
                        }
                    )
                }
            }

            // Session Window Selector
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "Select Attendance Window",
                    fontSize = 12.sp,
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
                                "1st Session (Start 5m)",
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        leadingIcon = {
                            if (firstSessionStatus == "VERIFIED") {
                                Icon(Icons.Default.CheckCircle, contentDescription = null, tint = StatusSuccess, modifier = Modifier.size(16.dp))
                            }
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = PrimaryBlueContainer,
                            selectedLabelColor = PrimaryBlue
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = selectedWindow == "FIRST",
                            borderColor = MaterialTheme.colorScheme.outline,
                            selectedBorderColor = PrimaryBlue
                        ),
                        modifier = Modifier.weight(1f)
                    )

                    FilterChip(
                        selected = selectedWindow == "SECOND",
                        onClick = { attendanceViewModel.selectSessionWindow("SECOND") },
                        label = {
                            Text(
                                "2nd Session (End 5m)",
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        },
                        leadingIcon = {
                            if (secondSessionStatus == "VERIFIED") {
                                Icon(Icons.Default.CheckCircle, contentDescription = null, tint = StatusSuccess, modifier = Modifier.size(16.dp))
                            }
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = PrimaryBlueContainer,
                            selectedLabelColor = PrimaryBlue
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = selectedWindow == "SECOND",
                            borderColor = MaterialTheme.colorScheme.outline,
                            selectedBorderColor = PrimaryBlue
                        ),
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // Compact Professional Error / Notice Banner
            AnimatedVisibility(
                visible = errorMessage != null,
                enter = fadeIn(),
                exit = fadeOut()
            ) {
                if (errorMessage != null) {
                    Surface(
                        color = StatusErrorBg,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, StatusErrorBorder),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(
                                Icons.Default.ErrorOutline,
                                contentDescription = null,
                                tint = StatusError,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = errorMessage!!,
                                color = StatusError,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                lineHeight = 16.sp,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(4.dp))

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
                                    description = "Authenticate with biometric sensor to cryptographically sign attendance challenge."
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
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = PrimaryBlue,
                    contentColor = Color.White
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                when (markState) {
                    is MarkAttendanceUiState.RequestingChallenge -> {
                        CircularProgressIndicator(
                            color = Color.White,
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text("Requesting Challenge...", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    }
                    is MarkAttendanceUiState.Submitting -> {
                        CircularProgressIndicator(
                            color = Color.White,
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Text("Verifying Signature...", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                    }
                    else -> {
                        Icon(Icons.Default.Fingerprint, contentDescription = null, modifier = Modifier.size(20.dp))
                        Spacer(modifier = Modifier.width(10.dp))
                        Text(
                            text = "Verify Attendance",
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            letterSpacing = 0.3.sp
                        )
                    }
                }
            }

            Text(
                text = "Signs a single-use server challenge using your hardware-backed Android Keystore EC P-256 private key unlocked via BiometricPrompt.",
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                lineHeight = 15.sp,
                modifier = Modifier.padding(horizontal = 8.dp)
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
            fontSize = 12.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = value,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (valueColor != Color.Unspecified) valueColor else MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f)
        )
    }
}
