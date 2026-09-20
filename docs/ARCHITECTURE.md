# System Architecture & Technical Design

## 1. Architectural Overview

The **Smart Attendance System** is an offline-first, zero-cloud distributed attendance management platform built specifically for college classrooms (Class **ECE-C**, 58 students).

The system operates autonomously within the perimeter of a physical classroom without requiring an internet uplink or external cloud infrastructure.

```mermaid
flowchart TB
    subgraph Classroom Perimeter [Physical Classroom Network Perimeter]
        subgraph Hardware Gateway [ESP32 Hardware Gateway]
            ESP32[ESP32-WROOM-32\nSoftAP: ESP32-ECEC-GATEWAY\nStatic IP: 192.168.4.1]
        end

        subgraph Local Network [Classroom Local Subnet]
            Router[Local Router / Hotspot\n192.168.4.x or 192.168.1.x]
        end

        subgraph Client Tier [Client Tier]
            Android[Student Android App\nJetpack Compose + Room + BiometricPrompt]
            WebTeacher[Teacher Dashboard\nReact 18 + Vite + Tailwind]
            WebTutor[Tutor Dashboard\nTimetable Editor & Versioning]
            WebAdmin[Admin Console\nDevice Monitor & Audit Logs]
        end

        subgraph Core Server [Local Server Tier]
            Backend[Node.js + Express + TypeScript\nREST API + WebSocket Server :5000]
            DB[(SQLite 3 Database\nWAL Mode + Foreign Keys\nsmart_attendance.db)]
        end
    end

    Android -->|HTTP REST / Biometric Auth| Backend
    WebTeacher -->|HTTP REST & WebSockets| Backend
    WebTutor -->|HTTP REST & WebSockets| Backend
    WebAdmin -->|HTTP REST & Device Health| Backend

    Backend <-->|better-sqlite3| DB
    ESP32 -.->|Heartbeat / Sync| Backend
```

---

## 2. Standalone Offline Model & Network Topology

### 2.1 Zero-Cloud Invariant
Classroom attendance systems often fail in institutional environments due to unreliable WAN uplinks, slow DNS, or cloud service outages. This system is designed with a strict zero-cloud mandate:
* **Excluded Services**: No SAP, SAP Sync, SAP BTP, Firebase, Supabase, AWS, Azure, or third-party cloud authentication.
* **Autonomous Resilience**: Every critical function—user authentication, attendance recording, live roster tracking, timetable management, and report generation—executes entirely within the local classroom network.

### 2.2 Dual Network Topologies

```mermaid
graph LR
    subgraph Mode 1: ESP32 Micro-Gateway
        E1[ESP32 Microcontroller] -->|SoftAP: 192.168.4.1| S1[Student Phones]
        E1 -->|SoftAP: 192.168.4.1| L1[Teacher Laptop]
    end

    subgraph Mode 2: Classroom Router Subnet
        R1[Local Classroom Router] -->|DHCP Subnet| B1[Classroom Server :5000]
        R1 --> S2[Student Android Devices]
        R1 --> L2[Teacher / Tutor Terminals]
    end
```

1. **Topology A (Classroom Local Router / Hotspot)**:
   - The classroom backend server runs on a teacher laptop or dedicated micro-server connected to the classroom Wi-Fi.
   - All student devices and web clients communicate directly with the local server IP (`http://<local-ip>:5000`).
2. **Topology B (ESP32 Autonomous Micro-Gateway)**:
   - An ESP32-WROOM-32 microcontroller acts as an independent Wi-Fi access point (`ESP32-ECEC-GATEWAY`) broadcasting at `192.168.4.1`.
   - The ESP32 hosts embedded REST endpoints (`/api/health`, `/api/current-period`, `/api/dashboard`, `/api/attendance`) and handles attendance synchronization.

### 2.3 Network State Resolution & Degradation Matrix

Clients dynamically monitor connection reachability and distinguish three distinct states:

| Status Badge | Connectivity State | Features Available | Data Integrity Guarantee |
| :--- | :--- | :--- | :--- |
| **`ONLINE`** | Connected to LAN + External WAN | Full functionality + app updates | Server confirms all writes |
| **`LOCAL NETWORK`** | Connected to Classroom LAN / ESP32 AP | Full attendance, sessions, timetables, live counts | Local server confirms all writes |
| **`OFFLINE`** | Disconnected from Classroom LAN | View cached timetable and past history | **Zero false positives**: Attendance marking disabled |

> [!IMPORTANT]
> Under no circumstances does the client falsely indicate that attendance has been marked while offline. Attendance is only marked when the local classroom backend validates the request and issues a cryptographic confirmation timestamp.

---

## 3. Biometric Security & Hardware Keystore Architecture

### 3.1 Zero Raw Biometric Storage
Biometric authentication adheres to modern hardware isolation principles:
1. **Device-Enclave Processing**: The Android app invokes `androidx.biometric.BiometricPrompt`. Biometric matching (fingerprint, facial template) is performed strictly inside the hardware **Trusted Execution Environment (TEE)** or **Secure Element (StrongBox)**.
2. **Zero Biometric Transmission**: No raw biometric templates, images, or minutiae are ever transmitted across the network or stored in the database.
3. **Database Representation**: The database records only `biometric_enabled = 1` and the audit method `authentication_method = 'BIOMETRIC'`.

```mermaid
sequenceDiagram
    autonumber
    actor Student as Student (25EC001)
    participant UI as Android Compose Screen
    participant BP as BiometricPrompt (Android TEE)
    participant API as Classroom Backend
    participant DB as SQLite Database

    Student->>UI: Taps "Mark Attendance"
    UI->>BP: Request Hardware Biometric Auth
    BP->>Student: Sensor Prompt (Fingerprint/Face)
    Student->>BP: Biometric Input
    BP-->>UI: Authentication Result (Success)
    Note over UI,BP: Raw biometric data never leaves TEE

    UI->>API: POST /api/attendance {period: 2, method: "BIOMETRIC"}
    API->>API: 17-Point Validation Engine
    API->>DB: INSERT INTO attendance_records (..., method='BIOMETRIC')
    DB-->>API: Row Created (ID: att-...)
    API-->>UI: 200 OK {status: "PRESENT", timestamp: ...}
    UI->>Student: Green Confirmation & Haptic Feedback
```

---

## 4. Timetable Immutability & Version Control Engine

### 4.1 The Timetable Immutability Problem
In educational management systems, modifying a timetable mid-semester frequently corrupts historical attendance reports (e.g. if Period 2 was Digital Signal Processing on Tuesday in September, but changed to VLSI Design in October, historical queries must reflect DSP, not VLSI).

### 4.2 Version Tree Architecture
To ensure strict non-repudiation and historical integrity:
1. **Draft Staging**: When a Tutor alters schedule entries, changes are stored in `status = 'DRAFT'` linked to `draft_version_id`.
2. **Atomic Publishing**: Upon publication:
   - The existing `PUBLISHED` timetable is moved to `ARCHIVED`.
   - The draft is promoted to `PUBLISHED` with an incremented version number (`version_number = N + 1`).
   - Active periods immediately reflect the new schedule.
3. **Historical Linkage**: Every row in `attendance_records` stores a permanent foreign key `timetable_version_id`. Historical queries always join against the timetable version active at the time of recording.
4. **Restore by Cloning**: When a Tutor restores an older version (e.g. Version 1), the system **never modifies or reopens past versions**. Instead, it clones the entries of Version 1 into a brand-new active version (e.g. Version 3).

```mermaid
stateDiagram-v2
    [*] --> Draft_v1
    Draft_v1 --> Published_v1: Tutor Publishes v1
    Published_v1 --> Archived_v1: Tutor Publishes Draft v2
    
    state "Draft v2" as Draft_v2
    Draft_v2 --> Published_v2: Tutor Publishes
    
    Published_v2 --> Archived_v2: Tutor Restores v1
    
    state "Published v3 (Clone of v1)" as Published_v3
    Archived_v2 --> Published_v3: Creates New Version 3
```

---

## 5. 17-Point Attendance Validation Engine

When a student marks attendance via `POST /api/attendance`, the request is processed through an atomic 17-point validation pipeline:

```mermaid
flowchart TD
    Start([POST /api/attendance]) --> C1{1. Student Exists & Active?}
    C1 -- No --> E1[400: Invalid Student]
    C1 -- Yes --> C2{2. Session Exists & Active?}
    C2 -- No --> E2[400: Session Not Active]
    C2 -- Yes --> C3{3. Matching Period Number?}
    C3 -- No --> E3[400: Mismatched Period]
    C3 -- Yes --> C4{4. Is it Break/Lunch?}
    C4 -- Yes (91/92) --> E4[400: Break Period Locked]
    C4 -- No --> C5{5. Section Matches ECE-C?}
    C5 -- No --> E5[403: Cross-section Forbidden]
    C5 -- Yes --> C6{6. Valid Teacher Assigned?}
    C6 -- No --> E6[400: No Teacher Assigned]
    C6 -- Yes --> C7{7. Timetable Entry Valid?}
    C7 -- No --> E7[400: Invalid Subject/Slot]
    C7 -- Yes --> C8{8. Time Within Period Window?}
    C8 -- No --> E8[400: Outside Allowed Window]
    C8 -- Yes --> C9{9. Already Marked Today?}
    C9 -- Yes --> E9[400: Duplicate Attendance]
    C9 -- No --> C10{10. Biometric Flag True?}
    C10 -- No --> E10[401: Biometric Verification Required]
    C10 -- Yes --> C11{11. Device Token Valid?}
    C11 -- No --> E11[403: Unrecognized Device]
    C11 -- Yes --> C12{12. Classroom Subnet Verified?}
    C12 -- No --> E12[403: Non-Classroom Network]
    C12 -- Yes --> C13{13. Timestamp Sanity Passed?}
    C13 -- No --> E13[400: Clock Skew Detected]
    C13 -- Yes --> Write[14. Record Timetable Version Snapshot\n15. Atomic Present Count Increment\n16. WebSocket Live Broadcast (ATTENDANCE_MARKED)\n17. Write Immutable Audit Log]
    Write --> Success([200 OK: Attendance Confirmed])
```

---

## 6. Real-Time WebSocket Synchronization

The backend integrates an in-process native WebSocket server (`ws`) running synchronously on port 5000. Clients register their roles (`TEACHER`, `TUTOR`, `STUDENT`, `ADMIN`) upon connection.

### WebSocket Event Schemas

#### 1. Attendance Marked Event (`ATTENDANCE_MARKED`)
Broadcast immediately to all connected teacher and admin dashboards when a student completes biometric validation:
```json
{
  "type": "ATTENDANCE_MARKED",
  "data": {
    "sessionId": "ses-ecec-p2",
    "studentId": "25EC001",
    "studentName": "Aadhavan K",
    "rollNumber": "25EC001",
    "periodNumber": 2,
    "presentCount": 43,
    "totalCount": 58,
    "percentage": 74.1,
    "markedAt": "2026-09-18T10:15:32.411Z",
    "authenticationMethod": "BIOMETRIC"
  }
}
```

#### 2. Session State Transition (`SESSION_UPDATE`)
Broadcast when a teacher starts, pauses, resumes, or closes a period session:
```json
{
  "type": "SESSION_UPDATE",
  "data": {
    "sessionId": "ses-ecec-p2",
    "status": "PAUSED",
    "periodNumber": 2,
    "updatedAt": "2026-09-18T10:20:00.000Z"
  }
}
```

#### 3. Timetable Published Event (`TIMETABLE_PUBLISHED`)
Broadcast when a tutor publishes a new timetable schedule:
```json
{
  "type": "TIMETABLE_PUBLISHED",
  "data": {
    "versionId": "tv-v2-eccc",
    "versionNumber": 2,
    "classId": "class-ece-c",
    "effectiveFrom": "2026-09-18"
  }
}
```
