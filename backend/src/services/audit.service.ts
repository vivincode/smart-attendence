import { db } from '../database/db';
import crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();

export interface AuditLogData {
  userId?: string;
  role?: string;
  action: string;
  description: string;
  targetId?: string;
  previousValue?: string;
  newValue?: string;
  reason?: string;
  ipAddress?: string;
  deviceInfo?: string;
}

export class AuditService {
  static log(data: AuditLogData): void {
    try {
      const stmt = db.prepare(`
        INSERT INTO audit_logs (
          id, user_id, role, action, description,
          target_id, previous_value, new_value, reason,
          ip_address, device_info, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `);
      stmt.run(
        uuidv4(),
        data.userId || null,
        data.role || null,
        data.action,
        data.description,
        data.targetId || null,
        data.previousValue || null,
        data.newValue || null,
        data.reason || null,
        data.ipAddress || '127.0.0.1',
        data.deviceInfo || 'Local Classroom Node'
      );
    } catch (err) {
      console.error('Failed to write audit log:', err);
    }
  }

  static getRecentLogs(limit = 100, offset = 0) {
    return db.prepare(`
      SELECT a.*, u.name as user_name, u.username
      FROM audit_logs a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.created_at DESC
      LIMIT ? OFFSET ?
    `).all(limit, offset);
  }
}
