package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Security
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.SkyPrimary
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
                title = { Text("Student Profile & Device Key", fontWeight = FontWeight.Bold) },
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
                .verticalScroll(scrollState)
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Card(
                colors = CardDefaults.cardColors(containerColor = SkyPrimary.copy(alpha = 0.12f)),
                shape = MaterialTheme.shapes.extraLarge,
                modifier = Modifier.size(88.dp)
            ) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.Person,
                        contentDescription = null,
                        tint = SkyPrimary,
                        modifier = Modifier.size(48.dp)
                    )
                }
            }

            Text(
                text = profile?.name ?: "Student",
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )

            Text(
                text = "Department of Electronics and Communication Engineering",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.outline,
                textAlign = TextAlign.Center
            )

            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    ProfileField(label = "Register / Roll Number", value = profile?.studentId ?: "--")
                    ProfileField(label = "Class Section & Venue", value = "${profile?.className ?: "ECE-C"} • Room E4-403")
                    ProfileField(label = "Class Roster Serial No", value = "#${profile?.rollNumber ?: "--"} (of 59)")
                    ProfileField(label = "College Email", value = profile?.email ?: "--")
                    ProfileField(label = "Academic Year & Semester", value = "2026-2027 (Odd Sem • I Semester BE ECE)")
                }
            }

            // Cryptographic Device Binding Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Default.Security, contentDescription = null, tint = SkyPrimary)
                        Text(
                            text = "Cryptographic Device Binding",
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp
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
                            color = SkyPrimary,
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
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = if (isRegistering) "REGISTERING DEVICE..." else "REGISTER THIS DEVICE",
                                fontWeight = FontWeight.Bold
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
    Column {
        Text(text = label, fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
        Text(
            text = value,
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (isGreen) EmeraldAccent else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.padding(top = 2.dp)
        )
    }
}
