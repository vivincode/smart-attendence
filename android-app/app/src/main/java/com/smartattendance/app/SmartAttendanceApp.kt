package com.smartattendance.app

import android.app.Application
import com.smartattendance.app.data.local.AppDatabase
import com.smartattendance.app.data.remote.RetrofitClient
import com.smartattendance.app.data.repository.AttendanceRepository

class SmartAttendanceApp : Application() {
    lateinit var database: AppDatabase
        private set
    lateinit var repository: AttendanceRepository
        private set

    override fun onCreate() {
        super.onCreate()
        RetrofitClient.init(this)
        database = AppDatabase.getDatabase(this)
        repository = AttendanceRepository(database.attendanceDao())
    }
}
