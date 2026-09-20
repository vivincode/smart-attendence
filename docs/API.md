# Smart Attendance System - API Specification

## 1. Overview & Connection Info

* **REST Base URL**: `http://localhost:5000` (or `http://192.168.4.1:5000` via ESP32 / LAN)
* **WebSocket URL**: `ws://localhost:5000`
* **Content-Type**: `application/json`
* **Authentication**: Bearer Token in `Authorization` header (`Authorization: Bearer <JWT_TOKEN>`)

---

## 2. Authentication Endpoints

### 2.1 User Login
Authenticates students, teachers, tutors, and administrators.

* **Method**: `POST`
* **Path**: `/api/auth/login`
* **Auth Required**: No

#### Request Body
```json
{
  "username": "25EC001",
  "password": "Demo@123"
}
```

#### Response (200 OK)
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "stu-25ec001",
    "username": "25EC001",
    "name": "Aadhavan K",
    "role": "STUDENT",
    "classId": "class-ece-c",
    "section": "ECE-C",
    "biometricEnabled": true
  }
}
```

---

### 2.2 Current User Profile
Returns currently authenticated user profile.

* **Method**: `GET`
* **Path**: `/api/auth/me`
* **Auth Required**: Yes (`Bearer <token>`)

#### Response (200 OK)
```json
{
  "success": true,
  "user": {
    "id": "stu-25ec001",
    "username": "25EC001",
    "name": "Aadhavan K",
    "role": "STUDENT",
    "classId": "class-ece-c",
    "section": "ECE-C",
    "rollNumber": "25EC001"
  }
}
```

---

## 3. Attendance Endpoints

### 3.1 Mark Attendance (Student)
Executes the 17-point validation engine and marks attendance for the active period.

* **Method**: `POST`
* **Path**: `/api/attendance`
* **Auth Required**: Yes (`STUDENT` role)

#### Request Body
```json
{
  "period": 2,
  "authenticationMethod": "BIOMETRIC",
  "deviceToken": "device-uuid-hardware-verified"
}
```

#### Response (200 OK)
```json
{
  "success": true,
  "message": "Attendance marked successfully.",
  "data": {
    "recordId": "att-25ec001-20260918-2",
    "studentId": "25EC001",
    "periodNumber": 2,
    "status": "PRESENT",
    "authenticationMethod": "BIOMETRIC",
    "markedAt": "2026-09-18T10:15:32.411Z",
    "presentCount": 43,
    "totalStudents": 58,
    "percentage": 74.14
  }
}
```

#### Error Response (400 Bad Request - Duplicate)
```json
{
  "success": false,
  "message": "Attendance already marked for Period 2 on 2026-09-18"
}
```

#### Error Response (400 Bad Request - Session Paused)
```json
{
  "success": false,
  "message": "Attendance session is currently paused by teacher"
}
```

---

### 3.2 Get Current Active Session
Fetches active period information, live present/absent counters, and student roster.

* **Method**: `GET`
* **Path**: `/api/attendance/session/current`
* **Query Parameters**:
  * `classId` (string, required): e.g. `class-ece-c`
  * `period` (number, optional): Period number (default: auto-detected from schedule)
* **Auth Required**: Yes

#### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "session": {
      "id": "ses-ecec-p2",
      "classId": "class-ece-c",
      "periodNumber": 2,
      "subject": "Electronic Circuits",
      "subjectCode": "EC302",
      "teacherName": "Dr. S. Ramanathan",
      "room": "EC-101",
      "status": "ACTIVE",
      "startedAt": "2026-09-18T10:00:00.000Z",
      "stats": {
        "totalStudents": 58,
        "presentCount": 42,
        "absentCount": 16,
        "percentage": 72.41
      }
    }
  }
}
```

---

### 3.3 Session Management (Teacher)

#### Start Attendance Session
* **Method**: `POST`
* **Path**: `/api/attendance/start`
* **Auth Required**: Yes (`TEACHER` or `ADMIN`)
* **Request Body**: `{ "classId": "class-ece-c", "periodNumber": 2 }`

#### Pause Attendance Session
* **Method**: `POST`
* **Path**: `/api/attendance/pause`
* **Auth Required**: Yes (`TEACHER` or `ADMIN`)
* **Request Body**: `{ "sessionId": "ses-ecec-p2" }`

#### Resume Attendance Session
* **Method**: `POST`
* **Path**: `/api/attendance/resume`
* **Auth Required**: Yes (`TEACHER` or `ADMIN`)
* **Request Body**: `{ "sessionId": "ses-ecec-p2" }`

#### Close Attendance Session
* **Method**: `POST`
* **Path**: `/api/attendance/close`
* **Auth Required**: Yes (`TEACHER` or `ADMIN`)
* **Request Body**: `{ "sessionId": "ses-ecec-p2" }`

---

### 3.4 Attendance History
Fetches attendance records for the logged-in student or entire section.

* **Method**: `GET`
* **Path**: `/api/attendance/history`
* **Query Parameters**:
  * `studentId` (string, optional)
  * `startDate` (YYYY-MM-DD, optional)
  * `endDate` (YYYY-MM-DD, optional)
* **Auth Required**: Yes

---

## 4. Timetable Management Endpoints

### 4.1 Get Active Published Timetable
* **Method**: `GET`
* **Path**: `/api/timetable`
* **Query Parameters**: `classId=class-ece-c`
* **Auth Required**: Yes

#### Response (200 OK)
```json
{
  "success": true,
  "data": {
    "version": {
      "id": "tv-v1-eccc",
      "version_number": 1,
      "status": "PUBLISHED",
      "created_at": "2026-09-01T08:00:00.000Z"
    },
    "entries": [
      {
        "id": "tte-001",
        "day": "Monday",
        "period_number": 1,
        "subject_name": "Digital Logic Design",
        "subject_code": "EC301",
        "teacher_name": "Dr. K. Swaminathan",
        "room": "EC-101"
      }
    ]
  }
}
```

---

### 4.2 Save Timetable Draft (Tutor)
* **Method**: `POST`
* **Path**: `/api/timetable/draft`
* **Auth Required**: Yes (`TUTOR` or `ADMIN`)

#### Request Body
```json
{
  "classId": "class-ece-c",
  "notes": "Updated Friday afternoon lab allocation",
  "entries": [
    {
      "day": "Friday",
      "period_number": 5,
      "subject_id": "sub-ec306",
      "teacher_id": "t-002",
      "room": "VLSI-LAB"
    }
  ]
}
```

---

### 4.3 Publish Timetable Version (Tutor)
Promotes the current draft to `PUBLISHED`, archives previous version, increments version number, and broadcasts WebSocket update.

* **Method**: `POST`
* **Path**: `/api/timetable/publish`
* **Auth Required**: Yes (`TUTOR` or `ADMIN`)
* **Request Body**: `{ "classId": "class-ece-c" }`

---

### 4.4 Get Timetable Version History
* **Method**: `GET`
* **Path**: `/api/timetable/versions`
* **Query Parameters**: `classId=class-ece-c`
* **Auth Required**: Yes

---

### 4.5 Restore Version as New Version (Tutor)
Clones an archived timetable version into a brand-new version, ensuring past attendance history remains completely untouched.

* **Method**: `POST`
* **Path**: `/api/timetable/restore/:versionId`
* **Auth Required**: Yes (`TUTOR` or `ADMIN`)
* **Request Body**: `{ "classId": "class-ece-c" }`

---

## 5. Reports & Analytics Endpoints

### 5.1 Daily Attendance Report
* **Method**: `GET`
* **Path**: `/api/reports/daily`
* **Query Parameters**: `classId=class-ece-c&date=2026-09-18`
* **Auth Required**: Yes (`TEACHER`, `TUTOR`, `ADMIN`)

---

### 5.2 58-Student Roster Analytics
* **Method**: `GET`
* **Path**: `/api/reports/student`
* **Query Parameters**: `classId=class-ece-c`
* **Auth Required**: Yes

#### Response (200 OK)
```json
{
  "success": true,
  "count": 58,
  "data": [
    {
      "studentId": "25EC001",
      "name": "Aadhavan K",
      "totalClasses": 40,
      "attended": 38,
      "percentage": 95.0,
      "status": "ELIGIBLE"
    }
  ]
}
```

---

### 5.3 Export Attendance Records to CSV
* **Method**: `GET`
* **Path**: `/api/reports/export/csv`
* **Query Parameters**: `classId=class-ece-c`
* **Response Content-Type**: `text/csv`
* **Headers**: `Content-Disposition: attachment; filename="attendance-class-ece-c.csv"`

---

## 6. ESP32 & System Health Endpoints

### 6.1 Gateway Health
* **Method**: `GET`
* **Path**: `/api/health`
* **Auth Required**: No

#### Response (200 OK)
```json
{
  "status": "ok",
  "timestamp": "2026-09-18T10:15:32.411Z",
  "device": "ESP32",
  "class": "ECE-C",
  "network": "LOCAL_STANDALONE",
  "dbStatus": "CONNECTED"
}
```

---

### 6.2 Admin Audit Logs
* **Method**: `GET`
* **Path**: `/api/admin/audit-logs`
* **Query Parameters**: `limit=50&offset=0`
* **Auth Required**: Yes (`ADMIN` role)

#### Response (200 OK)
```json
{
  "success": true,
  "count": 50,
  "data": [
    {
      "id": "log-001",
      "action": "ATTENDANCE_MARKED",
      "userId": "25EC001",
      "ipAddress": "192.168.4.15",
      "details": "Marked attendance for Period 2 via BIOMETRIC",
      "createdAt": "2026-09-18T10:15:32.411Z"
    }
  ]
}
```
