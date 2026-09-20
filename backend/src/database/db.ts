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

  const recordCols = db.prepare("PRAGMA table_info(attendance_records)").all() as any[];
  const recordColNames = new Set(recordCols.map(c => c.name));

  if (!recordColNames.has('attendance_mode')) {
    db.exec("ALTER TABLE attendance_records ADD COLUMN attendance_mode TEXT DEFAULT 'REGULAR'");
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
  `);
}

// Automatically initialize schema on start
initDatabase();

export default db;
