package com.smartattendance.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.*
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
        currentSession?.isBreak == true -> "Break / Lunch"
        !isSessionActive -> "Attendance Closed"
        currentSession?.activeWindow == "FIRST" || (currentSession?.firstSessionOpen == true && currentSession?.secondSessionOpen != true) -> "Attendance Active (1st Window)"
        currentSession?.activeWindow == "SECOND" || (currentSession?.secondSessionOpen == true && currentSession?.firstSessionOpen != true) -> "Attendance Active (2nd Window)"
        currentSession?.activeWindow == "BOTH" -> "Attendance Active (Both Windows)"
        else -> "Attendance Active"
    }

    val currentPeriodNum = currentSession?.periodNumber ?: 0
    val currentPeriodText = when {
        currentSession?.isBreak == true -> "Break Period"
        currentPeriodNum > 0 -> "Period $currentPeriodNum"
        else -> "No Active Period"
    }
    val subjectText = when {
        currentSession?.isBreak == true -> "Scheduled Break"
        currentPeriodNum > 0 -> currentSession?.session?.subject_name ?: "No Active Subject"
        else -> "No Class in Progress"
    }
    val teacherText = if (currentPeriodNum > 0) (currentSession?.session?.teacher_name ?: "--") else "--"
    val roomText = currentSession?.session?.room?.takeIf { it.isNotBlank() } ?: "E4-403"

    val readableFinalStatus = when (finalAttendanceStatus) {
        "PRESENT" -> "Present (Verified)"
        "FIRST_SESSION_VERIFIED" -> "1st Session Verified (1/2)"
        "SECOND_SESSION_VERIFIED" -> "2nd Session Verified (1/2)"
        "ABSENT" -> "Absent"
        else -> "Not Marked"
    }

    // Device Registration Dialog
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
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Link this device to your student account using hardware-backed Android Keystore cryptography.",
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "An EC P-256 key pair is securely generated inside your phone's Keystore. Only your public key is stored on the attendance gateway.",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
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
                    enabled = !isRegisteringDevice,
                    shape = RoundedCornerShape(0.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = PrimaryBlue)
                ) {
                    if (isRegisteringDevice) {
                        CircularProgressIndicator(
                            color = Color.White,
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Registering...")
                    } else {
                        Text("Register Device", fontWeight = FontWeight.SemiBold)
                    }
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

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = profile?.name ?: "Student",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Black,
                            color = Color.White,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "CLASS: ${profile?.className ?: "ECE-C"} · REG: ${profile?.studentId ?: "--"}",
                            fontSize = 11.sp,
                            fontFamily = Mono,
                            letterSpacing = 1.sp,
                            color = BrutalCyan,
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
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = "Refresh",
                            tint = Color.White
                        )
                    }
                    IconButton(onClick = onNavigateToSettings) {
                        Icon(
                            imageVector = Icons.Default.Settings,
                            contentDescription = "Settings",
                            tint = Color.White
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = NavyDeep
                ),
                modifier = Modifier.drawBehind {
                    drawRect(BrutalCyan, topLeft = Offset(0f, size.height - 4.dp.toPx()), size = Size(size.width, 4.dp.toPx()))
                }
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            contentPadding = PaddingValues(top = 10.dp, bottom = 24.dp)
        ) {
            // Network Status & Authoritative Classroom Clock Banner
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(2.dp, MaterialTheme.colorScheme.outline),
                    elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        // Connection Pill
                        val isOnline = networkStatus != NetworkStatus.OFFLINE
                        Surface(
                            color = if (isOnline) StatusSuccessBg else StatusNeutralBg,
                            shape = RoundedCornerShape(0.dp),
                            border = BorderStroke(2.dp, if (isOnline) StatusSuccessBorder else StatusNeutralBorder)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = if (isOnline) Icons.Default.Wifi else Icons.Default.WifiOff,
                                    contentDescription = null,
                                    tint = if (isOnline) StatusSuccess else StatusNeutral,
                                    modifier = Modifier.size(14.dp)
                                )
                                Text(
                                    text = if (isOnline) "Device Connected" else "Device Offline",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (isOnline) StatusSuccess else StatusNeutral
                                )
                            }
                        }

                        // Authoritative Time & Date
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Schedule,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = "$authoritativeDate • $authoritativeTime",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }
            }

            // Cryptographic Device Binding Status Banner
            item {
                val bindStatus = deviceBindingState?.status ?: "NOT_REGISTERED"
                val isBoundActive = bindStatus == "ACTIVE"
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = if (isBoundActive) StatusSuccessBg.copy(alpha = 0.5f) else StatusWarningBg.copy(alpha = 0.6f)
                    ),
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(2.dp, if (isBoundActive) StatusSuccessBorder else StatusWarningBorder),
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
                                    tint = if (isBoundActive) StatusSuccess else StatusWarning,
                                    modifier = Modifier.size(18.dp)
                                )
                                Text(
                                    text = when (bindStatus) {
                                        "ACTIVE" -> "DEVICE KEY REGISTERED (${deviceBindingState?.securityLevel ?: "KEYSTORE"})"
                                        "REVOKED" -> "DEVICE ACCESS REVOKED"
                                        "BOUND_TO_OTHER_DEVICE" -> "BOUND TO ANOTHER PHONE"
                                        "KEY_INVALIDATED" -> "KEY INVALIDATED"
                                        else -> "DEVICE NOT REGISTERED"
                                    },
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (isBoundActive) StatusSuccess else StatusWarning
                                )
                            }
                            if (bindStatus == "NOT_REGISTERED" || bindStatus == "REVOKED") {
                                TextButton(
                                    onClick = { attendanceViewModel.promptDeviceRegistration() },
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp)
                                ) {
                                    Text(
                                        text = "Register",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = PrimaryBlue
                                    )
                                }
                            }
                        }

                        val bannerDetail = registrationFeedback ?: deviceStatusMessage ?: when (bindStatus) {
                            "ACTIVE" -> "Hardware-backed EC P-256 key active • Model: ${deviceBindingState?.deviceModel ?: "--"}"
                            "BOUND_TO_OTHER_DEVICE" -> "Attendance can only be marked from your registered phone. Contact faculty if phone changed."
                            "KEY_INVALIDATED" -> "Security key invalidated due to biometric configuration change. Please re-register."
                            else -> "Register this phone once to enable secure hardware-signed biometric attendance."
                        }
                        Text(
                            text = bannerDetail,
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            lineHeight = 15.sp
                        )
                    }
                }
            }

            // Current Class & Two-Stage Attendance Status Card
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    shape = MaterialTheme.shapes.large,
                    border = BorderStroke(2.dp, MaterialTheme.colorScheme.outline),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        // Header with Period Chip & Status Chip
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Surface(
                                color = BrutalYellow,
                                shape = RoundedCornerShape(0.dp)
                            ) {
                                Text(
                                    text = currentPeriodText.uppercase(),
                                    fontSize = 11.sp,
                                    fontFamily = Mono,
                                    letterSpacing = 1.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = Ink,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                )
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                if (currentSession?.isManualOverride == true) {
                                    Surface(
                                        color = StatusWarningBg,
                                        shape = RoundedCornerShape(0.dp),
                                        border = BorderStroke(2.dp, StatusWarningBorder)
                                    ) {
                                        Text(
                                            text = "MANUAL WINDOW",
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = StatusWarning,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp)
                                        )
                                    }
                                }
                                Surface(
                                    color = if (isSessionActive) StatusSuccessBg else StatusNeutralBg,
                                    shape = RoundedCornerShape(0.dp),
                                    border = BorderStroke(2.dp, if (isSessionActive) StatusSuccessBorder else StatusNeutralBorder)
                                ) {
                                    Text(
                                        text = activeWindowLabel,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isSessionActive) StatusSuccess else StatusNeutral,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                                    )
                                }
                            }
                        }

                        // Subject Title & Meta
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = subjectText.uppercase(),
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Black,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "Faculty: $teacherText • Room: $roomText",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }

                        // Countdown Timer Pill (if active)
                        if (remainingSeconds > 0) {
                            Surface(
                                color = StatusWarningBg,
                                shape = RoundedCornerShape(0.dp),
                                border = BorderStroke(2.dp, StatusWarningBorder),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.Timer,
                                        contentDescription = null,
                                        tint = StatusWarning,
                                        modifier = Modifier.size(16.dp)
                                    )
                                    Text(
                                        text = "Active Window Closes in %02d:%02d".format(remainingSeconds / 60, remainingSeconds % 60),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = StatusWarning
                                    )
                                }
                            }
                        }

                        // Two-Stage Attendance Status Indicators
                        Surface(
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                            shape = RoundedCornerShape(0.dp),
                            border = BorderStroke(2.dp, MaterialTheme.colorScheme.outlineVariant),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                // 1st Session
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "1st Session".uppercase(),
                                        fontSize = 10.sp,
                                        fontFamily = Mono,
                                        letterSpacing = 1.sp,
                                        maxLines = 1,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    val isV1 = firstSessionStatus == "VERIFIED"
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        modifier = Modifier.padding(top = 2.dp)
                                    ) {
                                        Icon(
                                            imageVector = if (isV1) Icons.Default.CheckCircle else Icons.Default.RadioButtonUnchecked,
                                            contentDescription = null,
                                            tint = if (isV1) StatusSuccess else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text(
                                            text = if (isV1) "Verified" else "Not Marked",
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                            softWrap = false,
                                            fontWeight = FontWeight.Bold,
                                            color = if (isV1) StatusSuccess else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }

                                VerticalDivider(
                                    modifier = Modifier
                                        .height(32.dp)
                                        .padding(horizontal = 8.dp),
                                    color = MaterialTheme.colorScheme.outlineVariant
                                )

                                // 2nd Session
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "2nd Session".uppercase(),
                                        fontSize = 10.sp,
                                        fontFamily = Mono,
                                        letterSpacing = 1.sp,
                                        maxLines = 1,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    val isV2 = secondSessionStatus == "VERIFIED"
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        modifier = Modifier.padding(top = 2.dp)
                                    ) {
                                        Icon(
                                            imageVector = if (isV2) Icons.Default.CheckCircle else Icons.Default.RadioButtonUnchecked,
                                            contentDescription = null,
                                            tint = if (isV2) StatusSuccess else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text(
                                            text = if (isV2) "Verified" else "Not Marked",
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                            softWrap = false,
                                            fontWeight = FontWeight.Bold,
                                            color = if (isV2) StatusSuccess else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }

                                VerticalDivider(
                                    modifier = Modifier
                                        .height(32.dp)
                                        .padding(horizontal = 8.dp),
                                    color = MaterialTheme.colorScheme.outlineVariant
                                )

                                // Final Status
                                Column(
                                    modifier = Modifier.weight(1f),
                                    horizontalAlignment = Alignment.End
                                ) {
                                    Text(
                                        text = "Result".uppercase(),
                                        fontSize = 10.sp,
                                        fontFamily = Mono,
                                        letterSpacing = 1.sp,
                                        maxLines = 1,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Text(
                                        text = readableFinalStatus,
                                        fontSize = 12.sp,
                                        maxLines = 2,
                                        fontWeight = FontWeight.Bold,
                                        color = when (finalAttendanceStatus) {
                                            "PRESENT" -> StatusSuccess
                                            "FIRST_SESSION_VERIFIED", "SECOND_SESSION_VERIFIED" -> StatusWarning
                                            "ABSENT" -> StatusError
                                            else -> MaterialTheme.colorScheme.onSurfaceVariant
                                        },
                                        textAlign = TextAlign.End,
                                        modifier = Modifier.padding(top = 2.dp)
                                    )
                                }
                            }
                        }

                        // Main Action Button
                        if (isSessionActive) {
                            BrutalButton(
                                text = "Verify Attendance",
                                onClick = onNavigateToMarkAttendance,
                                container = BrutalGreen,
                                modifier = Modifier.fillMaxWidth()
                            )
                        } else {
                            BrutalButton(
                                text = "View Attendance Details",
                                onClick = onNavigateToMarkAttendance,
                                container = Color.White,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                }
            }

            // Quick Access Section Header
            item {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(top = 6.dp, bottom = 2.dp)
                ) {
                    Box(Modifier.size(14.dp).background(BrutalYellow).border(2.dp, Ink))
                    Text(
                        text = "QUICK ACCESS",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Black,
                        letterSpacing = 1.sp,
                        color = Ink
                    )
                }
            }

            // Quick Access Grid - Row 1
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    QuickAccessCard(
                        title = "Timetable",
                        subtitle = "P1–P8 & Breaks",
                        icon = Icons.Default.CalendarToday,
                        iconTint = PrimaryBlue,
                        iconBg = PrimaryBlueContainer,
                        onClick = onNavigateToTimetable,
                        modifier = Modifier.weight(1f)
                    )

                    QuickAccessCard(
                        title = "Analytics & 75%",
                        subtitle = "Shortage Calculator",
                        icon = Icons.Default.TrendingUp,
                        iconTint = StatusSuccess,
                        iconBg = StatusSuccessBg,
                        onClick = onNavigateToAnalytics,
                        modifier = Modifier.weight(1f)
                    )
                }
            }

            // Quick Access Grid - Row 2
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    QuickAccessCard(
                        title = "History",
                        subtitle = "Session logs",
                        icon = Icons.Default.History,
                        iconTint = SecondarySlate,
                        iconBg = SecondarySlateContainer,
                        onClick = onNavigateToHistory,
                        modifier = Modifier.weight(1f)
                    )

                    QuickAccessCard(
                        title = "Profile",
                        subtitle = "Student & Device Key",
                        icon = Icons.Default.Person,
                        iconTint = PrimaryBlue,
                        iconBg = PrimaryBlueContainer,
                        onClick = onNavigateToProfile,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }
    }
}

@Composable
private fun QuickAccessCard(
    title: String,
    subtitle: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    iconTint: Color,
    iconBg: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Card(
        onClick = onClick,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(2.dp, MaterialTheme.colorScheme.outline),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.5.dp),
        modifier = modifier
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Surface(
                color = iconBg,
                shape = RoundedCornerShape(0.dp),
                modifier = Modifier.size(38.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = iconTint,
                        modifier = Modifier.size(20.dp)
                    )
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = title.uppercase(),
                    fontWeight = FontWeight.Black,
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = subtitle,
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
    }
}
