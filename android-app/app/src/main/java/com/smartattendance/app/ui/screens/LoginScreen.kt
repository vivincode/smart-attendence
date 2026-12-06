package com.smartattendance.app.ui.screens

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Router
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.smartattendance.app.data.remote.RetrofitClient
import com.smartattendance.app.security.DeviceBindingManager
import com.smartattendance.app.ui.theme.*
import com.smartattendance.app.ui.viewmodels.AuthUiState
import com.smartattendance.app.ui.viewmodels.AuthViewModel

/**
 * Neo-brutalist student login: navy stage, white form card with hard cyan shadow,
 * mono uppercase labels, green primary action. Auth logic is unchanged.
 */
@Composable
fun LoginScreen(
    viewModel: AuthViewModel,
    onLoginSuccess: () -> Unit
) {
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    var registerNumber by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var showIpDialog by remember { mutableStateOf(false) }
    var currentGatewayUrl by remember { mutableStateOf(RetrofitClient.getBaseUrlWithoutApi()) }

    val deviceInstallationId = remember {
        DeviceBindingManager.getDeviceInstallationId(context)
    }

    val uiState by viewModel.uiState.collectAsState()
    val scrollState = rememberScrollState()

    LaunchedEffect(uiState) {
        if (uiState is AuthUiState.Success) {
            onLoginSuccess()
        }
    }

    val canSubmit = uiState !is AuthUiState.Loading &&
        registerNumber.isNotBlank() &&
        password.isNotBlank()

    val doLogin = {
        if (canSubmit) {
            focusManager.clearFocus()
            viewModel.login(registerNumber.trim(), password, deviceInstallationId)
        }
    }

    Scaffold(containerColor = NavyDeep) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .imePadding(),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 480.dp)
                    .verticalScroll(scrollState)
                    .padding(horizontal = 22.dp, vertical = 20.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.Start
            ) {
                BrutalTag("Student Portal · Local Network")

                Spacer(modifier = Modifier.height(14.dp))

                Text(
                    text = "SMART",
                    fontSize = 40.sp,
                    fontWeight = FontWeight.Black,
                    color = Color.White,
                    letterSpacing = (-0.5).sp,
                    lineHeight = 42.sp
                )
                Box {
                    // Outlined heading: stroked cyan text
                    Text(
                        text = "ATTENDANCE",
                        fontSize = 40.sp,
                        fontWeight = FontWeight.Black,
                        letterSpacing = (-0.5).sp,
                        lineHeight = 42.sp,
                        maxLines = 1,
                        style = TextStyle(
                            color = BrutalCyan,
                            drawStyle = Stroke(width = 3f, miter = 8f)
                        )
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                MonoLabel(
                    text = "Classroom Portal  ·  Offline Node",
                    color = Color(0xFFB4BDD8),
                    size = 12.sp
                )

                Spacer(modifier = Modifier.height(26.dp))

                BrutalCard(
                    modifier = Modifier.fillMaxWidth(),
                    shadowColor = BrutalCyan,
                    shadow = 6.dp,
                    contentPadding = 18.dp
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        AnimatedVisibility(
                            visible = uiState is AuthUiState.Error,
                            enter = fadeIn(),
                            exit = fadeOut()
                        ) {
                            if (uiState is AuthUiState.Error) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(StatusErrorBg)
                                        .border(2.dp, StatusError)
                                        .padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.ErrorOutline,
                                        contentDescription = null,
                                        tint = StatusError,
                                        modifier = Modifier.size(20.dp)
                                    )
                                    Text(
                                        text = (uiState as AuthUiState.Error).message,
                                        color = StatusError,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        lineHeight = 17.sp,
                                        modifier = Modifier.weight(1f)
                                    )
                                }
                            }
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            MonoLabel("Register Number:")
                            BrutalTextField(
                                value = registerNumber,
                                onValueChange = { registerNumber = it.uppercase() },
                                placeholder = "e.g. 715523104001",
                                leading = {
                                    Icon(Icons.Default.Badge, null, tint = Ink, modifier = Modifier.size(22.dp))
                                },
                                keyboardOptions = KeyboardOptions(
                                    capitalization = KeyboardCapitalization.Characters,
                                    keyboardType = KeyboardType.Ascii,
                                    imeAction = ImeAction.Next
                                ),
                                keyboardActions = KeyboardActions(
                                    onNext = { focusManager.moveFocus(FocusDirection.Down) }
                                )
                            )
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            MonoLabel("Password:")
                            BrutalTextField(
                                value = password,
                                onValueChange = { password = it },
                                placeholder = "Enter student password",
                                leading = {
                                    Icon(Icons.Default.Lock, null, tint = Ink, modifier = Modifier.size(22.dp))
                                },
                                trailing = {
                                    IconButton(onClick = { passwordVisible = !passwordVisible }) {
                                        Icon(
                                            imageVector = if (passwordVisible) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                            contentDescription = if (passwordVisible) "Hide password" else "Show password",
                                            tint = Ink,
                                            modifier = Modifier.size(22.dp)
                                        )
                                    }
                                },
                                visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                                keyboardOptions = KeyboardOptions(
                                    keyboardType = KeyboardType.Password,
                                    imeAction = ImeAction.Done
                                ),
                                keyboardActions = KeyboardActions(onDone = { doLogin() })
                            )
                        }

                        Spacer(modifier = Modifier.height(4.dp))

                        BrutalButton(
                            text = if (uiState is AuthUiState.Loading) "Signing in..." else "Sign In",
                            onClick = { doLogin() },
                            enabled = canSubmit,
                            loading = uiState is AuthUiState.Loading,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }

                Spacer(modifier = Modifier.height(24.dp))

                // ESP32 gateway strip
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(NavyRaised)
                        .border(2.dp, Color(0xFF3B4A7A))
                        .padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Router,
                        contentDescription = null,
                        tint = BrutalGreen,
                        modifier = Modifier.size(18.dp)
                    )
                    Text(
                        text = "ESP32: $currentGatewayUrl",
                        fontFamily = Mono,
                        fontSize = 12.sp,
                        color = Color(0xFFD5DAEE),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = { showIpDialog = true },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                        modifier = Modifier.height(34.dp)
                    ) {
                        Text(
                            text = "CONFIG",
                            fontFamily = Mono,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.sp,
                            color = BrutalCyan
                        )
                    }
                }
            }
        }
    }

    if (showIpDialog) {
        var tempUrl by remember { mutableStateOf(currentGatewayUrl) }
        AlertDialog(
            onDismissRequest = { showIpDialog = false },
            shape = RoundedCornerShape(0.dp),
            containerColor = Color.White,
            modifier = Modifier.border(3.dp, Ink),
            title = {
                Text(
                    text = "CONFIGURE ESP32 LAN IP",
                    fontWeight = FontWeight.Black,
                    fontSize = 18.sp,
                    color = Ink
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        text = "Enter the local IP address assigned to the ESP32 node by your classroom router (from Arduino Serial Monitor).\nExample: 192.168.31.36",
                        fontSize = 13.sp,
                        color = TextSecondary,
                        lineHeight = 18.sp
                    )
                    MonoLabel("ESP32 LAN IP address:")
                    BrutalTextField(
                        value = tempUrl,
                        onValueChange = { tempUrl = it },
                        placeholder = "e.g. 192.168.31.36"
                    )
                    BrutalButton(
                        text = "Reset to default",
                        onClick = { tempUrl = RetrofitClient.DEFAULT_ESP32_URL },
                        container = Color.White,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                BrutalButton(
                    text = "Save",
                    onClick = {
                        currentGatewayUrl = tempUrl.trim()
                        RetrofitClient.setBaseUrl(tempUrl, context)
                        showIpDialog = false
                    }
                )
            },
            dismissButton = {
                TextButton(onClick = { showIpDialog = false }) {
                    Text("CANCEL", fontFamily = Mono, fontWeight = FontWeight.Bold, color = Ink)
                }
            }
        )
    }
}
