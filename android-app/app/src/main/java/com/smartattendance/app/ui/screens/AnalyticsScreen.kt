package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.RoseError
import com.smartattendance.app.ui.theme.SkyPrimary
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

    // Shortage / 75% Calculator math:
    // If < 75%: (present + x) / (total + x) >= 0.75 => x >= 3*total - 4*present
    val classesNeededFor75 = if (totalCount > 0 && (presentCount * 100) / totalCount < 75) {
        ceil((0.75 * totalCount - presentCount) / 0.25).toInt().coerceAtLeast(1)
    } else {
        0
    }

    // Safe margin classes student can miss while staying >= 75%:
    // present / (total + y) >= 0.75 => y <= (4*present - 3*total) / 3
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
                        "Analytics & Shortage Calculator",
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
                }
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            contentPadding = PaddingValues(top = 8.dp, bottom = 24.dp)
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
                            text = "OVERALL ATTENDANCE (${studentId.ifBlank { "STUDENT" }})",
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
                            text = when {
                                totalCount == 0 -> "No attendance sessions recorded yet"
                                overallPct >= 75 -> "✓ Eligible for End-Semester Examinations (≥ 75%)"
                                else -> "⚠ Shortage Warning: Below 75% attendance threshold"
                            },
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White.copy(alpha = 0.9f),
                            textAlign = TextAlign.Center
                        )

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 8.dp),
                            horizontalArrangement = Arrangement.SpaceEvenly
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("PRESENT", fontSize = 11.sp, color = Color.White.copy(alpha = 0.8f))
                                Text("$presentCount", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            }
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("ABSENT", fontSize = 11.sp, color = Color.White.copy(alpha = 0.8f))
                                Text("$absentCount", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            }
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("TOTAL HELD", fontSize = 11.sp, color = Color.White.copy(alpha = 0.8f))
                                Text("$totalCount", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                            }
                        }
                    }
                }
            }

            // Attendance Shortage Calculator Card
            item {
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = if (classesNeededFor75 > 0) Color(0xFFFFF1F2) else Color(0xFFECFDF5)
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(
                                Icons.Default.Calculate,
                                contentDescription = null,
                                tint = if (classesNeededFor75 > 0) RoseError else EmeraldAccent
                            )
                            Text(
                                text = "75% Attendance Shortage Calculator",
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                color = if (classesNeededFor75 > 0) Color(0xFF9F1239) else Color(0xFF065F46)
                            )
                        }
                        if (totalCount == 0) {
                            Text(
                                text = "No classes held yet. Once you verify attendance during an active session, live percentage and shortage calculations will appear here.",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = Color(0xFF047857)
                            )
                        } else if (classesNeededFor75 > 0) {
                            Text(
                                text = "You must attend the next $classesNeededFor75 consecutive class(es) without absence to reach 75% eligibility.",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFFBE123C)
                            )
                        } else {
                            Text(
                                text = "Safe Standing: You are above the 75% requirement. Buffer margin before dropping below 75%: $safeMarginClasses class(es).",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF047857)
                            )
                        }
                    }
                }
            }

            // Subject-wise Breakdown Header
            item {
                Text(
                    text = "Subject-Wise Performance & Shortage Check",
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold
                )
            }

            // Subject bars
            items(subjects) { sub ->
                val subNeeded = if (sub.total > 0 && sub.percentage < 75) {
                    ceil((0.75 * sub.total - sub.present) / 0.25).toInt().coerceAtLeast(1)
                } else 0
                val barColor = when {
                    sub.total == 0 -> MaterialTheme.colorScheme.outline
                    sub.percentage >= 75 -> EmeraldAccent
                    else -> RoseError
                }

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
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = sub.name,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = "${sub.code} • ${sub.present} of ${sub.total} classes",
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.outline
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = if (sub.total > 0) "${sub.percentage}%" else "0%",
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Black,
                                color = barColor
                            )
                        }

                        LinearProgressIndicator(
                            progress = { (sub.percentage / 100f).coerceIn(0f, 1f) },
                            color = barColor,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(8.dp)
                        )

                        if (subNeeded > 0) {
                            Text(
                                text = "Shortage Alert: Attend next $subNeeded class(es) in ${sub.code} to reach 75%.",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = RoseError
                            )
                        }
                    }
                }
            }
        }
    }
}
