package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.TrendingUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.RoseError
import com.smartattendance.app.ui.theme.SkyPrimary
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AnalyticsScreen(
    attendanceViewModel: AttendanceViewModel,
    onNavigateBack: () -> Unit
) {
    val historyData by attendanceViewModel.historyData.collectAsState()

    LaunchedEffect(Unit) {
        attendanceViewModel.loadStudentHistory("25EC001")
    }

    val overallPct = historyData?.summary?.percentage ?: 92
    val presentCount = historyData?.summary?.present ?: 11
    val absentCount = historyData?.summary?.absent ?: 1
    val totalCount = historyData?.summary?.totalClasses ?: 12

    val subjects = historyData?.subjectAnalytics ?: listOf(
        com.smartattendance.app.data.remote.SubjectAnalyticsDto("EC301", "Digital Signal Processing", 4, 4, 100),
        com.smartattendance.app.data.remote.SubjectAnalyticsDto("EC302", "Microcontrollers & Embedded Systems", 3, 3, 100),
        com.smartattendance.app.data.remote.SubjectAnalyticsDto("EC303", "VLSI Design", 2, 2, 100),
        com.smartattendance.app.data.remote.SubjectAnalyticsDto("EC304", "Electromagnetic Fields", 3, 2, 67)
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Attendance Analytics") },
                navigationIcon = {
                    IconButton(onClick = onNavigateBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Back")
                    }
                }
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Overall Metric Card
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = SkyPrimary),
                    shape = MaterialTheme.shapes.large,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(
                            text = "OVERALL ATTENDANCE",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White.copy(alpha = 0.8f),
                            letterSpacing = 1.sp
                        )

                        Text(
                            text = "$overallPct%",
                            fontSize = 48.sp,
                            fontWeight = FontWeight.Black,
                            color = Color.White
                        )

                        Text(
                            text = if (overallPct >= 75) "✓ Eligible for End-Semester Examinations" else "⚠ Warning: Below 75% attendance threshold",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White.copy(alpha = 0.9f)
                        )

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 8.dp),
                            horizontalArrangement = Arrangement.SpaceEvenly
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Present", fontSize = 11.sp, color = Color.White.copy(alpha = 0.8f))
                                Text("$presentCount", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            }
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Absent", fontSize = 11.sp, color = Color.White.copy(alpha = 0.8f))
                                Text("$absentCount", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            }
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Total Held", fontSize = 11.sp, color = Color.White.copy(alpha = 0.8f))
                                Text("$totalCount", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            }
                        }
                    }
                }
            }

            // Subject-wise Breakdown Header
            item {
                Text(
                    text = "Subject-Wise Performance",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
            }

            // Subject bars
            items(subjects) { sub ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(text = sub.name, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                Text(text = "${sub.code} • ${sub.present} of ${sub.total} classes", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                            }
                            Text(
                                text = "${sub.percentage}%",
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Black,
                                color = if (sub.percentage >= 75) EmeraldAccent else RoseError
                            )
                        }

                        LinearProgressIndicator(
                            progress = sub.percentage / 100f,
                            color = if (sub.percentage >= 75) EmeraldAccent else RoseError,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                        )
                    }
                }
            }
        }
    }
}
