package com.smartattendance.app.data.local

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "cached_attendance")
data class AttendanceEntity(
    @PrimaryKey val id: String,
    val studentId: String,
    val subjectName: String,
    val subjectCode: String,
    val date: String,
    val period: Int,
    val status: String,
    val timestamp: String,
    val authenticationMethod: String,
    val timetableVersion: Int
)

@Entity(tableName = "cached_timetable")
data class TimetableEntity(
    @PrimaryKey val id: String,
    val day: String,
    val periodNumber: Int,
    val subjectName: String,
    val subjectCode: String,
    val teacherName: String,
    val room: String,
    val startTime: String,
    val endTime: String,
    val timetableVersion: Int
)

@Entity(tableName = "student_profile")
data class StudentProfileEntity(
    @PrimaryKey val studentId: String,
    val name: String,
    val email: String,
    val className: String,
    val rollNumber: Int,
    val biometricEnabled: Boolean,
    val token: String
)
