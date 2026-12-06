package com.smartattendance.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.FreeBreakfast
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.data.local.TimetableEntity
import com.smartattendance.app.ui.theme.*
import com.smartattendance.app.ui.viewmodels.TimetableViewModel

private sealed class TimetableRowItem {
    data class PeriodRow(val entity: TimetableEntity) : TimetableRowItem()
    data class BreakRow(val title: String, val timeRange: String) : TimetableRowItem()
}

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

    val scheduleList = remember(entries, selectedDay) {
        val rawPeriods = if (entries.isNotEmpty()) {
            entries.sortedBy { it.periodNumber }
        } else {
            defaultDaySchedule(selectedDay).sortedBy { it.periodNumber }
        }
        val items = mutableListOf<TimetableRowItem>()
        for (p in rawPeriods) {
            items.add(TimetableRowItem.PeriodRow(p))
            when (p.periodNumber) {
                3 -> items.add(TimetableRowItem.BreakRow("Morning Break", "11:00 - 11:15"))
                5 -> items.add(TimetableRowItem.BreakRow("Lunch Break", "12:55 - 14:00"))
                7 -> items.add(TimetableRowItem.BreakRow("Afternoon Break", "15:40 - 15:55"))
            }
        }
        items
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "Weekly Timetable",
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
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Spacer(modifier = Modifier.height(2.dp))

            // Day Selector Tabs
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                items(timetableViewModel.days) { day ->
                    FilterChip(
                        selected = day == selectedDay,
                        onClick = { timetableViewModel.selectDay(day) },
                        label = { Text(day, fontWeight = FontWeight.SemiBold, fontSize = 12.sp) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = PrimaryBlueContainer,
                            selectedLabelColor = PrimaryBlue
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = day == selectedDay,
                            borderColor = MaterialTheme.colorScheme.outline,
                            selectedBorderColor = PrimaryBlue
                        )
                    )
                }
            }

            Text(
                text = "PSG iTech • I Sem BE ECE-C • Venue: E4-403",
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            // Timetable Period & Break Cards
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 20.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                items(scheduleList) { rowItem ->
                    when (rowItem) {
                        is TimetableRowItem.PeriodRow -> {
                            val item = rowItem.entity
                            Card(
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                elevation = CardDefaults.cardElevation(defaultElevation = 0.5.dp),
                                shape = MaterialTheme.shapes.medium,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(14.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Surface(
                                            color = PrimaryBlueContainer,
                                            shape = RoundedCornerShape(8.dp)
                                        ) {
                                            Text(
                                                text = "P${item.periodNumber}",
                                                color = PrimaryBlue,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 12.sp,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp)
                                            )
                                        }

                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = "${item.subjectName} (${item.subjectCode})",
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = MaterialTheme.colorScheme.onSurface,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = "${item.teacherName} • Room ${item.room}",
                                                fontSize = 11.sp,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }

                                    Spacer(modifier = Modifier.width(8.dp))

                                    Text(
                                        text = "${item.startTime} - ${item.endTime}",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }

                        is TimetableRowItem.BreakRow -> {
                            Surface(
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.FreeBreakfast,
                                            contentDescription = null,
                                            tint = SecondarySlate,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Text(
                                            text = rowItem.title,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.onSurface
                                        )
                                    }
                                    Text(
                                        text = rowItem.timeRange,
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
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

// Official PSG iTech I Semester ECE-C Timetable (W.E.F. 31.08.2026, Venue: E4-403)
internal fun defaultDaySchedule(day: String): List<TimetableEntity> = when (day.trim()) {
    "Tuesday" -> listOf(
        TimetableEntity("$day-p1", day, 1, "Chemistry for Electronics Engineering", "25CY102", "Dr V Naveen Subramaniam", "E4-403", "08:30", "09:20", 1),
        TimetableEntity("$day-p2", day, 2, "English Language Proficiency", "25HS101", "Dr K Sathish Kumar", "E4-403", "09:20", "10:10", 1),
        TimetableEntity("$day-p3", day, 3, "Calculus and its Applications - Matlab", "25MA101", "Dr S Aramuthakannan, Dr S Duraimurugan", "E4-403", "10:10", "11:00", 1),
        TimetableEntity("$day-p4", day, 4, "Problem Solving and C Programming", "25EC101", "Ms N Susithra", "E4-403", "11:15", "12:05", 1),
        TimetableEntity("$day-p5", day, 5, "Calculus and its Applications", "25MA101", "Dr S Aramuthakannan", "E4-403", "12:05", "12:55", 1),
        TimetableEntity("$day-p6", day, 6, "Physics for Electrical Engineering", "25PH103", "Dr P Madan Kumar", "E4-403", "14:00", "14:50", 1),
        TimetableEntity("$day-p7", day, 7, "Physical Education", "PET", "Mr Robinson", "E4-403", "14:50", "15:40", 1),
        TimetableEntity("$day-p8", day, 8, "Physical Education", "PET", "Mr Robinson", "E4-403", "15:55", "16:45", 1)
    )
    "Wednesday" -> listOf(
        TimetableEntity("$day-p1", day, 1, "English Language Proficiency", "25HS101", "Dr K Sathish Kumar", "E4-403", "08:30", "09:20", 1),
        TimetableEntity("$day-p2", day, 2, "Physics for Electrical Engineering", "25PH103", "Dr P Madan Kumar", "E4-403", "09:20", "10:10", 1),
        TimetableEntity("$day-p3", day, 3, "Calculus and its Applications", "25MA101", "Dr S Aramuthakannan", "E4-403", "10:10", "11:00", 1),
        TimetableEntity("$day-p4", day, 4, "Heritage of Tamils", "25HS102", "Ms. Lubuna Leilani", "E4-403", "11:15", "12:05", 1),
        TimetableEntity("$day-p5", day, 5, "Basic Sciences Laboratory (Phy/Chem Lab)", "25BS112", "Dr V Naveen Subramaniam, Dr P Madan Kumar", "E4-403", "12:05", "12:55", 1),
        TimetableEntity("$day-p6", day, 6, "Basic Sciences Laboratory (Phy/Chem Lab)", "25BS112", "Dr V Naveen Subramaniam, Dr P Madan Kumar", "E4-403", "14:00", "14:50", 1),
        TimetableEntity("$day-p7", day, 7, "Basic Sciences Laboratory (Phy/Chem Lab)", "25BS112", "Dr V Naveen Subramaniam, Dr P Madan Kumar", "E4-403", "14:50", "15:40", 1),
        TimetableEntity("$day-p8", day, 8, "Basic Sciences Laboratory (Phy/Chem Lab)", "25BS112", "Dr V Naveen Subramaniam, Dr P Madan Kumar", "E4-403", "15:55", "16:45", 1)
    )
    "Thursday" -> listOf(
        TimetableEntity("$day-p1", day, 1, "Engineering Graphics", "25GE112", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi", "E4-403", "08:30", "09:20", 1),
        TimetableEntity("$day-p2", day, 2, "Engineering Graphics", "25GE112", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi", "E4-403", "09:20", "10:10", 1),
        TimetableEntity("$day-p3", day, 3, "Engineering Graphics", "25GE112", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi", "E4-403", "10:10", "11:00", 1),
        TimetableEntity("$day-p4", day, 4, "Engineering Graphics", "25GE112", "Dr. R. Avinash Kumar, Mr V Vijai Kaarthi", "E4-403", "11:15", "12:05", 1),
        TimetableEntity("$day-p5", day, 5, "Problem Solving and C Programming", "25EC101", "Ms N Susithra", "E4-403", "12:05", "12:55", 1),
        TimetableEntity("$day-p6", day, 6, "English Language Proficiency", "25HS101", "Dr K Sathish Kumar", "E4-403", "14:00", "14:50", 1),
        TimetableEntity("$day-p7", day, 7, "Design Thinking", "25GE111", "Dr N Susithra, Dr B. Tharini", "E4-403", "14:50", "15:40", 1),
        TimetableEntity("$day-p8", day, 8, "Design Thinking", "25GE111", "Dr N Susithra, Dr B. Tharini", "E4-403", "15:55", "16:45", 1)
    )
    "Friday" -> listOf(
        TimetableEntity("$day-p1", day, 1, "Chemistry for Electronics Engineering", "25CY102", "Dr V Naveen Subramaniam", "E4-403", "08:30", "09:20", 1),
        TimetableEntity("$day-p2", day, 2, "Problem Solving and C Programming Lab", "25EC101", "Ms N Susithra, Dr B A Sapna", "E4-403", "09:20", "10:10", 1),
        TimetableEntity("$day-p3", day, 3, "Problem Solving and C Programming Lab", "25EC101", "Ms N Susithra, Dr B A Sapna", "E4-403", "10:10", "11:00", 1),
        TimetableEntity("$day-p4", day, 4, "Problem Solving and C Programming Lab", "25EC101", "Ms N Susithra, Dr B A Sapna", "E4-403", "11:15", "12:05", 1),
        TimetableEntity("$day-p5", day, 5, "Calculus and its Applications", "25MA101", "Dr S Aramuthakannan", "E4-403", "12:05", "12:55", 1),
        TimetableEntity("$day-p6", day, 6, "Placement Training", "PLT", "Dr K Sathish Kumar", "E4-403", "14:00", "14:50", 1),
        TimetableEntity("$day-p7", day, 7, "Placement Training", "PLT", "Dr K Sathish Kumar", "E4-403", "14:50", "15:40", 1),
        TimetableEntity("$day-p8", day, 8, "Library", "LIB", "Dr V Krishnamurthy", "E4-403", "15:55", "16:45", 1)
    )
    else -> listOf(
        TimetableEntity("$day-p1", day, 1, "Calculus and its Applications", "25MA101", "Dr S Aramuthakannan", "E4-403", "08:30", "09:20", 1),
        TimetableEntity("$day-p2", day, 2, "Physics for Electrical Engineering", "25PH103", "Dr P Madan Kumar", "E4-403", "09:20", "10:10", 1),
        TimetableEntity("$day-p3", day, 3, "Problem Solving and C Programming", "25EC101", "Ms N Susithra", "E4-403", "10:10", "11:00", 1),
        TimetableEntity("$day-p4", day, 4, "Value Added Course", "VAC", "Dr D Selvakumar, Dr B. Tharini", "E4-403", "11:15", "12:05", 1),
        TimetableEntity("$day-p5", day, 5, "Value Added Course", "VAC", "Dr D Selvakumar, Dr B. Tharini", "E4-403", "12:05", "12:55", 1),
        TimetableEntity("$day-p6", day, 6, "Chemistry for Electronics Engineering", "25CY102", "Dr V Naveen Subramaniam", "E4-403", "14:00", "14:50", 1),
        TimetableEntity("$day-p7", day, 7, "English Language Proficiency", "25HS101", "Dr K Sathish Kumar", "E4-403", "14:50", "15:40", 1),
        TimetableEntity("$day-p8", day, 8, "Mentor Mentee Meeting", "MMM", "Ms N Susithra, Dr P Sakthivel", "E4-403", "15:55", "16:45", 1)
    )
}

