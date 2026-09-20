package com.smartattendance.app.ui.viewmodels

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.smartattendance.app.data.local.TimetableEntity
import com.smartattendance.app.data.repository.AttendanceRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class TimetableViewModel(private val repository: AttendanceRepository) : ViewModel() {

    private val _selectedDay = MutableStateFlow("Monday")
    val selectedDay: StateFlow<String> = _selectedDay.asStateFlow()

    val days = listOf("Monday", "Tuesday", "Wednesday", "Thursday", "Friday")

    fun selectDay(day: String) {
        _selectedDay.value = day
    }

    fun getTimetableForDay(day: String) = repository.getTimetableForDay(day)

    fun refreshTimetable() {
        viewModelScope.launch {
            repository.refreshTimetable()
        }
    }
}
