# Smart Attendance System

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Classroom](https://img.shields.io/badge/Classroom-ECE--C%20(59%20Students)-brightgreen.svg)]()
[![Architecture](https://img.shields.io/badge/Architecture-100%25%20Standalone%20%7C%20Zero--Cloud-orange.svg)]()
[![Biometrics](https://img.shields.io/badge/Biometrics-Hardware%20Keystore%20ECDSA%20P--256-blueviolet.svg)]()
[![Design](https://img.shields.io/badge/UI-Premium%20Glassmorphism-blue.svg)]()

A complete, production-grade, offline-first Smart Classroom Attendance System engineered specifically for college classroom **ECE-C** (59 official PSG iTech students, Register Numbers: `715526106119`–`715526106177`, 8 configurable periods/day with morning and lunch breaks).

---

## ⚡ Core Architectural Invariants

* **100% Standalone & Zero Cloud**: Functions autonomously on a local classroom network, Wi-Fi router, or ESP32 SoftAP gateway. **Strictly zero reliance on external internet, SAP, Firebase, Supabase, or cloud servers.**
* **Hardware Biometric & ECDSA P-256 Device Binding**: Native Android `BiometricPrompt` unlocking hardware Android Keystore keys (EC P-256) to sign single-use server challenges. **Zero biometric templates or private keys are EVER transmitted or stored on server disks.**
* **Two-Stage Classroom Attendance**: Authoritative check-ins tracked across both 1st Session (start 5m) and 2nd Session (end 5m) windows.
* **Timetable Immutability**: Historical attendance records are permanently coupled to the timetable version under which they were recorded. Modifying or restoring timetables creates a new version; past attendance remains immutable and tamper-proof.
* **Real-Time Synchronous State**: Native WebSockets broadcast live session transitions (`NOT_STARTED` &rarr; `ACTIVE` &harr; `PAUSED` &rarr; `CLOSED`) and real-time live attendance roster updates across web and mobile clients.
* **Premium Glassmorphic UI**: High-contrast, translucent frosted glass interfaces with dark navy backgrounds and zero clutter across Web and Mobile.

---

## 📂 Repository Layout

```
smart-attendance/
├── android-app/             # Native Android Jetpack Compose Student App (Kotlin)
│   ├── app/
│   │   ├── src/main/java/com/smartattendance/app/
│   │   │   ├── data/       # Room DB, Retrofit2 API client, Offline Repository
│   │   │   ├── security/   # BiometricPromptManager (Biometrics & Keystore)
│   │   │   ├── ui/         # Jetpack Compose Screens, ViewModels, Theme
│   │   │   └── MainActivity.kt
│   │   ├── src/main/res/   # Strings, Colors, Themes, Vector Assets
│   │   ├── build.gradle.kts
│   │   └── AndroidManifest.xml
│   ├── build.gradle.kts
│   └── settings.gradle.kts
├── backend/                 # Node.js + TypeScript + Express + WebSockets + SQLite
│   ├── src/
│   │   ├── controllers/    # Auth, Attendance, Timetable, Reports, Admin, ESP32
│   │   ├── services/       # 17-point Validation, Sessions, Timetable Versioning
│   │   ├── database/       # Better-sqlite3 client (WAL mode) & 58-student Seeder
│   │   ├── routes/         # Express routing definitions
│   │   └── index.ts        # App entrypoint and WebSocket server
│   ├── tests/              # Jest test suite (28 passing unit/integration tests)
│   ├── package.json
│   └── tsconfig.json
├── database/                # Canonical Database Schema & Migrations
│   ├── schema.sql          # Full SQLite DDL schema
│   └── smart_attendance.db # Active SQLite database file
├── web-dashboard/           # Vite + React 18 + TypeScript + Tailwind CSS Dashboard
│   ├── src/
│   │   ├── components/     # Layout, NetworkStatusBadge, LiveAttendanceWidget
│   │   ├── pages/          # LoginPage, TeacherDashboard, TutorDashboard, AdminDashboard, StudentPortal
│   │   ├── services/       # API & WebSocket client service
│   │   └── App.tsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── esp32/                   # ESP32 Microcontroller Firmware (C++/Arduino)
│   └── smart_attendance_esp32/
│       └── smart_attendance_esp32.ino
└── docs/                    # Architectural and Operational Documentation
    ├── ARCHITECTURE.md     # System architecture & sequence diagrams
    ├── API.md              # Complete REST & WebSocket specification
    ├── ESP32_SETUP.md      # Flashing, SoftAP config & gateway wiring
    ├── DATABASE.md         # ER diagram, schema details & versioning rules
    └── DEMO.md             # 16-step demonstration guide
```

---

## 🔑 Demo Credentials

| Role | Username / Register No | Password | Purpose |
| :--- | :--- | :--- | :--- |
| **Student** | `715526106119` (or `25EC001`) | `Demo@123` | First student in ECE-C (Ritika S) |
| **Students (All 59)** | `715526106119` – `715526106177` | `Demo@123` | Full 59-student cohort of ECE-C (PSG iTech) |
| **Teacher** | `TEACHER001` | `Demo@123` | Active session management, live roster monitoring |
| **Tutor** | `TUTOR001` | `Demo@123` | Timetable creation, drafts, publishing & restoring |
| **Admin** | `ADMIN001` | `Demo@123` | Hardware ESP32 monitor, period timings, audit logs |

---

## 🚀 Quick Start Guide

### Prerequisites
* **Node.js**: v18.0.0 or higher (v24 LTS recommended)
* **npm**: v9.0.0 or higher
* **Java SDK**: JDK 17 (for Android build)
* **Android Studio**: Ladybug / Hedgehog or newer (optional for APK builds)
* **Arduino IDE**: v2.x with ESP32 board support (optional for physical ESP32)

---

### 1. Backend Service Setup

```bash
# Navigate to backend directory
cd backend

# Install dependencies
npm install

# Seed the database with all 58 students, active Period 2 session, and Timetable v1
npm run seed

# Run automated tests (28 integration & unit tests)
npm test

# Start backend development server (Port 5000)
npm run dev
```

* Backend REST Server: `http://localhost:5000`
* WebSocket Gateway: `ws://localhost:5000`
* Database file: `database/smart_attendance.db`

---

### 2. Web Dashboard Setup

```bash
# Navigate to web dashboard
cd web-dashboard

# Install dependencies
npm install

# Start Vite development server (Port 5173)
npm run dev

# Or compile production bundle
npm run build
npm run preview
```

* Web Dashboard URL: `http://localhost:5173`
* Quick demo login buttons are provided on the login page for Student, Teacher, Tutor, and Admin.

---

### 3. Android Student App Setup

1. Open **Android Studio**.
2. Select **Open an Existing Project** and browse to `android-app/`.
3. Allow Gradle to sync dependencies (`Jetpack Compose`, `Room 2.6`, `Retrofit 2.11`, `AndroidX Biometric 1.2`).
4. To test on emulator or physical device connected to classroom Wi-Fi:
   * By default, emulator accesses host machine at `http://10.0.2.2:5000`.
   * For physical classroom Wi-Fi or ESP32 SoftAP, enter your classroom gateway IP (e.g. `http://192.168.4.1:5000` or `http://192.168.1.100:5000`) in the in-app Network Settings screen.
5. Build and run `app` on your Android device.

---

### 4. ESP32 Hardware Gateway Setup

1. Open `esp32/smart_attendance_esp32/smart_attendance_esp32.ino` in **Arduino IDE**.
2. Install the **ESP32** board package from the Board Manager.
3. Install the **ArduinoJson** (v6 or v7) library.
4. Select board: **ESP32 Dev Module**.
5. Connect your ESP32-WROOM-32 via USB and click **Upload**.
6. The ESP32 broadcasts a Wi-Fi Access Point:
   * **SSID**: `ESP32-ECEC-GATEWAY`
   * **Password**: `ECEC@2025`
   * **Gateway IP**: `192.168.4.1`

---

## 🏛️ System Features & Highlights

### 1. 17-Point Attendance Validation Engine
Every attendance request undergoes strict multi-variable validation:
1. Student account active and enrolled in ECE-C.
2. Academic session is currently `ACTIVE` (not `NOT_STARTED`, `PAUSED`, or `CLOSED`).
3. Matching active period number (1 through 8).
4. Break period lockout (Rejects Period 91 Morning Break and Period 92 Lunch Break).
5. Student belonging to registered section ECE-C.
6. Active teacher assigned to subject and section.
7. Subject assigned to period in active published timetable version.
8. Attendance within period time window (+ grace period).
9. Student has not already marked attendance for this period today.
10. Hardware biometric authentication verified (`BIOMETRIC`).
11. Device token / hardware fingerprint verified.
12. Network origin verified to local classroom subnet (ESP32 AP or LAN).
13. Tamper-evident timestamp sanity check.
14. Timetable version snapshot recorded in attendance record.
15. Real-time present counter atomic increment.
16. WebSocket live broadcast to teacher dashboard (`ATTENDANCE_MARKED`).
17. Immutable audit log entry generated with client IP.

### 2. Timetable Immutability & Version Control
* **Drafting**: Tutors can stage timetable edits in a `DRAFT` state without affecting current classes.
* **Publishing**: Publishing a draft archives previous versions and increments the active version number.
* **Historical Integrity**: Attendance records permanently capture their originating `timetable_version_id`.
* **Restoring**: Restoring a previous version does **not** overwrite history; it clones the old version into a brand-new incremented version (e.g. restoring v1 creates v3).

### 3. Native Hardware Biometrics
* Android Jetpack Compose screens interact directly with `androidx.biometric.BiometricPrompt`.
* The server stores only `biometric_enabled = 1`.
* No fingerprint images, minutiae data, or biometric templates ever leave the device hardware enclave.

---

## 📖 Further Documentation

* [System Architecture & Sequence Diagrams](docs/ARCHITECTURE.md)
* [Complete API & WebSocket Specifications](docs/API.md)
* [ESP32 Firmware & Hardware Setup](docs/ESP32_SETUP.md)
* [Database Schema & ER Diagrams](docs/DATABASE.md)
* [16-Step End-to-End Demo Walkthrough](docs/DEMO.md)
