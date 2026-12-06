package com.smartattendance.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.EventBusy
import androidx.compose.material.icons.filled.FilterList
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.*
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
                title = {
                    Text(
                        text = "Attendance History",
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
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Spacer(modifier = Modifier.height(2.dp))

            // Filters Bar
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = Icons.Default.FilterList,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(18.dp)
                )
                FilterChip(
                    selected = statusFilter == "ALL",
                    onClick = { statusFilter = "ALL" },
                    label = { Text("All (${studentRecords.size})", fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = PrimaryBlueContainer,
                        selectedLabelColor = PrimaryBlue
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = statusFilter == "ALL",
                        borderColor = MaterialTheme.colorScheme.outline,
                        selectedBorderColor = PrimaryBlue
                    )
                )
                FilterChip(
                    selected = statusFilter == "PRESENT",
                    onClick = { statusFilter = "PRESENT" },
                    label = { Text("Present", fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = StatusSuccessBg,
                        selectedLabelColor = StatusSuccess
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = statusFilter == "PRESENT",
                        borderColor = MaterialTheme.colorScheme.outline,
                        selectedBorderColor = StatusSuccess
                    )
                )
                FilterChip(
                    selected = statusFilter == "ABSENT",
                    onClick = { statusFilter = "ABSENT" },
                    label = { Text("Absent", fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = StatusErrorBg,
                        selectedLabelColor = StatusError
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = statusFilter == "ABSENT",
                        borderColor = MaterialTheme.colorScheme.outline,
                        selectedBorderColor = StatusError
                    )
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
                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            shape = MaterialTheme.shapes.medium,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 32.dp)
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(32.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.EventBusy,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(36.dp)
                                )
                                Text(
                                    text = "No attendance records found.",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium
                                )
                            }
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
                        val (badgeBg, badgeBorder, badgeText) = when {
                            isFullPresent -> Triple(StatusSuccessBg, StatusSuccessBorder, StatusSuccess)
                            isPartialPresent -> Triple(StatusWarningBg, StatusWarningBorder, StatusWarning)
                            else -> Triple(StatusErrorBg, StatusErrorBorder, StatusError)
                        }

                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            shape = MaterialTheme.shapes.medium,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            elevation = CardDefaults.cardElevation(defaultElevation = 0.5.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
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
                                        color = MaterialTheme.colorScheme.onSurface,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "${rec.date} • Period ${rec.period}",
                                        fontSize = 12.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        text = "Verification: ${rec.authenticationMethod}",
                                        fontSize = 11.sp,
                                        color = PrimaryBlue
                                    )
                                }

                                Spacer(modifier = Modifier.width(10.dp))

                                Surface(
                                    color = badgeBg,
                                    shape = RoundedCornerShape(8.dp),
                                    border = BorderStroke(1.dp, badgeBorder)
                                ) {
                                    Text(
                                        text = badgeLabel,
                                        color = badgeText,
                                        fontSize = 10.sp,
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
