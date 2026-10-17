package com.smartattendance.app.ui.screens

import android.content.Intent
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.ui.theme.EmeraldAccent
import com.smartattendance.app.util.WifiDisconnectionHelper

@Composable
fun AttendanceSuccessScreen(
    studentCode: String,
    subject: String,
    period: Int,
    time: String,
    sessionWindow: String,
    authMethod: String,
    showDisconnectPrompt: Boolean = false,
    onDismissDisconnectPrompt: () -> Unit = {},
    onNavigateHome: () -> Unit
) {
    val context = LocalContext.current
    var localDialogDismissed by remember { mutableStateOf(false) }

    // Dialog matching exact specification:
    // Attendance Marked Successfully!
    // Your attendance has been recorded.
    // Please disconnect from Smart Attendance Wi-Fi to allow the next student to connect.
    // Buttons: Disconnect Wi-Fi | Later
    if (showDisconnectPrompt && !localDialogDismissed) {
        AlertDialog(
            onDismissRequest = {
                localDialogDismissed = true
                onDismissDisconnectPrompt()
            },
            icon = {
                Icon(
                    imageVector = Icons.Default.WifiOff,
                    contentDescription = null,
                    tint = EmeraldAccent,
                    modifier = Modifier.size(36.dp)
                )
            },
            title = {
                Text(
                    text = "Attendance Marked Successfully!",
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    textAlign = TextAlign.Center
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Your attendance has been recorded.",
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = "Please disconnect from Smart Attendance Wi-Fi to allow the next student to connect.",
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        localDialogDismissed = true
                        onDismissDisconnectPrompt()
                        WifiDisconnectionHelper.disconnectFromClassroomWifi(context)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldAccent)
                ) {
                    Text("Disconnect Wi-Fi", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        localDialogDismissed = true
                        onDismissDisconnectPrompt()
                    }
                ) {
                    Text("Later", fontWeight = FontWeight.Medium)
                }
            }
        )
    }

    Scaffold { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(20.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Card(
                colors = CardDefaults.cardColors(containerColor = EmeraldAccent.copy(alpha = 0.15f)),
                shape = MaterialTheme.shapes.extraLarge,
                modifier = Modifier.size(80.dp)
            ) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.CheckCircle,
                        contentDescription = "Success",
                        tint = EmeraldAccent,
                        modifier = Modifier.size(48.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            Text(
                text = "✓ Attendance Marked",
                fontSize = 22.sp,
                fontWeight = FontWeight.ExtraBold,
                color = EmeraldAccent
            )

            Text(
                text = "Your attendance has been recorded successfully on the authoritative classroom gateway.",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
            )

            Spacer(modifier = Modifier.height(16.dp))

            // Confirmation Receipt Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    ReceiptRow(label = "Register No:", value = studentCode, isBold = true)
                    ReceiptRow(label = "Subject:", value = subject, isBold = true)
                    ReceiptRow(label = "Period:", value = "Period $period", isBold = true)
                    ReceiptRow(label = "Session Window:", value = sessionWindow, isBold = true)
                    ReceiptRow(label = "Recorded Time:", value = time)
                    ReceiptRow(
                        label = "Authentication:",
                        value = "Biometric (ECDSA Signed)",
                        valueColor = EmeraldAccent,
                        isBold = true
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Wi-Fi Disconnect Guidance Card
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Default.WifiOff,
                        contentDescription = "Disconnect Wi-Fi",
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(28.dp)
                    )
                    Spacer(modifier = Modifier.width(12.dp))
                    Column {
                        Text(
                            text = "Free Gateway Connection",
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onPrimaryContainer
                        )
                        Text(
                            text = "Please disconnect from Smart Attendance Wi-Fi (ATTENDANCE-GATEWAY) so your classmates can connect.",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f),
                            lineHeight = 15.sp
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Disconnect Wi-Fi CTA Button
            OutlinedButton(
                onClick = {
                    WifiDisconnectionHelper.disconnectFromClassroomWifi(context)
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
            ) {
                Icon(
                    imageVector = Icons.Default.WifiOff,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Text("DISCONNECT WI-FI / OPEN SETTINGS", fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
            }

            Spacer(modifier = Modifier.height(10.dp))

            Button(
                onClick = onNavigateHome,
                shape = MaterialTheme.shapes.large,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Text("DONE • BACK TO HOME", fontWeight = FontWeight.Bold, fontSize = 13.sp)
            }
        }
    }
}

@Composable
private fun ReceiptRow(
    label: String,
    value: String,
    valueColor: androidx.compose.ui.graphics.Color = androidx.compose.ui.graphics.Color.Unspecified,
    isBold: Boolean = false
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            fontSize = 13.sp,
            color = MaterialTheme.colorScheme.outline
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = value,
            fontSize = 13.sp,
            fontWeight = if (isBold) FontWeight.Bold else FontWeight.Medium,
            color = if (valueColor != androidx.compose.ui.graphics.Color.Unspecified) valueColor else MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            textAlign = TextAlign.End,
            modifier = Modifier.weight(1f)
        )
    }
}
