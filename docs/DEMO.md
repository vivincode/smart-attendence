# End-to-End Demonstration Guide

This guide details the complete **16-Step Verification Scenario** showcasing all core architectural pillars:
* Zero-Cloud Standalone Local Operation
* Native Hardware Biometric Attendance Marking
* Real-Time Synchronous WebSocket Roster & Counters (42 &rarr; 43)
* Session Lifecycle State Machine (`ACTIVE` &harr; `PAUSED`)
* Timetable Immutability, Versioning, and Safe Restoration
* ESP32 Gateway Monitoring and Tamper-Evident Audit Logging

---

## 🎯 Quick Demo Credentials

| Role | Username | Password | Default Initial State |
| :--- | :--- | :--- | :--- |
| **Student** | `25EC001` | `Demo@123` | First roll number in ECE-C; ready to mark Period 2 |
| **Teacher** | `TEACHER001` | `Demo@123` | Dr. S. Ramanathan; hosting active Period 2 session |
| **Tutor** | `TUTOR001` | `Demo@123` | Dr. K. Swaminathan; ECE-C Class Tutor (Timetable owner) |
| **Admin** | `ADMIN001` | `Demo@123` | System Administrator (ESP32 Hardware & Audit Monitor) |

---

## 📋 The 16-Step Demonstration Walkthrough

### Phase 1: Student Biometric Attendance & Teacher Real-Time Roster

#### Step 1: Student Login
1. Open the Student Portal (`http://localhost:5173` or Android app).
2. Enter username `25EC001` and password `Demo@123` (or click the **"Quick Demo: Student"** button).
3. The app authenticates locally with the backend and returns the student's profile for **Aadhavan K** (Class: `ECE-C`).
4. **Verification**: Network badge displays `LOCAL NETWORK (OFFLINE-READY)`.

#### Step 2: View Current Class
1. The student navigates to the **Current Period** screen.
2. The UI renders the active academic slot:
   * **Period**: Period 2 (10:00 – 10:50 AM)
   * **Subject**: Electronic Circuits (`EC302`)
   * **Faculty**: Dr. S. Ramanathan
   * **Room**: `EC-101`
   * **Session Status**: `ACTIVE`
   * **Current Attendance**: 42 / 58 Students Present (72.4%)

#### Step 3: Biometric Authentication Prompt
1. Tap the primary action button: **"Mark Attendance with Biometrics"**.
2. **On Android**: The OS summons the native `BiometricPrompt` dialog (Fingerprint / Face Unlock).
3. **On Web Dashboard**: A modal simulates the hardware biometric verification handshake.
4. Provide biometric authentication. The device hardware enclave verifies the user locally.
5. **Verification**: No raw biometric template leaves the hardware enclave; the client receives a cryptographic approval token.

#### Step 4: Confirm Attendance Marking
1. The client dispatches `POST /api/attendance` with `authenticationMethod: "BIOMETRIC"`.
2. The backend 17-point validation engine verifies:
   * Student `25EC001` belongs to ECE-C.
   * Period 2 session is currently `ACTIVE`.
   * No prior attendance marked for `25EC001` today.
   * Biometric verification flag is valid.
3. The database inserts a new row in `attendance_records` locked to `timetable_version_id: "tv-v1-eccc"`.
4. **Verification**: Student sees a green confirmation badge: *"Attendance Confirmed: PRESENT at 10:15 AM"*.

#### Step 5: Real-Time Teacher Counter Increment (42 &rarr; 43)
1. Open the **Teacher Dashboard** in a parallel browser window (`TEACHER001` / `Demo@123`).
2. Without refreshing the page, observe the live session counter:
   * **Previous**: 42 Present (72.4%)
   * **New**: **43 Present (74.1%)**
3. **Verification**: The increment happens synchronously via native WebSockets (`ATTENDANCE_MARKED` event) within < 50 milliseconds.

#### Step 6: Live Student Roster Inspection
1. On the Teacher Dashboard, scroll to the **Student Attendance Roster** table.
2. Search or filter by `25EC001` or name `Aadhavan K`.
3. **Verification**: Row displays `Status: PRESENT`, `Time: 10:15 AM`, `Method: BIOMETRIC (Hardware Verified)`.

---

### Phase 2: Teacher Session Controls

#### Step 7: Teacher Pauses the Session
1. On the Teacher Dashboard, click the **"Pause Session"** button.
2. A WebSocket event (`SESSION_UPDATE: PAUSED`) is broadcast immediately.
3. Switch back to the Student view:
   * The status badge turns amber: **"SESSION PAUSED"**.
   * The "Mark Attendance" button is immediately disabled.
4. If a student attempts to force an attendance request:
   * Backend returns HTTP `400 Bad Request`: *"Attendance session is currently paused by teacher"*.

#### Step 8: Teacher Resumes the Session
1. On the Teacher Dashboard, click **"Resume Session"**.
2. The session transitions from `PAUSED` back to `ACTIVE`.
3. The student screen re-enables the attendance submission flow.

---

### Phase 3: Tutor Timetable Versioning & Immutability

#### Step 9: Tutor Login & Timetable Manager
1. Log out or open a new incognito window and log in as `TUTOR001` / `Demo@123`.
2. Navigate to the **Timetable Manager** tab.
3. The current active schedule (**Version 1 - Published**) is displayed in a visual Monday–Friday grid.

#### Step 10: Edit Draft Timetable
1. Tutors can reallocate periods or assign faculty.
2. In the draft editor:
   * Change Friday Period 5 from *Digital Signal Processing* to *VLSI Design Lab* (`VLSI-LAB`).
3. Click **"Save Draft"**.
4. **Verification**: The draft is saved with `status = 'DRAFT'`. Current classroom sessions continue running unaffected on Version 1.

#### Step 11: Publish Timetable Version 2
1. Click **"Publish Timetable"**.
2. Confirm publication modal dialog.
3. The backend:
   * Archives Version 1 (`status = 'ARCHIVED'`).
   * Promotes the draft to **Version 2** (`status = 'PUBLISHED'`).
   * Increments the published version number to `2`.

#### Step 12: Real-Time Version Update Notification
1. Connected Student and Teacher dashboards receive a `TIMETABLE_PUBLISHED` WebSocket event.
2. The timetable viewer updates dynamically to show **Timetable Version 2**.

#### Step 13: Verify Historical Attendance Immutability
1. Navigate to the **Reports & Attendance History** tab.
2. Query attendance records from previous days.
3. Inspect the record details:
   * Even though the active timetable is now Version 2, past records retain their original reference: `timetable_version_id = 'tv-v1-eccc'`.
4. **Verification**: Historical subjects, room assignments, and faculty listings remain strictly intact and cannot be altered retrospectively.

#### Step 14: Restore Version 1 as New Version 3
1. In the Timetable Version History drawer, locate **Version 1**.
2. Click **"Restore this Version"**.
3. **Verification**: The system does **not** un-archive or overwrite Version 1. Instead, it creates **Version 3 (Cloned from Version 1)** and publishes it. Historical data remains 100% immutable.

---

### Phase 4: Hardware Monitoring & Audit Security

#### Step 15: Admin ESP32 Gateway Monitor
1. Log in as `ADMIN001` / `Demo@123`.
2. Navigate to the **Hardware Gateway** tab.
3. Inspect the live ESP32 status card:
   * **Device ID**: `ESP32-ECEC-01`
   * **MAC Address**: `24:6F:28:A1:B2:C3`
   * **Assigned IP**: `192.168.4.1` (SoftAP Gateway)
   * **Status**: `ONLINE / ACTIVE`
   * **Uptime / Health**: `OK`

#### Step 16: Review Audit Trail
1. Navigate to the **Audit Logs** tab.
2. Review the chronological, tamper-evident log stream:
   * `LOGIN`: User `25EC001` authenticated from `192.168.4.15`
   * `ATTENDANCE_MARKED`: Student `25EC001` marked Period 2 via `BIOMETRIC`
   * `SESSION_PAUSED`: Teacher `TEACHER001` paused Period 2 session
   * `SESSION_RESUMED`: Teacher `TEACHER001` resumed Period 2 session
   * `TIMETABLE_PUBLISHED`: Tutor `TUTOR001` published Version 2
   * `TIMETABLE_RESTORED`: Tutor `TUTOR001` restored Version 1 as Version 3
3. **Verification**: Every security-sensitive transaction is recorded with user ID, action, client IP, details, and timestamp.

---

## 🤖 Automated End-to-End Test Execution

To execute this entire 16-step scenario automatically in under 5 seconds, run:

```bash
cd backend
npm run test
```

All 16 steps and 28 rigorous validation criteria will execute sequentially with 100% assertions verified.
