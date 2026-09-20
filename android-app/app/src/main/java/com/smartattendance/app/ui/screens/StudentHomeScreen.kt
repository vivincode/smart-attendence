package com.smartattendance.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.SkyPrimary
import com.smartattendance.app.ui.theme.SkyPrimaryDark
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import com.smartattendance.app.ui.viewmodels.AuthViewModel
import com.smartattendance.app.ui.viewmodels.NetworkStatus
import java.text.SimpleDateFormat
import java.util.*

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
    val profile by authViewModel.cachedProfile.collectAsState(initial = null)
    val currentSession by attendanceViewModel.currentSession.collectAsState()
    val networkStatus by attendanceViewModel.networkStatus.collectAsState()
    val authoritativeTime by attendanceViewModel.authoritativeTime.collectAsState()
    val remainingSeconds by attendanceViewModel.remainingCountdown.collectAsState()

    val todayFormatted = remember {
        SimpleDateFormat("EEEE, d MMMM yyyy", Locale.getDefault()).format(Date())
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = profile?.name ?: "Aarav Sharma",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = "Class: ECE-C • ID: ${profile?.studentId ?: "25EC001"}",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                actions = {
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
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            item {
                Spacer(modifier = Modifier.height(4.dp))
                // Network Status Indicator Pill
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
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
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
                                    NetworkStatus.LOCAL_NETWORK -> "ESP32-ECEC-GATEWAY (192.168.4.1)"
                                    NetworkStatus.ONLINE -> "ESP32 ONLINE"
                                    NetworkStatus.OFFLINE -> "DISCONNECTED FROM GATEWAY"
                                },
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = when (networkStatus) {
                                    NetworkStatus.LOCAL_NETWORK -> Color(0xFF065F46)
                                    NetworkStatus.ONLINE -> Color(0xFF1E40AF)
                                    NetworkStatus.OFFLINE -> Color(0xFF9F1239)
                                }
                            )
                        }
                        Text(text = authoritativeTime, fontSize = 12.sp, fontWeight = FontWeight.Black, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
            }

            // Current Class & Attendance Status Card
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
                                text = "CURRENT PERIOD",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = Color.White.copy(alpha = 0.8f),
                                letterSpacing = 1.sp
                            )
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                if (currentSession?.isManualOverride == true) {
                                    Surface(
                                        color = Color(0xFF7C3AED),
                                        shape = MaterialTheme.shapes.small
                                    ) {
                                        Text(
                                            text = "OVERRIDE",
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = Color.White,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                        )
                                    }
                                }
                                Surface(
                                    color = if (currentSession?.status == "ACTIVE") EmeraldAccent else Color.White.copy(alpha = 0.2f),
                                    shape = MaterialTheme.shapes.small
                                ) {
                                    Text(
                                        text = currentSession?.status ?: "ACTIVE",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                    )
                                }
                            }
                        }

                        Text(
                            text = "Period ${currentSession?.periodNumber ?: 2}: ${currentSession?.session?.subject_name ?: "Electronic Circuits"}",
                            fontSize = 20.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "${currentSession?.session?.teacher_name ?: "Prof. S. Meenakshi"} • Room EC-101",
                                fontSize = 13.sp,
                                color = Color.White.copy(alpha = 0.9f)
                            )
                            if (remainingSeconds > 0) {
                                Text(
                                    text = "Ends in %02d:%02d".format(remainingSeconds / 60, remainingSeconds % 60),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFFFDE047)
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(6.dp))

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
                            Text("PROCEED TO MARK ATTENDANCE", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                    }
                }
            }

            // Quick Access Nav Grid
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
                            Text("Timetable", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text("Weekly Mon-Fri", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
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
                            Text("Analytics", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text("Subject-wise %", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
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
                            Text("History", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text("Filtered records", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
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
                            Text("Profile", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text("Student details", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
                        }
                    }
                }
            }
        }
    }
}
