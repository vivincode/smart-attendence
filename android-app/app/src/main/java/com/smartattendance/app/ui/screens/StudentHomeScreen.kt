package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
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
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.SkyPrimary
import com.smartattendance.app.ui.theme.SkyPrimaryDark
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import com.smartattendance.app.ui.viewmodels.AuthViewModel
import com.smartattendance.app.ui.viewmodels.NetworkStatus

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StudentHomeScreen(
    authViewModel: AuthViewModel,
    attendanceViewModel: AttendanceViewModel,
    onNavigateToMarkAttendance: () -> Unit,
    onNavigateToTimetable: () -> Unit,
    onNavigateToHistory: () -> Unit,
    onNavigateToAnalytics: () -> Unit,
    onNavigateToProfile: () -> Unit,
    onNavigateToSettings: () -> Unit
) {
    val context = LocalContext.current
    val profile by authViewModel.cachedProfile.collectAsState(initial = null)
    val currentSession by attendanceViewModel.currentSession.collectAsState()
    val networkStatus by attendanceViewModel.networkStatus.collectAsState()
    val authoritativeTime by attendanceViewModel.authoritativeTime.collectAsState()
    val authoritativeDate by attendanceViewModel.authoritativeDate.collectAsState()
    val remainingSeconds by attendanceViewModel.remainingCountdown.collectAsState()
    val firstSessionStatus by attendanceViewModel.firstSessionStatus.collectAsState()
    val secondSessionStatus by attendanceViewModel.secondSessionStatus.collectAsState()
    val finalAttendanceStatus by attendanceViewModel.finalAttendanceStatus.collectAsState()

    val deviceBindingState by attendanceViewModel.deviceBindingState.collectAsState()
    val showRegisterPrompt by attendanceViewModel.showRegisterDevicePrompt.collectAsState()
    val isRegisteringDevice by attendanceViewModel.isRegisteringDevice.collectAsState()
    val deviceStatusMessage by attendanceViewModel.deviceStatusMessage.collectAsState()

    var registrationFeedback by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(profile?.studentId) {
        val regNo = profile?.studentId
        if (!regNo.isNullOrBlank()) {
            attendanceViewModel.syncDeviceBindingStatus(context, regNo)
        }
    }

    val isSessionActive = currentSession?.status == "ACTIVE" ||
        currentSession?.firstSessionOpen == true ||
        currentSession?.secondSessionOpen == true

    val activeWindowLabel = when {
        currentSession?.isBreak == true -> "BREAK / LUNCH"
        !isSessionActive -> "SESSION CLOSED"
        currentSession?.activeWindow == "FIRST" || (currentSession?.firstSessionOpen == true && currentSession?.secondSessionOpen != true) -> "1ST SESSION OPEN"
        currentSession?.activeWindow == "SECOND" || (currentSession?.secondSessionOpen == true && currentSession?.firstSessionOpen != true) -> "2ND SESSION OPEN"
        currentSession?.activeWindow == "BOTH" -> "BOTH SESSIONS OPEN"
        else -> "SESSION OPEN"
    }

    val currentPeriodNum = currentSession?.periodNumber ?: 0
    val currentPeriodText = when {
        currentSession?.isBreak == true -> "Break / Lunch"
        currentPeriodNum > 0 -> "Period $currentPeriodNum"
        else -> "No Active Period"
    }
    val subjectText = when {
        currentSession?.isBreak == true -> "Scheduled Break"
        currentPeriodNum > 0 -> currentSession?.session?.subject_name ?: "No Active Subject"
        else -> "No Active Period"
    }
    val teacherText = if (currentPeriodNum > 0) (currentSession?.session?.teacher_name ?: "--") else "--"
    val roomText = currentSession?.session?.room?.takeIf { it.isNotBlank() } ?: "E4-403"

    val readableFinalStatus = when (finalAttendanceStatus) {
        "PRESENT" -> "Present (Verified)"
        "FIRST_SESSION_VERIFIED" -> "1st Session Verified (1/2)"
        "SECOND_SESSION_VERIFIED" -> "2nd Session Verified (1/2)"
        "ABSENT" -> "Absent"
        else -> "Not Marked Yet"
    }

    val compactFinalBadge = when (finalAttendanceStatus) {
        "PRESENT" -> "PRESENT ✓"
        "FIRST_SESSION_VERIFIED", "SECOND_SESSION_VERIFIED" -> "1/2 VERIFIED"
        "ABSENT" -> "ABSENT"
        else -> "NOT MARKED"
    }

    // Device Registration Confirmation Dialog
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
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "This device will be securely linked to your student account. Attendance can only be marked from this registered device.",
                        fontSize = 13.sp
                    )
                    Text(
                        text = "A hardware-backed asymmetric key pair (EC P-256) will be generated inside Android Keystore. Only the public key is sent to the classroom server.",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.outline
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        attendanceViewModel.registerCurrentDevice(context, profile?.studentId) { _, msg ->
                            registrationFeedback = msg
                        }
                    },
                    enabled = !isRegisteringDevice
                ) {
                    if (isRegisteringDevice) {
                        CircularProgressIndicator(
                            color = Color.White,
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("REGISTERING...")
                    } else {
                        Text("REGISTER DEVICE", fontWeight = FontWeight.Bold)
                    }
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

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = profile?.name ?: "Student",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "Class: ${profile?.className ?: "ECE-C"} • Reg No: ${profile?.studentId ?: "--"}",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                },
                actions = {
                    IconButton(onClick = {
                        attendanceViewModel.refreshSession()
                        attendanceViewModel.syncDeviceBindingStatus(context, profile?.studentId)
                    }) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh Session")
                    }
                    IconButton(onClick = onNavigateToSettings) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface
                )
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            contentPadding = PaddingValues(bottom = 24.dp)
        ) {
            item {
                Spacer(modifier = Modifier.height(4.dp))
                // Network Status & Current Time/Date Banner
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = when (networkStatus) {
                            NetworkStatus.LOCAL_NETWORK -> Color(0xFFD1FAE5)
                            NetworkStatus.ONLINE -> Color(0xFFDBEAFE)
                            NetworkStatus.OFFLINE -> Color(0xFFFFE4E6)
                        }
                    ),
                    shape = MaterialTheme.shapes.small
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(
                                imageVector = if (networkStatus != NetworkStatus.OFFLINE) Icons.Default.Wifi else Icons.Default.WifiOff,
                                contentDescription = null,
                                tint = when (networkStatus) {
                                    NetworkStatus.LOCAL_NETWORK -> Color(0xFF047857)
                                    NetworkStatus.ONLINE -> Color(0xFF1D4ED8)
                                    NetworkStatus.OFFLINE -> Color(0xFFBE123C)
                                },
                                modifier = Modifier.size(16.dp)
                            )
                            Text(
                                text = when (networkStatus) {
                                    NetworkStatus.LOCAL_NETWORK -> "CLASSROOM NETWORK CONNECTED"
                                    NetworkStatus.ONLINE -> "ESP32 ONLINE"
                                    NetworkStatus.OFFLINE -> "OUTSIDE CLASSROOM NETWORK"
                                },
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                color = when (networkStatus) {
                                    NetworkStatus.LOCAL_NETWORK -> Color(0xFF065F46)
                                    NetworkStatus.ONLINE -> Color(0xFF1E40AF)
                                    NetworkStatus.OFFLINE -> Color(0xFF9F1239)
                                }
                            )
                        }
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            text = "$authoritativeDate • $authoritativeTime",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Black,
                            color = Color(0xFF0F172A)
                        )
                    }
                }
            }

            // Cryptographic Device Binding Status Banner
            item {
                val bindStatus = deviceBindingState?.status ?: "NOT_REGISTERED"
                val isBoundActive = bindStatus == "ACTIVE"
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = if (isBoundActive) Color(0xFFECFDF5) else Color(0xFFFFFBEB)
                    ),
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Icon(
                                    imageVector = if (isBoundActive) Icons.Default.VerifiedUser else Icons.Default.PhonelinkLock,
                                    contentDescription = null,
                                    tint = if (isBoundActive) Color(0xFF047857) else Color(0xFFB45309),
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    text = when (bindStatus) {
                                        "ACTIVE" -> "DEVICE BOUND (${deviceBindingState?.securityLevel ?: "KEYSTORE"} EC P-256)"
                                        "REVOKED" -> "DEVICE REVOKED BY ADMIN"
                                        "BOUND_TO_OTHER_DEVICE" -> "BOUND TO ANOTHER PHONE"
                                        "KEY_INVALIDATED" -> "BIOMETRIC KEY INVALIDATED"
                                        else -> "DEVICE NOT REGISTERED"
                                    },
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = if (isBoundActive) Color(0xFF065F46) else Color(0xFF92400E)
                                )
                            }
                            if (bindStatus == "NOT_REGISTERED" || bindStatus == "REVOKED") {
                                TextButton(
                                    onClick = { attendanceViewModel.promptDeviceRegistration() },
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                                ) {
                                    Text(
                                        text = "REGISTER",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Black,
                                        color = SkyPrimaryDark
                                    )
                                }
                            }
                        }

                        val bannerDetail = registrationFeedback ?: deviceStatusMessage ?: when (bindStatus) {
                            "ACTIVE" -> "Device ID: ${deviceBindingState?.deviceBindingId?.take(18) ?: "--"} • Model: ${deviceBindingState?.deviceModel ?: "--"}"
                            "BOUND_TO_OTHER_DEVICE" -> "Attendance can only be marked from your registered phone. Contact Admin to revoke old device."
                            "KEY_INVALIDATED" -> "Your biometric/device security configuration has changed. Please ask Admin to revoke and re-register this device."
                            else -> "Register this device once to enable hardware-signed biometric attendance."
                        }
                        Text(
                            text = bannerDetail,
                            fontSize = 11.sp,
                            color = if (isBoundActive) Color(0xFF047857) else Color(0xFF92400E)
                        )
                    }
                }
            }

            // Current Class & Two-Stage Attendance Status Card
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = SkyPrimary),
                    shape = MaterialTheme.shapes.extraLarge,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "CURRENT CLASS SESSION",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = Color.White.copy(alpha = 0.85f),
                                letterSpacing = 0.8.sp
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                if (currentSession?.isManualOverride == true) {
                                    Surface(
                                        color = Color(0xFF7C3AED),
                                        shape = MaterialTheme.shapes.small
                                    ) {
                                        Text(
                                            text = "TEMP WINDOW",
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = Color.White,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                                Surface(
                                    color = if (isSessionActive) EmeraldAccent else Color.White.copy(alpha = 0.25f),
                                    shape = MaterialTheme.shapes.small
                                ) {
                                    Text(
                                        text = activeWindowLabel,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                    )
                                }
                            }
                        }

                        Surface(
                            color = Color.Black.copy(alpha = 0.18f),
                            shape = MaterialTheme.shapes.medium,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                HomeInfoRow(label = "Current Time", value = authoritativeTime)
                                HomeInfoRow(label = "Current Date", value = authoritativeDate)
                                HomeInfoRow(label = "Current Period", value = currentPeriodText)
                                HomeInfoRow(label = "Subject", value = subjectText)
                                HomeInfoRow(label = "Teacher", value = teacherText)
                                HomeInfoRow(label = "Room", value = roomText)
                                HomeInfoRow(label = "Attendance Status", value = readableFinalStatus)
                            }
                        }

                        if (remainingSeconds > 0) {
                            Text(
                                text = "Active Window Closes in %02d:%02d".format(remainingSeconds / 60, remainingSeconds % 60),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFFFDE047)
                            )
                        }

                        Surface(
                            color = Color.Black.copy(alpha = 0.22f),
                            shape = MaterialTheme.shapes.medium,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "1st Session (5m)",
                                        fontSize = 10.sp,
                                        color = Color.White.copy(alpha = 0.75f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = if (firstSessionStatus == "VERIFIED") "VERIFIED ✓" else "NOT MARKED",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (firstSessionStatus == "VERIFIED") Color(0xFF4ADE80) else Color(0xFFFDE047),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Column(modifier = Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text(
                                        text = "2nd Session (5m)",
                                        fontSize = 10.sp,
                                        color = Color.White.copy(alpha = 0.75f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = if (secondSessionStatus == "VERIFIED") "VERIFIED ✓" else "NOT MARKED",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (secondSessionStatus == "VERIFIED") Color(0xFF4ADE80) else Color(0xFFFDE047),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                                Column(modifier = Modifier.weight(1f), horizontalAlignment = Alignment.End) {
                                    Text(
                                        text = "Final Status",
                                        fontSize = 10.sp,
                                        color = Color.White.copy(alpha = 0.75f),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = compactFinalBadge,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Black,
                                        color = when (finalAttendanceStatus) {
                                            "PRESENT" -> Color(0xFF4ADE80)
                                            "FIRST_SESSION_VERIFIED", "SECOND_SESSION_VERIFIED" -> Color(0xFFFDE047)
                                            else -> Color.White.copy(alpha = 0.9f)
                                        },
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }

                        if (isSessionActive) {
                            Button(
                                onClick = onNavigateToMarkAttendance,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color.White,
                                    contentColor = SkyPrimaryDark
                                ),
                                shape = MaterialTheme.shapes.large,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                            ) {
                                Icon(Icons.Default.Fingerprint, contentDescription = null, modifier = Modifier.size(20.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = "VERIFY ATTENDANCE",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp
                                )
                            }
                        } else {
                            Surface(
                                color = Color.White.copy(alpha = 0.15f),
                                shape = MaterialTheme.shapes.medium,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(
                                    modifier = Modifier.padding(12.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(
                                        text = "Attendance is currently closed.",
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        textAlign = TextAlign.Center
                                    )
                                    OutlinedButton(
                                        onClick = onNavigateToMarkAttendance,
                                        colors = ButtonDefaults.outlinedButtonColors(contentColor = Color.White),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Icon(Icons.Default.Fingerprint, contentDescription = null, modifier = Modifier.size(18.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("VIEW SESSION STATUS", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item {
                Text(
                    text = "Quick Access",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onBackground
                )
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Card(
                        onClick = onNavigateToTimetable,
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Default.CalendarToday, contentDescription = null, tint = SkyPrimary)
                            Text("Timetable", fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("P1–P8 & Breaks", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }

                    Card(
                        onClick = onNavigateToAnalytics,
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Default.TrendingUp, contentDescription = null, tint = EmeraldAccent)
                            Text("Analytics & 75%", fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("Shortage Calculator", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Card(
                        onClick = onNavigateToHistory,
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Default.History, contentDescription = null, tint = SkyPrimary)
                            Text("History", fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("Session logs", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }

                    Card(
                        onClick = onNavigateToProfile,
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(Icons.Default.Person, contentDescription = null, tint = SkyPrimary)
                            Text("Profile", fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("Student & Device Key", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeInfoRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            fontSize = 12.sp,
            color = Color.White.copy(alpha = 0.8f)
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = value,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f)
        )
    }
}
