import { Request, Response } from 'express';
import { db } from '../database/db';
import { AuditService } from '../services/audit.service';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';

export class AdminController {
  static getStats(req: Request, res: Response): void {
    try {
      const totalStudents = (db.prepare('SELECT COUNT(*) as c FROM students').get() as any).c;
      const totalTeachers = (db.prepare('SELECT COUNT(*) as c FROM teachers').get() as any).c;
      const totalTutors = (db.prepare('SELECT COUNT(*) as c FROM tutors').get() as any).c;
      const totalClasses = (db.prepare('SELECT COUNT(*) as c FROM classes').get() as any).c;
      const totalDevices = (db.prepare('SELECT COUNT(*) as c FROM esp32_devices').get() as any).c;
      const todayAttendance = (db.prepare("SELECT COUNT(*) as c FROM attendance_records WHERE date = CURRENT_DATE AND status = 'PRESENT'").get() as any).c;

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
      const periods = db.prepare('SELECT * FROM period_definitions ORDER BY period_number ASC').all();
      res.status(200).json({ success: true, data: periods });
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
        WHERE id = ?
      `).run(name, start_time, end_time, is_break, is_lunch, id);

      AuditService.log({
        userId: req.user?.userId,
        role: 'ADMIN',
        action: 'PERIOD_CONFIG_UPDATED',
        description: `Admin updated timing for period ${id} (${start_time} - ${end_time})`
      });

      res.status(200).json({ success: true, message: 'Period timing updated successfully.' });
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
