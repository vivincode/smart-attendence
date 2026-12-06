package com.smartattendance.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Security
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.*
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import com.smartattendance.app.ui.viewmodels.AuthViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(
    authViewModel: AuthViewModel,
    attendanceViewModel: AttendanceViewModel,
    onNavigateBack: () -> Unit
) {
    val context = LocalContext.current
    val profile by authViewModel.cachedProfile.collectAsState(initial = null)
    val deviceBindingState by attendanceViewModel.deviceBindingState.collectAsState()
    val isRegistering by attendanceViewModel.isRegisteringDevice.collectAsState()
    var statusToast by remember { mutableStateOf<String?>(null) }
    val scrollState = rememberScrollState()

    LaunchedEffect(profile?.studentId) {
        val regNo = profile?.studentId
        if (!regNo.isNullOrBlank()) {
            attendanceViewModel.syncDeviceBindingStatus(context, regNo)
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "Student Profile",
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
                .verticalScroll(scrollState)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Profile Header
            Surface(
                color = PrimaryBlueContainer,
                shape = CircleShape,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.size(76.dp)
            ) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.Person,
                        contentDescription = null,
                        tint = PrimaryBlue,
                        modifier = Modifier.size(40.dp)
                    )
                }
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text(
                    text = profile?.name ?: "Student",
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center
                )
                Text(
                    text = "PSG iTech • Department of ECE",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
            }

            // Academic Info Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                shape = MaterialTheme.shapes.large,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.5.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "Academic Credentials",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    ProfileField(label = "Register / Roll Number", value = profile?.studentId ?: "--")
                    ProfileField(label = "Class Section & Venue", value = "${profile?.className ?: "ECE-C"} • Room E4-403")
                    ProfileField(label = "Class Roster Serial No", value = "#${profile?.rollNumber ?: "--"} (of 59)")
                    ProfileField(label = "College Email", value = profile?.email ?: "--")
                    ProfileField(label = "Academic Year", value = "2026-2027 (Odd Semester)")
                }
            }

            // Cryptographic Device Binding Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                shape = MaterialTheme.shapes.large,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                elevation = CardDefaults.cardElevation(defaultElevation = 0.5.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Security,
                            contentDescription = null,
                            tint = PrimaryBlue,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = "Hardware Key Binding",
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                    }

                    val status = deviceBindingState?.status ?: "NOT_REGISTERED"
                    ProfileField(
                        label = "Device Binding Status",
                        value = status,
                        isGreen = status == "ACTIVE"
                    )
                    ProfileField(
                        label = "Device Binding ID",
                        value = deviceBindingState?.deviceBindingId ?: "Not Bound"
                    )
                    ProfileField(
                        label = "Physical Installation ID",
                        value = deviceBindingState?.deviceInstallationId ?: "--"
                    )
                    ProfileField(
                        label = "Key Algorithm & Security Level",
                        value = "${deviceBindingState?.keyAlgorithm ?: "SHA256withECDSA"} (${deviceBindingState?.securityLevel ?: "KEYSTORE"})"
                    )
                    ProfileField(
                        label = "Device Model & App Version",
                        value = "${deviceBindingState?.deviceModel ?: "--"} • v${deviceBindingState?.appVersion ?: "2.0.0"}"
                    )
                    ProfileField(
                        label = "Registered At",
                        value = deviceBindingState?.registeredAt ?: "--"
                    )

                    if (statusToast != null) {
                        Text(
                            text = statusToast!!,
                            fontSize = 12.sp,
                            color = PrimaryBlue,
                            fontWeight = FontWeight.Medium
                        )
                    }

                    if (status == "NOT_REGISTERED" || status == "REVOKED") {
                        Button(
                            onClick = {
                                attendanceViewModel.registerCurrentDevice(context, profile?.studentId) { _, msg ->
                                    statusToast = msg
                                }
                            },
                            enabled = !isRegistering,
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = PrimaryBlue),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = if (isRegistering) "Registering Device..." else "Register Device Key",
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfileField(label: String, value: String, isGreen: Boolean = false) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(text = label, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (isGreen) StatusSuccess else MaterialTheme.colorScheme.onSurface
        )
    }
}
