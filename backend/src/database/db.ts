import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = process.env.DB_PATH || path.resolve(__dirname, '../../../database/smart_attendance.db');
const SCHEMA_PATH = path.resolve(__dirname, '../../../database/schema.sql');

// Ensure database directory exists
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db: Database.Database = new Database(DB_PATH);

// Enable WAL mode and foreign keys for high performance local operations
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  if (fs.existsSync(SCHEMA_PATH)) {
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    db.exec(schemaSql);
  }

  // Safe migrations for existing database files
  const studentCols = db.prepare("PRAGMA table_info(students)").all() as any[];
  const studentColNames = new Set(studentCols.map(c => c.name));
  if (!studentColNames.has('bound_device_id')) {
    db.exec("ALTER TABLE students ADD COLUMN bound_device_id TEXT");
  }

  const sessionCols = db.prepare("PRAGMA table_info(attendance_sessions)").all() as any[];
  const sessionColNames = new Set(sessionCols.map(c => c.name));

  if (!sessionColNames.has('is_manual_override')) {
    db.exec("ALTER TABLE attendance_sessions ADD COLUMN is_manual_override INTEGER DEFAULT 0");
  }
  if (!sessionColNames.has('duration_minutes')) {
    db.exec("ALTER TABLE attendance_sessions ADD COLUMN duration_minutes INTEGER");
  }
  if (!sessionColNames.has('expires_at')) {
    db.exec("ALTER TABLE attendance_sessions ADD COLUMN expires_at DATETIME");
  }
  if (!sessionColNames.has('activated_by')) {
    db.exec("ALTER TABLE attendance_sessions ADD COLUMN activated_by TEXT");
  }
  if (!sessionColNames.has('reason')) {
    db.exec("ALTER TABLE attendance_sessions ADD COLUMN reason TEXT");
  }
  if (!sessionColNames.has('active_window')) {
    db.exec("ALTER TABLE attendance_sessions ADD COLUMN active_window TEXT DEFAULT 'FIRST'");
  }

  const recordCols = db.prepare("PRAGMA table_info(attendance_records)").all() as any[];
  const recordColNames = new Set(recordCols.map(c => c.name));

  if (!recordColNames.has('attendance_mode')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN attendance_mode TEXT DEFAULT 'REGULAR'");
  }
  if (!recordColNames.has('first_session')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN first_session TEXT DEFAULT 'NOT_VERIFIED'");
  }
  if (!recordColNames.has('second_session')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN second_session TEXT DEFAULT 'NOT_VERIFIED'");
  }
  if (!recordColNames.has('timestamp_first')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN timestamp_first DATETIME");
  }
  if (!recordColNames.has('timestamp_second')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN timestamp_second DATETIME");
  }
  if (!recordColNames.has('final_status')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN final_status TEXT DEFAULT 'NOT_MARKED'");
  }
  if (!recordColNames.has('device_id')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN device_id TEXT");
  }
  if (!recordColNames.has('modified_by')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN modified_by TEXT");
  }
  if (!recordColNames.has('modified_at')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN modified_at DATETIME");
  }
  if (!recordColNames.has('modification_reason')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN modification_reason TEXT");
  }
  if (!recordColNames.has('device_binding_id')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN device_binding_id TEXT");
  }
  if (!recordColNames.has('challenge_id')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN challenge_id TEXT");
  }
  if (!recordColNames.has('signature_verified')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN signature_verified INTEGER DEFAULT 0");
  }
  if (!recordColNames.has('verification_method')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN verification_method TEXT DEFAULT 'BIOMETRIC_CRYPTO'");
  }

  const auditCols = db.prepare("PRAGMA table_info(audit_logs)").all() as any[];
  const auditColNames = new Set(auditCols.map(c => c.name));

  if (!auditColNames.has('target_id')) {
    db.exec("ALTER TABLE audit_logs ADD COLUMN target_id TEXT");
  }
  if (!auditColNames.has('previous_value')) {
    db.exec("ALTER TABLE audit_logs ADD COLUMN previous_value TEXT");
  }
  if (!auditColNames.has('new_value')) {
    db.exec("ALTER TABLE audit_logs ADD COLUMN new_value TEXT");
  }
  if (!auditColNames.has('reason')) {
    db.exec("ALTER TABLE audit_logs ADD COLUMN reason TEXT");
  }

  const tvCols = db.prepare("PRAGMA table_info(timetable_versions)").all() as any[];
  const tvColNames = new Set(tvCols.map(c => c.name));
  if (!tvColNames.has('updated_at')) {
    db.exec("ALTER TABLE timetable_versions ADD COLUMN updated_at DATETIME");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS system_time_sync (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      synchronized_at DATETIME NOT NULL,
      classroom_timestamp INTEGER NOT NULL,
      drift_ms INTEGER DEFAULT 0,
      is_authoritative INTEGER DEFAULT 1
    );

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

    CREATE INDEX IF NOT EXISTS idx_device_bindings_student ON device_bindings(student_register_no, status);
    CREATE INDEX IF NOT EXISTS idx_attendance_challenges_student ON attendance_challenges(student_register_no, status);
  `);
}

// Automatically initialize schema on start
initDatabase();


export default db;
