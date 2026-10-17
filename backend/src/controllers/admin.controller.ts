import { Request, Response } from 'express';
import { db } from '../database/db';
import { AuditService } from '../services/audit.service';
import { getTodayDateString } from '../utils/date';
import crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();
import bcrypt from 'bcryptjs';

export class AdminController {
  static getStats(req: Request, res: Response): void {
    try {
      const today = getTodayDateString();
      const totalStudents = (db.prepare('SELECT COUNT(*) as c FROM students').get() as any).c;
      const totalTeachers = (db.prepare('SELECT COUNT(*) as c FROM teachers').get() as any).c;
      const totalTutors = (db.prepare('SELECT COUNT(*) as c FROM tutors').get() as any).c;
      const totalClasses = (db.prepare('SELECT COUNT(*) as c FROM classes').get() as any).c;
      const totalDevices = (db.prepare('SELECT COUNT(*) as c FROM esp32_devices').get() as any).c;
      const todayAttendance = (db.prepare("SELECT COUNT(*) as c FROM attendance_records WHERE date = ? AND status = 'PRESENT'").get(today) as any).c;

      res.status(200).json({
        success: true,
        stats: {
          totalStudents,
          totalTeachers,
          totalTutors,
          activeClasses: totalClasses,
          devices: totalDevices,
          todayAttendance
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getAuditLogs(req: Request, res: Response): void {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 100;
      const offset = req.query.offset ? Number(req.query.offset) : 0;
      const logs = AuditService.getRecentLogs(limit, offset);
      res.status(200).json({ success: true, count: logs.length, data: logs });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getPeriods(req: Request, res: Response): void {
    try {
      const periods = db.prepare('SELECT * FROM period_definitions ORDER BY start_time ASC').all();
      res.status(200).json({ success: true, data: periods });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static createPeriod(req: Request, res: Response): void {
    try {
      const { period_number, name, start_time, end_time, is_break, is_lunch } = req.body;
      if (!period_number || !name || !start_time || !end_time) {
        res.status(400).json({ success: false, message: 'Period number, name, start_time, and end_time are required.' });
        return;
      }

      const id = `p-${period_number}-${uuidv4().substring(0, 4)}`;
      db.prepare(`
        INSERT OR REPLACE INTO period_definitions (id, period_number, name, start_time, end_time, is_break, is_lunch)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, Number(period_number), name, start_time, end_time, is_break ? 1 : 0, is_lunch ? 1 : 0);

      AuditService.log({
        userId: req.user?.userId,
        role: 'ADMIN',
        action: 'PERIOD_CREATED',
        targetId: String(period_number),
        newValue: `${name} (${start_time} - ${end_time})`,
        description: `Admin created period #${period_number} (${name}: ${start_time} - ${end_time})`
      });

      const periods = db.prepare('SELECT * FROM period_definitions ORDER BY start_time ASC').all();
      res.status(201).json({ success: true, message: 'Period created successfully.', data: periods });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static updatePeriod(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const { name, start_time, end_time, is_break, is_lunch } = req.body;

      db.prepare(`
        UPDATE period_definitions
        SET name = COALESCE(?, name),
            start_time = COALESCE(?, start_time),
            end_time = COALESCE(?, end_time),
            is_break = COALESCE(?, is_break),
            is_lunch = COALESCE(?, is_lunch)
        WHERE id = ? OR CAST(period_number AS TEXT) = ?
      `).run(name ?? null, start_time ?? null, end_time ?? null, is_break !== undefined ? (is_break ? 1 : 0) : null, is_lunch !== undefined ? (is_lunch ? 1 : 0) : null, id, id);

      AuditService.log({
        userId: req.user?.userId,
        role: 'ADMIN',
        action: 'PERIOD_CONFIG_UPDATED',
        targetId: id,
        newValue: `${name || id} (${start_time} - ${end_time})`,
        description: `Admin updated timing for period ${id} (${start_time} - ${end_time})`
      });

      res.status(200).json({ success: true, message: 'Period timing updated successfully.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static deletePeriod(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      db.prepare('DELETE FROM period_definitions WHERE id = ? OR CAST(period_number AS TEXT) = ?').run(id, id);

      AuditService.log({
        userId: req.user?.userId,
        role: 'ADMIN',
        action: 'PERIOD_DELETED',
        targetId: id,
        description: `Admin deleted period ${id}`
      });

      res.status(200).json({ success: true, message: 'Period deleted successfully.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getSettings(req: Request, res: Response): void {
    try {
      const settings = db.prepare('SELECT * FROM system_settings').all();
      res.status(200).json({ success: true, data: settings });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static updateSetting(req: Request, res: Response): void {
    try {
      const { key, value } = req.body;
      if (!key) {
        res.status(400).json({ success: false, message: 'Setting key is required.' });
        return;
      }

      db.prepare(`
        UPDATE system_settings
        SET setting_value = ?, updated_at = CURRENT_TIMESTAMP
        WHERE setting_key = ?
      `).run(value, key);

      AuditService.log({
        userId: req.user?.userId,
        role: 'ADMIN',
        action: 'SYSTEM_SETTING_UPDATED',
        description: `Admin updated setting ${key} to "${value}"`
      });

      res.status(200).json({ success: true, message: `Setting ${key} updated successfully.` });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getTeachers(req: Request, res: Response): void {
    try {
      const teachers = db.prepare(`
        SELECT t.*, u.name, u.email, u.username, u.is_active
        FROM teachers t
        JOIN users u ON t.user_id = u.id
        ORDER BY u.name ASC
      `).all();
      res.status(200).json({ success: true, count: teachers.length, data: teachers });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getTutors(req: Request, res: Response): void {
    try {
      const tutors = db.prepare(`
        SELECT t.*, u.name, u.email, u.username, u.is_active, c.name as class_name
        FROM tutors t
        JOIN users u ON t.user_id = u.id
        JOIN classes c ON t.class_id = c.id
        ORDER BY u.name ASC
      `).all();
      res.status(200).json({ success: true, count: tutors.length, data: tutors });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}
