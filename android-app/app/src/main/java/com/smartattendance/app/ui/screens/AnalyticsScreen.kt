package com.smartattendance.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.*
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import kotlin.math.ceil
import kotlin.math.floor

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AnalyticsScreen(
    attendanceViewModel: AttendanceViewModel,
    onNavigateBack: () -> Unit
) {
    val historyData by attendanceViewModel.historyData.collectAsState()
    val cachedRecords by attendanceViewModel.cachedRecords.collectAsState(initial = emptyList())
    val studentId by attendanceViewModel.studentId.collectAsState()

    LaunchedEffect(studentId) {
        if (studentId.isNotBlank()) {
            attendanceViewModel.loadStudentHistory(studentId)
        }
    }

    val studentRecords = remember(cachedRecords, studentId) {
        cachedRecords.filter { studentId.isBlank() || it.studentId.equals(studentId, ignoreCase = true) }
    }

    val isPresentStatus = { status: String ->
        status == "PRESENT" || status == "FIRST_SESSION_VERIFIED" || status == "SECOND_SESSION_VERIFIED"
    }

    val totalCount = historyData?.summary?.totalClasses ?: studentRecords.size
    val presentCount = historyData?.summary?.present ?: studentRecords.count { isPresentStatus(it.status) }
    val absentCount = historyData?.summary?.absent ?: (totalCount - presentCount).coerceAtLeast(0)
    val overallPct = if (totalCount > 0) {
        historyData?.summary?.percentage ?: ((presentCount * 100) / totalCount)
    } else {
        0
    }

    // Shortage Calculator:
    // If < 75%: (present + x) / (total + x) >= 0.75 => x >= 3*total - 4*present
    val classesNeededFor75 = if (totalCount > 0 && (presentCount * 100) / totalCount < 75) {
        ceil((0.75 * totalCount - presentCount) / 0.25).toInt().coerceAtLeast(1)
    } else {
        0
    }

    // Safe margin classes student can miss while staying >= 75%:
    val safeMarginClasses = if (totalCount > 0 && (presentCount * 100) / totalCount >= 75) {
        floor((presentCount / 0.75) - totalCount).toInt().coerceAtLeast(0)
    } else {
        0
    }

    val curriculumSubjects = remember {
        listOf(
            "25MA101" to "Calculus and its Applications",
            "25PH103" to "Physics for Electrical Engineering",
            "25CY102" to "Chemistry for Electronics Engineering",
            "25EC101" to "Problem Solving and C Programming",
            "25HS101" to "English Language Proficiency",
            "25HS102" to "Heritage of Tamils",
            "25GE111" to "Design Thinking",
            "25GE112" to "Engineering Graphics",
            "25BS112" to "Basic Sciences Laboratory"
        )
    }

    val subjects = remember(historyData, studentRecords) {
        val remoteSubs = historyData?.subjectAnalytics.orEmpty()
        if (remoteSubs.isNotEmpty()) {
            remoteSubs
        } else {
            curriculumSubjects.map { (code, name) ->
                val recs = studentRecords.filter { it.subjectCode.equals(code, ignoreCase = true) }
                val tot = recs.size
                val pres = recs.count { isPresentStatus(it.status) }
                val pct = if (tot > 0) (pres * 100) / tot else 0
                com.smartattendance.app.data.remote.SubjectAnalyticsDto(
                    code = code,
                    name = name,
                    total = tot,
                    present = pres,
                    percentage = pct
                )
            }
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "Analytics & 75% Calculator",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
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
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            contentPadding = PaddingValues(top = 10.dp, bottom = 24.dp)
        ) {
            // Overall Metric Card
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    shape = MaterialTheme.shapes.large,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text(
                            text = "OVERALL ATTENDANCE",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            letterSpacing = 0.5.sp
                        )

                        Text(
                            text = "$overallPct%",
                            fontSize = 44.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (overallPct >= 75) StatusSuccess else StatusError
                        )

                        Surface(
                            color = if (overallPct >= 75) StatusSuccessBg else StatusErrorBg,
                            shape = RoundedCornerShape(8.dp),
                            border = BorderStroke(1.dp, if (overallPct >= 75) StatusSuccessBorder else StatusErrorBorder)
                        ) {
                            Text(
                                text = when {
                                    totalCount == 0 -> "No attendance records recorded yet"
                                    overallPct >= 75 -> "✓ Eligible for End-Semester Examinations (≥ 75%)"
                                    else -> "⚠ Shortage Notice: Below 75% requirement"
                                },
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (overallPct >= 75) StatusSuccess else StatusError,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }

                        HorizontalDivider(
                            color = MaterialTheme.colorScheme.outlineVariant,
                            modifier = Modifier.padding(vertical = 4.dp)
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceEvenly,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Present", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text("$presentCount", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = StatusSuccess)
                            }
                            VerticalDivider(modifier = Modifier.height(28.dp), color = MaterialTheme.colorScheme.outlineVariant)
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Absent", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text("$absentCount", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = StatusError)
                            }
                            VerticalDivider(modifier = Modifier.height(28.dp), color = MaterialTheme.colorScheme.outlineVariant)
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Total Held", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Text("$totalCount", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                            }
                        }
                    }
                }
            }

            // Attendance Shortage Calculator Card
            item {
                val hasShortage = classesNeededFor75 > 0
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = if (hasShortage) StatusWarningBg else StatusSuccessBg.copy(alpha = 0.5f)
                    ),
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, if (hasShortage) StatusWarningBorder else StatusSuccessBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Icon(
                                imageVector = Icons.Default.Calculate,
                                contentDescription = null,
                                tint = if (hasShortage) StatusWarning else StatusSuccess,
                                modifier = Modifier.size(18.dp)
                            )
                            Text(
                                text = "75% Attendance Standing",
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                color = if (hasShortage) StatusWarning else StatusSuccess
                            )
                        }
                        if (totalCount == 0) {
                            Text(
                                text = "No classes recorded yet. Once attendance is confirmed during class sessions, eligibility and margin calculations will update live.",
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                lineHeight = 16.sp
                            )
                        } else if (hasShortage) {
                            Text(
                                text = "You must attend the next $classesNeededFor75 consecutive class(es) without absence to reach the 75% eligibility threshold.",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurface,
                                lineHeight = 16.sp
                            )
                        } else {
                            Text(
                                text = "Safe Standing: You are above the 75% requirement. Buffer margin: you can miss up to $safeMarginClasses class(es) while staying eligible.",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurface,
                                lineHeight = 16.sp
                            )
                        }
                    }
                }
            }

            // Subject-wise Breakdown Header
            item {
                Text(
                    text = "Subject-Wise Performance",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onBackground,
                    modifier = Modifier.padding(top = 4.dp, bottom = 2.dp)
                )
            }

            // Subject Cards
            items(subjects) { sub ->
                val isSafe = sub.total == 0 || sub.percentage >= 75
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    elevation = CardDefaults.cardElevation(defaultElevation = 0.5.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = sub.name,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = "${sub.code} • ${sub.present} of ${sub.total} classes attended",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = if (sub.total > 0) "${sub.percentage}%" else "--",
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (isSafe) StatusSuccess else StatusError
                            )
                        }

                        LinearProgressIndicator(
                            progress = { if (sub.total > 0) sub.percentage / 100f else 0f },
                            color = if (isSafe) StatusSuccess else StatusError,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                        )
                    }
                }
            }
        }
    }
}
