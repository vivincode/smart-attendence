package com.smartattendance.app.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface AttendanceDao {
    // Attendance
    @Query("SELECT * FROM cached_attendance ORDER BY date DESC, period ASC")
    fun getAllAttendanceFlow(): Flow<List<AttendanceEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAttendanceList(records: List<AttendanceEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAttendanceRecord(record: AttendanceEntity)

    @Query("DELETE FROM cached_attendance WHERE studentId = :studentId")
    suspend fun clearStudentAttendance(studentId: String)

    @Query("DELETE FROM cached_attendance")
    suspend fun clearAllAttendance()

    // Timetable
    @Query("SELECT * FROM cached_timetable WHERE day = :day ORDER BY periodNumber ASC")
    fun getTimetableForDay(day: String): Flow<List<TimetableEntity>>

    @Query("SELECT * FROM cached_timetable ORDER BY day, periodNumber ASC")
    fun getAllTimetable(): Flow<List<TimetableEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertTimetable(entries: List<TimetableEntity>)

    @Query("DELETE FROM cached_timetable")
    suspend fun clearTimetable()

    // Profile
    @Query("SELECT * FROM student_profile LIMIT 1")
    fun getProfileFlow(): Flow<StudentProfileEntity?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveProfile(profile: StudentProfileEntity)

    @Query("DELETE FROM student_profile")
    suspend fun clearProfile()
}
