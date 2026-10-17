package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.FilterList
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.RoseError
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HistoryScreen(
    attendanceViewModel: AttendanceViewModel,
    onNavigateBack: () -> Unit
) {
    val cachedRecords by attendanceViewModel.cachedRecords.collectAsState(initial = emptyList())
    val studentId by attendanceViewModel.studentId.collectAsState()
    var statusFilter by remember { mutableStateOf("ALL") }

    LaunchedEffect(studentId) {
        if (studentId.isNotBlank()) {
            attendanceViewModel.loadStudentHistory(studentId)
        }
    }

    val studentRecords = remember(cachedRecords, studentId) {
        cachedRecords.filter { studentId.isBlank() || it.studentId.equals(studentId, ignoreCase = true) }
    }

    val filteredList = studentRecords.filter { rec ->
        when (statusFilter) {
            "ALL" -> true
            "PRESENT" -> rec.status == "PRESENT" || rec.status == "FIRST_SESSION_VERIFIED" || rec.status == "SECOND_SESSION_VERIFIED"
            "ABSENT" -> rec.status == "ABSENT"
            else -> rec.status == statusFilter
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Attendance History", fontWeight = FontWeight.Bold) },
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
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Spacer(modifier = Modifier.height(2.dp))
            // Filters bar
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Default.FilterList, contentDescription = null, tint = MaterialTheme.colorScheme.outline)
                FilterChip(
                    selected = statusFilter == "ALL",
                    onClick = { statusFilter = "ALL" },
                    label = { Text("All (${studentRecords.size})") }
                )
                FilterChip(
                    selected = statusFilter == "PRESENT",
                    onClick = { statusFilter = "PRESENT" },
                    label = { Text("PRESENT") }
                )
                FilterChip(
                    selected = statusFilter == "ABSENT",
                    onClick = { statusFilter = "ABSENT" },
                    label = { Text("ABSENT") }
                )
            }

            // Records List
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 20.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                if (filteredList.isEmpty()) {
                    item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(32.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                "No attendance records found.",
                                color = MaterialTheme.colorScheme.outline,
                                fontSize = 13.sp
                            )
                        }
                    }
                } else {
                    items(filteredList) { rec ->
                        val isFullPresent = rec.status == "PRESENT"
                        val isPartialPresent = rec.status == "FIRST_SESSION_VERIFIED" || rec.status == "SECOND_SESSION_VERIFIED"
                        val badgeLabel = when (rec.status) {
                            "PRESENT" -> "PRESENT"
                            "FIRST_SESSION_VERIFIED" -> "1ST SESSION"
                            "SECOND_SESSION_VERIFIED" -> "2ND SESSION"
                            else -> rec.status
                        }
                        val badgeColor = when {
                            isFullPresent -> EmeraldAccent
                            isPartialPresent -> androidx.compose.ui.graphics.Color(0xFFD97706)
                            else -> RoseError
                        }

                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            shape = MaterialTheme.shapes.medium,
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
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                    modifier = Modifier.weight(1f)
                                ) {
                                    Text(
                                        text = "${rec.subjectName} (${rec.subjectCode})",
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${rec.date} • Period ${rec.period} • Timetable v${rec.timetableVersion}",
                                        fontSize = 12.sp,
                                        color = MaterialTheme.colorScheme.outline,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "Verification: ${rec.authenticationMethod}",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.primary
                                    )
                                }

                                Spacer(modifier = Modifier.width(8.dp))

                                Surface(
                                    color = badgeColor.copy(alpha = 0.15f),
                                    shape = MaterialTheme.shapes.small
                                ) {
                                    Text(
                                        text = badgeLabel,
                                        color = badgeColor,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
