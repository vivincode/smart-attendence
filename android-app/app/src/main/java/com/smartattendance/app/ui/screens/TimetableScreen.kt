package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.SkyPrimary
import com.smartattendance.app.ui.viewmodels.TimetableViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TimetableScreen(
    timetableViewModel: TimetableViewModel,
    onNavigateBack: () -> Unit
) {
    val selectedDay by timetableViewModel.selectedDay.collectAsState()
    val entries by timetableViewModel.getTimetableForDay(selectedDay).collectAsState(initial = emptyList())

    LaunchedEffect(Unit) {
        timetableViewModel.refreshTimetable()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Weekly Timetable") },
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
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Day selector tabs
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                items(timetableViewModel.days) { day ->
                    FilterChip(
                        selected = day == selectedDay,
                        onClick = { timetableViewModel.selectDay(day) },
                        label = { Text(day) }
                    )
                }
            }

            Text(
                text = "Class ECE-C • 8 Periods Schedule",
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.outline
            )

            // Timetable Period Cards
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                items(entries.ifEmpty { defaultDaySchedule(selectedDay) }) { item ->
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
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
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                Surface(
                                    color = SkyPrimary.copy(alpha = 0.12f),
                                    shape = MaterialTheme.shapes.small
                                ) {
                                    Text(
                                        text = "P${item.periodNumber}",
                                        color = SkyPrimary,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 12.sp,
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                    )
                                }

                                Column {
                                    Text(
                                        text = item.subjectName,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        text = "${item.teacherName} • Room ${item.room}",
                                        fontSize = 12.sp,
                                        color = MaterialTheme.colorScheme.outline
                                    )
                                }
                            }

                            Text(
                                text = "${item.startTime} - ${item.endTime}",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }
    }
}

// Fallback demo schedule generator
private fun defaultDaySchedule(day: String) = listOf(
    com.smartattendance.app.data.local.TimetableEntity("1", day, 1, "Digital Signal Processing", "EC301", "Prof. S. Meenakshi", "ECE-302", "08:30", "09:20", 1),
    com.smartattendance.app.data.local.TimetableEntity("2", day, 2, "Microcontrollers & Embedded Systems", "EC302", "Prof. V. Karthik", "ECE-302", "09:20", "10:10", 1),
    com.smartattendance.app.data.local.TimetableEntity("3", day, 3, "VLSI Design", "EC303", "Dr. Ananya Sen", "ECE-302", "10:10", "11:00", 1),
    com.smartattendance.app.data.local.TimetableEntity("4", day, 4, "Electromagnetic Fields", "EC304", "Prof. Rajesh Gupta", "ECE-302", "11:15", "12:05", 1),
    com.smartattendance.app.data.local.TimetableEntity("5", day, 5, "Communication Networks", "EC305", "Dr. Sunita Rao", "ECE-302", "12:05", "12:55", 1),
    com.smartattendance.app.data.local.TimetableEntity("6", day, 6, "Control Engineering", "EC306", "Prof. P. Venkatesh", "ECE-302", "14:00", "14:50", 1),
    com.smartattendance.app.data.local.TimetableEntity("7", day, 7, "DSP Lab Practical", "EC301", "Prof. S. Meenakshi", "ECE-302", "14:50", "15:40", 1),
    com.smartattendance.app.data.local.TimetableEntity("8", day, 8, "Embedded Systems Lab", "EC302", "Prof. V. Karthik", "ECE-302", "15:55", "16:45", 1)
)
