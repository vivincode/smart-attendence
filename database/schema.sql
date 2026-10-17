-- SMART ATTENDANCE SYSTEM
-- Canonical Database Schema (SQLite / PostgreSQL compatible)

PRAGMA foreign_keys = ON;

-- 1. USERS & AUTH
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('STUDENT', 'TEACHER', 'TUTOR', 'ADMIN')),
    name TEXT NOT NULL,
    email TEXT UNIQUE,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. ACADEMIC STRUCTURE
CREATE TABLE IF NOT EXISTS classes (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,         -- e.g. "ECE-C"
    section TEXT NOT NULL,      -- e.g. "C"
    department TEXT NOT NULL,   -- e.g. "Electronics and Communication Engineering"
    semester INTEGER DEFAULT 5,
    academic_year TEXT DEFAULT '2026-2027',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,  -- e.g. "EC301"
    name TEXT NOT NULL,         -- e.g. "Digital Signal Processing"
    department TEXT NOT NULL,
    semester INTEGER DEFAULT 5,
    credits INTEGER DEFAULT 4,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,  -- e.g. "BTECH-ECE"
    name TEXT NOT NULL,
    department TEXT NOT NULL,
    duration_years INTEGER DEFAULT 4,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS faculty (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT,
    department TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 3. ROLE PROFILES
CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    student_id TEXT UNIQUE NOT NULL, -- e.g. "25EC001"
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
    roll_number INTEGER NOT NULL,
    biometric_enabled INTEGER DEFAULT 1,
    bound_device_id TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS teachers (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    teacher_id TEXT UNIQUE NOT NULL, -- e.g. "TEACHER001"
    department TEXT NOT NULL,
    designation TEXT DEFAULT 'Assistant Professor',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tutors (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tutor_id TEXT UNIQUE NOT NULL, -- e.g. "TUTOR001"
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admins (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    admin_id TEXT UNIQUE NOT NULL, -- e.g. "ADMIN001"
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. CONFIGURABLE PERIOD DEFINITIONS
CREATE TABLE IF NOT EXISTS period_definitions (
    id TEXT PRIMARY KEY,
    period_number INTEGER UNIQUE NOT NULL,
    name TEXT NOT NULL,
    start_time TEXT NOT NULL, -- 'HH:MM' (24-hour)
    end_time TEXT NOT NULL,   -- 'HH:MM'
    is_break INTEGER DEFAULT 0,
    is_lunch INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 5. TIMETABLE SYSTEM & VERSIONING
CREATE TABLE IF NOT EXISTS timetable_versions (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    created_by TEXT REFERENCES users(id),
    published_at DATETIME,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(class_id, version_number)
);

CREATE TABLE IF NOT EXISTS timetable_entries (
    id TEXT PRIMARY KEY,
    timetable_version_id TEXT NOT NULL REFERENCES timetable_versions(id) ON DELETE CASCADE,
    day TEXT NOT NULL CHECK (day IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday')),
    period_number INTEGER NOT NULL REFERENCES period_definitions(period_number),
    subject_id TEXT REFERENCES subjects(id),
    teacher_id TEXT REFERENCES teachers(id),
    class_id TEXT NOT NULL REFERENCES classes(id),
    room TEXT NOT NULL,
    status TEXT DEFAULT 'ACTIVE',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 6. ATTENDANCE SESSIONS (State Machine: NOT_STARTED, ACTIVE, PAUSED, CLOSED)
CREATE TABLE IF NOT EXISTS attendance_sessions (
    id TEXT PRIMARY KEY,
    class_id TEXT NOT NULL REFERENCES classes(id),
    subject_id TEXT NOT NULL REFERENCES subjects(id),
    teacher_id TEXT NOT NULL REFERENCES teachers(id),
    date TEXT NOT NULL,             -- 'YYYY-MM-DD'
    period_number INTEGER NOT NULL REFERENCES period_definitions(period_number),
    timetable_version_id TEXT NOT NULL REFERENCES timetable_versions(id),
    status TEXT NOT NULL CHECK (status IN ('NOT_STARTED', 'ACTIVE', 'PAUSED', 'CLOSED')),
    started_at DATETIME,
    paused_at DATETIME,
    resumed_at DATETIME,
    closed_at DATETIME,
    is_manual_override INTEGER DEFAULT 0,
    duration_minutes INTEGER,
    expires_at DATETIME,
    activated_by TEXT,
    reason TEXT,
    active_window TEXT DEFAULT 'FIRST',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(class_id, date, period_number)
);

-- 7. ATTENDANCE RECORDS (Immutable historical snapshots with two-stage verification)
CREATE TABLE IF NOT EXISTS attendance_records (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL REFERENCES students(id),
    class_id TEXT NOT NULL REFERENCES classes(id),
    subject_id TEXT NOT NULL REFERENCES subjects(id),
    teacher_id TEXT NOT NULL REFERENCES teachers(id),
    date TEXT NOT NULL,             -- 'YYYY-MM-DD'
    period INTEGER NOT NULL,
    timestamp DATETIME NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT')),
    authentication_method TEXT NOT NULL,
    attendance_mode TEXT DEFAULT 'REGULAR',
    first_session TEXT DEFAULT 'NOT_VERIFIED',
    second_session TEXT DEFAULT 'NOT_VERIFIED',
    timestamp_first DATETIME,
    timestamp_second DATETIME,
    final_status TEXT DEFAULT 'NOT_MARKED',
    device_id TEXT,
    device_binding_id TEXT,
    challenge_id TEXT,
    signature_verified INTEGER DEFAULT 0,
    verification_method TEXT DEFAULT 'BIOMETRIC_CRYPTO',
    modified_by TEXT,
    modified_at DATETIME,
    modification_reason TEXT,
    timetable_version_id TEXT NOT NULL REFERENCES timetable_versions(id),
    attendance_session_id TEXT NOT NULL REFERENCES attendance_sessions(id),
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(student_id, date, period, class_id)
);

-- 7b. SYSTEM TIME SYNC AUDIT
CREATE TABLE IF NOT EXISTS system_time_sync (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    synchronized_at DATETIME NOT NULL,
    classroom_timestamp INTEGER NOT NULL,
    drift_ms INTEGER DEFAULT 0,
    is_authoritative INTEGER DEFAULT 1
);

-- 7c. CRYPTOGRAPHIC DEVICE BINDINGS
CREATE TABLE IF NOT EXISTS device_bindings (
    id TEXT PRIMARY KEY,
    student_register_no TEXT NOT NULL,
    device_installation_id TEXT NOT NULL,
    public_key TEXT NOT NULL,
    key_algorithm TEXT NOT NULL,
    key_curve TEXT,
    key_security_level TEXT NOT NULL,
    device_model TEXT,
    device_manufacturer TEXT,
    android_version TEXT,
    app_version TEXT,
    status TEXT NOT NULL CHECK(status IN ('ACTIVE','REVOKED','PENDING')),
    registered_at TEXT NOT NULL,
    last_seen_at TEXT,
    revoked_at TEXT,
    revoked_by TEXT,
    revoke_reason TEXT
);

-- 7d. CRYPTOGRAPHIC ATTENDANCE CHALLENGES
CREATE TABLE IF NOT EXISTS attendance_challenges (
    challenge_id TEXT PRIMARY KEY,
    nonce TEXT NOT NULL,
    student_register_no TEXT NOT NULL,
    device_binding_id TEXT NOT NULL,
    period INTEGER NOT NULL,
    session_type TEXT NOT NULL,
    issued_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    status TEXT NOT NULL CHECK(status IN ('ISSUED','USED','EXPIRED','REJECTED'))
);

-- 8. ESP32 HARDWARE GATEWAYS
CREATE TABLE IF NOT EXISTS esp32_devices (
    id TEXT PRIMARY KEY,
    device_name TEXT NOT NULL,
    device_id TEXT UNIQUE NOT NULL,
    ip_address TEXT NOT NULL,
    mac_address TEXT,
    firmware_version TEXT DEFAULT '1.0.0',
    classroom TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('ONLINE', 'OFFLINE', 'SYNCING')),
    last_heartbeat DATETIME,
    last_sync DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 9. AUDIT LOGS
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    role TEXT,
    action TEXT NOT NULL,
    description TEXT NOT NULL,
    target_id TEXT,
    previous_value TEXT,
    new_value TEXT,
    reason TEXT,
    ip_address TEXT,
    device_info TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 10. SYSTEM SETTINGS
CREATE TABLE IF NOT EXISTS system_settings (
    id TEXT PRIMARY KEY,
    setting_key TEXT UNIQUE NOT NULL,
    setting_value TEXT NOT NULL,
    description TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_attendance_records_date ON attendance_records(date);
CREATE INDEX IF NOT EXISTS idx_attendance_records_student ON attendance_records(student_id);
CREATE INDEX IF NOT EXISTS idx_attendance_records_class_period ON attendance_records(class_id, period);
CREATE INDEX IF NOT EXISTS idx_attendance_sessions_lookup ON attendance_sessions(class_id, date, period_number);
CREATE INDEX IF NOT EXISTS idx_timetable_entries_v_day ON timetable_entries(timetable_version_id, day);
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_device_bindings_student ON device_bindings(student_register_no, status);
CREATE INDEX IF NOT EXISTS idx_attendance_challenges_student ON attendance_challenges(student_register_no, status);

