package com.smartattendance.app.ui.viewmodels

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartattendance.app.data.local.StudentProfileEntity
import com.smartattendance.app.data.remote.RetrofitClient
import com.smartattendance.app.data.repository.AttendanceRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed interface AuthUiState {
    object Idle : AuthUiState
    object Loading : AuthUiState
    data class Success(
        val studentId: String,
        val name: String,
        val deviceBindingStatus: String = "NOT_REGISTERED",
        val deviceBindingId: String? = null,
        val isCurrentDeviceBound: Boolean = false
    ) : AuthUiState
    data class Error(val message: String) : AuthUiState
}

/**
 * Student Authentication ViewModel.
 * Authenticates strictly using Register Number + Password against the classroom server / ESP32 gateway.
 * Biometric is NEVER used for login; biometric + hardware Keystore signing is used only for attendance verification.
 */
class AuthViewModel(private val repository: AttendanceRepository) : ViewModel() {

    private val _uiState = MutableStateFlow<AuthUiState>(AuthUiState.Idle)
    val uiState: StateFlow<AuthUiState> = _uiState.asStateFlow()

    val cachedProfile = repository.cachedProfile

    fun login(registerNumber: String, password: String, deviceInstallationId: String? = null) {
        viewModelScope.launch {
            val trimmedId = registerNumber.trim().uppercase()
            val trimmedPass = password.trim()

            if (trimmedId.isEmpty() || trimmedPass.isEmpty()) {
                _uiState.value = AuthUiState.Error("Please enter both your Register Number and Password.")
                return@launch
            }

            _uiState.value = AuthUiState.Loading

            val loginRes = repository.login(trimmedId, trimmedPass, deviceInstallationId)
            if (loginRes.isSuccess) {
                val body = loginRes.getOrNull()!!
                val user = body.user
                val resolvedId = user?.studentId ?: user?.registerNumber ?: user?.username ?: trimmedId
                val resolvedName = user?.name ?: "Student $resolvedId"
                val rollNum = user?.rollNumber ?: (resolvedId.takeLast(3).toIntOrNull()?.let { if (it >= 119) it - 118 else it } ?: 1)
                val token = body.token ?: "local-classroom-jwt"

                val profile = StudentProfileEntity(
                    studentId = resolvedId,
                    name = resolvedName,
                    email = user?.email ?: "${resolvedId.lowercase()}@psgitech.ac.in",
                    className = user?.className ?: "ECE-C",
                    rollNumber = rollNum,
                    biometricEnabled = true,
                    token = token
                )

                RetrofitClient.setAuthToken(token)
                repository.saveProfile(profile)

                _uiState.value = AuthUiState.Success(
                    studentId = profile.studentId,
                    name = profile.name,
                    deviceBindingStatus = user?.deviceBindingStatus ?: "NOT_REGISTERED",
                    deviceBindingId = user?.deviceBindingId ?: user?.boundDeviceId,
                    isCurrentDeviceBound = user?.isCurrentDeviceBound ?: false
                )
            } else {
                val errMsg = loginRes.exceptionOrNull()?.message
                    ?: "Authentication failed. Please check your Register Number, Password, and classroom Wi-Fi connection."
                _uiState.value = AuthUiState.Error(errMsg)
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            RetrofitClient.setAuthToken(null)
            repository.clearSession()
            _uiState.value = AuthUiState.Idle
        }
    }
}
