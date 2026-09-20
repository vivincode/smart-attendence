# Database Architecture & Schema Specification

## 1. Engine & Configuration

The **Smart Attendance System** database is built on **SQLite 3** via the high-performance native driver `better-sqlite3`.

### Critical PRAGMA Directives
The database initialization routine executes the following performance and integrity directives on every connection:

```sql
PRAGMA journal_mode = WAL;        -- Write-Ahead Logging for non-blocking concurrent reads
PRAGMA foreign_keys = ON;         -- Strict relational foreign key constraint enforcement
PRAGMA synchronous = NORMAL;      -- Optimal balance of durability and disk I/O throughput
PRAGMA cache_size = -64000;       -- 64 MB in-memory page cache
PRAGMA busy_timeout = 5000;       -- 5-second lock wait timeout to eliminate SQLite busy locks
```

---

## 2. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    DEPARTMENTS ||--o{ CLASSES : "has"
    CLASSES ||--o{ STUDENTS : "enrolls"
    CLASSES ||--o{ TUTORS : "guided by"
    CLASSES ||--o{ TIMETABLE_VERSIONS : "owns"
    CLASSES ||--o{ ATTENDANCE_SESSIONS : "holds"

    TEACHERS ||--o{ ATTENDANCE_SESSIONS : "conducts"
    TEACHERS ||--o{ TIMETABLE_ENTRIES : "instructs"
    SUBJECTS ||--o{ TIMETABLE_ENTRIES : "scheduled in"

    TIMETABLE_VERSIONS ||--o{ TIMETABLE_ENTRIES : "contains"
    TIMETABLE_VERSIONS ||--o{ ATTENDANCE_RECORDS : "referenced by"

    ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_RECORDS : "records"
    STUDENTS ||--o{ ATTENDANCE_RECORDS : "marks"

    DEPARTMENTS {
        string id PK
        string name
        string code
    }

    CLASSES {
        string id PK
        string department_id FK
        string name
        string section
        string batch_year
        int total_students
    }

    STUDENTS {
        string id PK
        string roll_number UK
        string name
        string email
        string class_id FK
        boolean biometric_enabled
        string status
    }

    TEACHERS {
        string id PK
        string teacher_code UK
        string name
        string department_id FK
    }

    TUTORS {
        string id PK
        string class_id FK
        string teacher_id FK
    }

    TIMETABLE_VERSIONS {
        string id PK
        string class_id FK
        int version_number
        string status
        date effective_from
        string notes
    }

    TIMETABLE_ENTRIES {
        string id PK
        string timetable_version_id FK
        string day
        int period_number
        string subject_id FK
        string teacher_id FK
        string room
    }

    ATTENDANCE_SESSIONS {
        string id PK
        string class_id FK
        date date
        int period_number
        string teacher_id FK
        string status
        timestamp started_at
        timestamp closed_at
    }

    ATTENDANCE_RECORDS {
        string id PK
        string student_id FK
        string session_id FK
        date date
        int period_number
        string timetable_version_id FK
        string status
        string authentication_method
        timestamp marked_at
    }

    AUDIT_LOGS {
        string id PK
        string user_id
        string action
        string ip_address
        text details
        timestamp timestamp
    }
```

---

## 3. Schema Definitions

### 3.1 Core Academic Structure

#### `departments`
Stores academic departments (e.g. Electronics and Communication Engineering).
* `id` (`TEXT PRIMARY KEY`): Unique department ID (e.g. `dept-ece`).
* `name` (`TEXT NOT NULL`): Department name (`Department of Electronics & Communication Engineering`).
* `code` (`TEXT UNIQUE NOT NULL`): Short code (`ECE`).

#### `classes`
Stores class sections.
* `id` (`TEXT PRIMARY KEY`): Unique class ID (e.g. `class-ece-c`).
* `department_id` (`TEXT NOT NULL FK`): References `departments(id)`.
* `name` (`TEXT NOT NULL`): Class display name (`B.E. ECE - III Year`).
* `section` (`TEXT NOT NULL`): Section code (`ECE-C`).
* `batch_year` (`TEXT NOT NULL`): Academic batch (`2024-2028`).
* `total_students` (`INTEGER DEFAULT 58`): Fixed class capacity for ECE-C (58 students).

#### `students`
Stores individual student profiles for all 58 students in ECE-C (`25EC001` through `25EC058`).
* `id` (`TEXT PRIMARY KEY`): Student record ID.
* `roll_number` (`TEXT UNIQUE NOT NULL`): Official register number (`25EC001` to `25EC058`).
* `name` (`TEXT NOT NULL`): Student full name.
* `email` (`TEXT UNIQUE`): Institutional email.
* `password_hash` (`TEXT NOT NULL`): Secure bcrypt password hash.
* `class_id` (`TEXT NOT NULL FK`): References `classes(id)`.
* `biometric_enabled` (`INTEGER DEFAULT 1`): Boolean flag indicating device hardware biometric enrollment.
* `status` (`TEXT DEFAULT 'ACTIVE'`): Enrollment status (`ACTIVE`, `INACTIVE`, `SUSPENDED`).

---

### 3.2 Periods & Scheduling Configuration

#### `periods`
Configurable 8 daily academic periods plus morning break and lunch.
* `period_number` (`INTEGER PRIMARY KEY`): Period sequence number (`1` through `8`, `91` = Morning Break, `92` = Lunch).
* `name` (`TEXT NOT NULL`): Period name (e.g. `Period 1`, `Period 2`, `Morning Break`, `Lunch Break`).
* `start_time` (`TEXT NOT NULL`): 24-hour start time (`HH:MM`, e.g. `09:00`, `10:00`, `11:00`).
* `end_time` (`TEXT NOT NULL`): 24-hour end time (`HH:MM`, e.g. `09:50`, `10:50`, `11:15`).
* `is_break` (`INTEGER DEFAULT 0`): Boolean flag identifying break slots.

#### Default Schedule (ECE-C)
| Period | Name | Time Window | Type |
| :---: | :--- | :---: | :---: |
| 1 | Period 1 | 09:00 – 09:50 | Academic |
| 2 | Period 2 | 10:00 – 10:50 | Academic |
| 91 | Morning Break | 10:50 – 11:10 | Break (Lockout) |
| 3 | Period 3 | 11:10 – 12:00 | Academic |
| 4 | Period 4 | 12:00 – 12:50 | Academic |
| 92 | Lunch Break | 12:50 – 01:40 | Lunch (Lockout) |
| 5 | Period 5 | 01:40 – 02:30 | Academic |
| 6 | Period 6 | 02:30 – 03:20 | Academic |
| 7 | Period 7 | 03:20 – 04:10 | Academic |
| 8 | Period 8 | 04:10 – 05:00 | Academic |

---

### 3.3 Timetable Versioning Engine

#### `timetable_versions`
Tracks all published, draft, and archived timetable versions.
* `id` (`TEXT PRIMARY KEY`): Unique version ID (e.g. `tv-v1-eccc`).
* `class_id` (`TEXT NOT NULL FK`): References `classes(id)`.
* `version_number` (`INTEGER NOT NULL`): Monotonically increasing version number (`1`, `2`, `3`...).
* `status` (`TEXT NOT NULL`): `DRAFT`, `PUBLISHED`, or `ARCHIVED`.
* `effective_from` (`DATE NOT NULL`): Activation date.
* `notes` (`TEXT`): Reason for update or audit note.

#### `timetable_entries`
Stores scheduled subject slots for each day and period.
* `id` (`TEXT PRIMARY KEY`): Entry ID.
* `timetable_version_id` (`TEXT NOT NULL FK`): References `timetable_versions(id)`.
* `day` (`TEXT NOT NULL`): Day of the week (`Monday` to `Friday`).
* `period_number` (`INTEGER NOT NULL FK`): References `periods(period_number)`.
* `subject_id` (`TEXT NOT NULL FK`): References `subjects(id)`.
* `teacher_id` (`TEXT NOT NULL FK`): References `teachers(id)`.
* `room` (`TEXT NOT NULL`): Classroom / laboratory room number (e.g. `EC-101`, `VLSI-LAB`).

---

### 3.4 Attendance Sessions & Records

#### `attendance_sessions`
Teacher-controlled class sessions.
* `id` (`TEXT PRIMARY KEY`): Session ID (e.g. `ses-ecec-p2`).
* `class_id` (`TEXT NOT NULL FK`): References `classes(id)`.
* `date` (`DATE NOT NULL`): Session date (ISO `YYYY-MM-DD`).
* `period_number` (`INTEGER NOT NULL`): Period slot.
* `teacher_id` (`TEXT NOT NULL FK`): Conducting faculty member.
* `status` (`TEXT NOT NULL`): `NOT_STARTED`, `ACTIVE`, `PAUSED`, `CLOSED`.
* `started_at` (`TIMESTAMP`): Start timestamp.
* `closed_at` (`TIMESTAMP`): Close timestamp.

#### `attendance_records`
Permanent attendance log for individual students.
* `id` (`TEXT PRIMARY KEY`): Record ID.
* `student_id` (`TEXT NOT NULL FK`): References `students(id)`.
* `session_id` (`TEXT NOT NULL FK`): References `attendance_sessions(id)`.
* `date` (`DATE NOT NULL`): Date of attendance.
* `period_number` (`INTEGER NOT NULL`): Period slot.
* `timetable_version_id` (`TEXT NOT NULL FK`): **Immutable reference to `timetable_versions(id)` active at the time of recording**.
* `status` (`TEXT NOT NULL`): `PRESENT`, `ABSENT`, `LATE`, `EXCUSED`.
* `authentication_method` (`TEXT NOT NULL`): `BIOMETRIC`, `MANUAL_OVERRIDE`, `GATEWAY_PROXIMITY`.
* `marked_at` (`TIMESTAMP NOT NULL`): Cryptographic confirmation timestamp.
* **Unique Constraint**: `UNIQUE(student_id, date, period_number)` ensures a student cannot be recorded more than once per period.

---

### 3.5 Security & Auditing

#### `audit_logs`
Append-only tamper-evident security audit log.
* `id` (`TEXT PRIMARY KEY`): Log event ID.
* `user_id` (`TEXT NOT NULL`): Originating user identifier.
* `action` (`TEXT NOT NULL`): Operation name (`LOGIN`, `ATTENDANCE_MARKED`, `SESSION_PAUSED`, `TIMETABLE_PUBLISHED`, etc.).
* `ip_address` (`TEXT NOT NULL`): Client network IP address.
* `details` (`TEXT`): JSON or human-readable context description.
* `timestamp` (`TIMESTAMP DEFAULT CURRENT_TIMESTAMP`): Event timestamp.

---

## 4. Historical Immutability Guarantee

### The Timetable Coupling Rule
```sql
-- Querying historical attendance for Student 25EC001 preserves original subject and teacher
SELECT
    ar.date,
    ar.period_number,
    ar.status,
    s.name AS subject_name,
    t.name AS teacher_name,
    tv.version_number AS timetable_version
FROM attendance_records ar
JOIN timetable_entries te ON te.timetable_version_id = ar.timetable_version_id
                         AND te.period_number = ar.period_number
JOIN subjects s ON s.id = te.subject_id
JOIN teachers t ON t.id = te.teacher_id
JOIN timetable_versions tv ON tv.id = ar.timetable_version_id
WHERE ar.student_id = 'stu-25ec001'
ORDER BY ar.date DESC, ar.period_number ASC;
```

Because `ar.timetable_version_id` points directly to the version under which attendance was taken:
1. Publishing Version 2 does not alter Version 1 queries.
2. Restoring Version 1 creates Version 3, leaving Version 1 and Version 2 intact in `timetable_versions`.
3. Historical attendance reports will forever render the exact curriculum and faculty assignment in effect at that moment in time.
