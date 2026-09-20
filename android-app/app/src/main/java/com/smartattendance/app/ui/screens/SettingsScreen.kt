package com.smartattendance.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.data.remote.RetrofitClient
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.ui.theme.RoseError
import com.smartattendance.app.ui.viewmodels.AttendanceViewModel
import com.smartattendance.app.ui.viewmodels.AuthViewModel
import com.smartattendance.app.ui.viewmodels.NetworkStatus

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    authViewModel: AuthViewModel,
    attendanceViewModel: AttendanceViewModel,
    onNavigateBack: () -> Unit,
    onLogout: () -> Unit
) {
    var notificationsEnabled by remember { mutableStateOf(true) }
    var biometricEnabled by remember { mutableStateOf(true) }
    var gatewayUrl by remember { mutableStateOf(RetrofitClient.getBaseUrlWithoutApi()) }
    var showIpDialog by remember { mutableStateOf(false) }

    val networkStatus by attendanceViewModel.networkStatus.collectAsState()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Settings") },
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
            Text("Classroom Gateway Configuration", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.outline)

            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("ESP32 Direct AP Status", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                text = when (networkStatus) {
                                    NetworkStatus.LOCAL_NETWORK, NetworkStatus.ONLINE -> "Connected to ESP32 (SMART-ATTENDANCE)"
                                    NetworkStatus.OFFLINE -> "Disconnected from ESP32 Access Point"
                                },
                                fontSize = 12.sp,
                                color = when (networkStatus) {
                                    NetworkStatus.LOCAL_NETWORK, NetworkStatus.ONLINE -> EmeraldAccent
                                    NetworkStatus.OFFLINE -> RoseError
                                }
                            )
                        }
                        IconButton(onClick = { attendanceViewModel.checkNetworkAndLoad() }) {
                            Icon(Icons.Default.Refresh, contentDescription = "Test Connection")
                        }
                    }

                    Divider(color = MaterialTheme.colorScheme.surfaceVariant)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("ESP32 Gateway Base URL", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text(RetrofitClient.getBaseUrl(), fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                        }
                        TextButton(onClick = { showIpDialog = true }) {
                            Text("Configure")
                        }
                    }

                    Divider(color = MaterialTheme.colorScheme.surfaceVariant)

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Wi-Fi Access Point Details:", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        Text("• SSID: SMART-ATTENDANCE", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                        Text("• Password: Smart@123", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                        Text("• Gateway IP: 192.168.4.1 (Port 80)", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                        Text("• Mode: Direct ESP32 Access Point (Zero Router / Zero Cloud)", fontSize = 11.sp, color = EmeraldAccent)
                    }
                }
            }

            Text("Preferences", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.outline)

            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("Biometric Authentication", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text("Enforce fingerprint/Face ID check-in", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                        }
                        Switch(checked = biometricEnabled, onCheckedChange = { biometricEnabled = it })
                    }

                    Divider(color = MaterialTheme.colorScheme.surfaceVariant)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("Class Reminders", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text("Alerts when attendance session opens", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
                        }
                        Switch(checked = notificationsEnabled, onCheckedChange = { notificationsEnabled = it })
                    }
                }
            }

            Spacer(modifier = Modifier.weight(1f))

            OutlinedButton(
                onClick = {
                    authViewModel.logout()
                    onLogout()
                },
                colors = ButtonDefaults.outlinedButtonColors(contentColor = RoseError),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                Icon(Icons.Default.ExitToApp, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text("LOGOUT", fontWeight = FontWeight.Bold)
            }
        }
    }

    if (showIpDialog) {
        var tempUrl by remember { mutableStateOf(gatewayUrl) }
        AlertDialog(
            onDismissRequest = { showIpDialog = false },
            title = { Text("Configure ESP32 Gateway URL") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "Enter the ESP32 Gateway base address.\nDefault is http://192.168.4.1",
                        fontSize = 12.sp
                    )
                    OutlinedTextField(
                        value = tempUrl,
                        onValueChange = { tempUrl = it },
                        label = { Text("Gateway Base URL") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        onClick = {
                            tempUrl = RetrofitClient.DEFAULT_ESP32_URL
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.surfaceVariant, contentColor = MaterialTheme.colorScheme.onSurfaceVariant),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Reset to Default (http://192.168.4.1)", fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    gatewayUrl = tempUrl
                    RetrofitClient.setBaseUrl(tempUrl)
                    attendanceViewModel.checkNetworkAndLoad()
                    showIpDialog = false
                }) {
                    Text("Save & Connect")
                }
            },
            dismissButton = {
                TextButton(onClick = { showIpDialog = false }) {
                    Text("Cancel")
                }
            }
        )
    }
}
