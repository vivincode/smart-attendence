package com.smartattendance.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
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
import com.smartattendance.app.data.remote.RetrofitClient
import com.smartattendance.app.ui.theme.*
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CurrentPeriodScreen(
    attendanceViewModel: AttendanceViewModel,
    onNavigateBack: () -> Unit,
    onNavigateToMarkAttendance: () -> Unit
) {
    val sessionData by attendanceViewModel.currentSession.collectAsState()
    val activePeriod = sessionData?.periodNumber ?: 0
    val subjectName = sessionData?.session?.subject_name ?: "No Active Subject"
    val subjectCode = sessionData?.session?.subject_code ?: "--"
    val teacherName = if (activePeriod > 0) (sessionData?.session?.teacher_name ?: "--") else "--"
    val roomName = sessionData?.session?.room?.takeIf { it.isNotBlank() } ?: "E4-403 (ECE-C)"
    val isSessionActive = sessionData?.status == "ACTIVE"

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "Current Period",
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Back")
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
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                shape = MaterialTheme.shapes.large,
                elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Surface(
                            color = PrimaryBlueContainer,
                            shape = RoundedCornerShape(8.dp)
                        ) {
                            Text(
                                text = if (activePeriod > 0) "PERIOD $activePeriod" else "NO ACTIVE PERIOD",
                                fontSize = 11.sp,
                                color = PrimaryBlue,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }

                        Surface(
                            color = if (isSessionActive) StatusSuccessBg else StatusNeutralBg,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (isSessionActive) StatusSuccessBorder else StatusNeutralBorder)
                        ) {
                            Text(
                                text = if (isSessionActive) "SESSION ACTIVE" else (sessionData?.status ?: "CLOSED"),
                                color = if (isSessionActive) StatusSuccess else StatusNeutral,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = if (activePeriod > 0 && subjectCode != "-" && subjectCode != "--") {
                                "$subjectName ($subjectCode)"
                            } else {
                                "No Active Class Session"
                            },
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "Department of Electronics and Communication Engineering",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    InfoRow(
                        icon = Icons.Default.Person,
                        label = "Faculty In-Charge",
                        value = teacherName
                    )

                    InfoRow(
                        icon = Icons.Default.Room,
                        label = "Classroom / Venue",
                        value = roomName
                    )

                    InfoRow(
                        icon = Icons.Default.Router,
                        label = "Attendance Node",
                        value = "ESP32 Gateway (${RetrofitClient.getBaseUrlWithoutApi()})"
                    )
                }
            }

            Spacer(modifier = Modifier.weight(1f))

            Button(
                onClick = onNavigateToMarkAttendance,
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = PrimaryBlue,
                    contentColor = Color.White
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                Icon(Icons.Default.Fingerprint, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    text = "Verify Attendance Now",
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp
                )
            }
        }
    }
}

@Composable
private fun InfoRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    value: String
) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Surface(
            color = MaterialTheme.colorScheme.surfaceVariant,
            shape = RoundedCornerShape(8.dp),
            modifier = Modifier.size(36.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(18.dp)
                )
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(value, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
        }
    }
}
