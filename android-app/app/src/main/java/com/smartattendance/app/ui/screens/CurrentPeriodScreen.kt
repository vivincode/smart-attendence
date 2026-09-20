package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.SkyPrimary
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CurrentPeriodScreen(
    attendanceViewModel: AttendanceViewModel,
    onNavigateBack: () -> Unit,
    onNavigateToMarkAttendance: () -> Unit
) {
    val sessionData by attendanceViewModel.currentSession.collectAsState()
    val activePeriod = sessionData?.periodNumber ?: 2
    val subjectName = sessionData?.session?.subject_name ?: "Electronic Circuits"
    val subjectCode = sessionData?.session?.subject_code ?: "EC302"
    val teacherName = sessionData?.session?.teacher_name ?: "Prof. S. Meenakshi"
    val roomName = "EC-101 (Electronics Block)"

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Current Period") },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Back")
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                shape = MaterialTheme.shapes.extraLarge,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Period $activePeriod (10:00 - 10:50 AM)",
                            fontSize = 14.sp,
                            color = SkyPrimary,
                            fontWeight = androidx.compose.ui.text.font.FontWeight.Bold
                        )
                        Surface(
                            color = EmeraldAccent.copy(alpha = 0.15f),
                            shape = MaterialTheme.shapes.small
                        ) {
                            Text(
                                text = sessionData?.status ?: "ACTIVE",
                                color = EmeraldAccent,
                                fontSize = 11.sp,
                                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }

                    Text(
                        text = "$subjectName ($subjectCode)",
                        fontSize = 20.sp,
                        fontWeight = androidx.compose.ui.text.font.FontWeight.Bold
                    )

                    Divider(color = MaterialTheme.colorScheme.surfaceVariant)

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Person, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
                        Column {
                            Text("Faculty In-Charge", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
                            Text(teacherName, fontSize = 14.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Medium)
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Room, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
                        Column {
                            Text("Classroom / Location", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
                            Text(roomName, fontSize = 14.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Medium)
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Wifi, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
                        Column {
                            Text("Classroom Network", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
                            Text("ESP32 Gateway (192.168.4.1)", fontSize = 14.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Medium)
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.weight(1f))

            Button(
                onClick = onNavigateToMarkAttendance,
                shape = MaterialTheme.shapes.large,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(52.dp)
            ) {
                Icon(Icons.Default.Fingerprint, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text("MARK ATTENDANCE NOW", fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
            }
        }
    }
}
