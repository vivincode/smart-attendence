import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../database/db';
import crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();
import { AuditService } from '../services/audit.service';

export class StudentsController {
  static getAll(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';

      const students = db.prepare(`
        SELECT s.id, s.student_id, s.roll_number, s.biometric_enabled, s.created_at,
               u.id as user_id, u.name, u.email, u.is_active, c.name as class_name
        FROM students s
        JOIN users u ON s.user_id = u.id
        JOIN classes c ON s.class_id = c.id
        WHERE s.class_id = ?
        ORDER BY s.roll_number ASC
      `).all(classId);

      res.status(200).json({
        success: true,
        count: students.length,
        data: students
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getById(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const student = db.prepare(`
        SELECT s.id, s.student_id, s.roll_number, s.biometric_enabled, s.created_at,
               u.id as user_id, u.name, u.email, u.is_active, c.name as class_name, c.department
        FROM students s
        JOIN users u ON s.user_id = u.id
        JOIN classes c ON s.class_id = c.id
        WHERE s.id = ? OR s.student_id = ?
      `).get(id, id);

      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }

      res.status(200).json({ success: true, data: student });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static create(req: Request, res: Response): void {
    try {
      const { student_id, name, email, class_id, roll_number, password } = req.body;

      if (!student_id || !name || !class_id || !roll_number) {
        res.status(400).json({ success: false, message: 'Missing required student fields.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM students WHERE student_id = ?').get(student_id);
      if (existing) {
        res.status(409).json({ success: false, message: `Student ID ${student_id} already exists.` });
        return;
      }

      const userId = `usr-stu-${uuidv4().substring(0, 8)}`;
      const studentRowId = `stu-${uuidv4().substring(0, 8)}`;
      const passwordHash = bcrypt.hashSync(password || 'Demo@123', 10);

      const tx = db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, username, password_hash, role, name, email, is_active)
          VALUES (?, ?, ?, 'STUDENT', ?, ?, 1)
        `).run(userId, student_id, passwordHash, name, email || `${student_id.toLowerCase()}@college.edu`);

        db.prepare(`
          INSERT INTO students (id, user_id, student_id, class_id, roll_number, biometric_enabled)
          VALUES (?, ?, ?, ?, ?, 1)
        `).run(studentRowId, userId, student_id, class_id, roll_number);

        AuditService.log({
          userId: req.user?.userId,
          role: req.user?.role,
          action: 'STUDENT_CREATED',
          description: `Admin created new student ${student_id} (${name})`
        });
      });

      tx();

      res.status(201).json({
        success: true,
        message: 'Student created successfully.',
        data: { id: studentRowId, student_id, name }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static update(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const { name, email, is_active, biometric_enabled } = req.body;

      const student = db.prepare('SELECT * FROM students WHERE id = ? OR student_id = ?').get(id, id) as any;
      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found.' });
        return;
      }

      const tx = db.transaction(() => {
        if (name !== undefined || email !== undefined || is_active !== undefined) {
          db.prepare(`
            UPDATE users SET
              name = COALESCE(?, name),
              email = COALESCE(?, email),
              is_active = COALESCE(?, is_active),
              updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(name, email, is_active, student.user_id);
        }

        if (biometric_enabled !== undefined) {
          db.prepare('UPDATE students SET biometric_enabled = ? WHERE id = ?').run(biometric_enabled ? 1 : 0, student.id);
        }

        AuditService.log({
          userId: req.user?.userId,
          role: req.user?.role,
          action: 'STUDENT_UPDATED',
          description: `Updated student record for ${student.student_id}`
        });
      });

      tx();

      res.status(200).json({ success: true, message: 'Student updated successfully.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}
