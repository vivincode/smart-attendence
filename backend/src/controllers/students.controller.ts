import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../database/db';
import crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();
import { AuditService } from '../services/audit.service';
import { DeviceBindingService, getPublicKeyFingerprint } from '../services/crypto.service';
import { broadcastWS } from '../websocket/ws.server';

export class StudentsController {
  static getAll(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';

      const students = db.prepare(`
        SELECT s.id, s.student_id, s.student_id as register_no, s.roll_number, s.roll_number as serial_number,
               s.biometric_enabled, s.bound_device_id, s.created_at,
               u.id as user_id, u.name, u.email, u.is_active, c.id as class_id, c.name as class_name
        FROM students s
        JOIN users u ON s.user_id = u.id
        JOIN classes c ON s.class_id = c.id
        WHERE s.class_id = ?
        ORDER BY s.roll_number ASC
      `).all(classId) as any[];

      const bindings = db.prepare(`
        SELECT * FROM device_bindings
        ORDER BY registered_at DESC
      `).all() as any[];

      const enriched = students.map((s) => {
        const regUpper = (s.student_id || '').toUpperCase();
        const stuBindings = bindings.filter(
          (b) => (b.student_register_no || '').toUpperCase() === regUpper
        );
        const activeBinding = stuBindings.find((b) => b.status === 'ACTIVE');
        const latestBinding = activeBinding || stuBindings[0] || null;
        return {
          ...s,
          registerNumber: s.student_id,
          serialNumber: s.roll_number,
          className: s.class_name,
          accountStatus: s.is_active === 0 ? 'DISABLED' : 'ACTIVE',
          deviceStatus: activeBinding ? 'ACTIVE' : latestBinding ? latestBinding.status : (s.bound_device_id ? 'ACTIVE' : 'NOT_REGISTERED'),
          deviceBindingId: latestBinding?.id || s.bound_device_id || null,
          keyAlgorithm: latestBinding?.key_algorithm || null,
          keyCurve: latestBinding?.key_curve || null,
          keySecurityLevel: latestBinding?.key_security_level || null,
          deviceModel: latestBinding?.device_model || null,
          deviceManufacturer: latestBinding?.device_manufacturer || null,
          androidVersion: latestBinding?.android_version || null,
          appVersion: latestBinding?.app_version || null,
          registeredAt: latestBinding?.registered_at || null,
          lastSeenAt: latestBinding?.last_seen_at || null,
          revokedAt: latestBinding?.revoked_at || null,
          revokeReason: latestBinding?.revoke_reason || null,
          publicKeyFingerprint: latestBinding?.public_key ? getPublicKeyFingerprint(latestBinding.public_key) : null
        };
      });

      res.status(200).json({
        success: true,
        count: enriched.length,
        data: enriched,
        students: enriched
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getById(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const student = db.prepare(`
        SELECT s.id, s.student_id, s.student_id as register_no, s.roll_number, s.roll_number as serial_number,
               s.biometric_enabled, s.bound_device_id, s.created_at,
               u.id as user_id, u.name, u.email, u.is_active, c.id as class_id, c.name as class_name, c.department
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
      const student_id = (req.body.student_id || req.body.register_no || req.body.registerNo || '').trim().toUpperCase();
      const name = (req.body.name || '').trim();
      const email = req.body.email || `${student_id.toLowerCase()}@college.edu`;
      const class_id = req.body.class_id || req.body.classId || 'class-ece-c';
      const roll_number = Number(req.body.roll_number ?? req.body.serial_number ?? req.body.serialNo ?? 0);
      const password = req.body.password;

      if (!student_id || !name || !roll_number) {
        res.status(400).json({ success: false, message: 'Serial Number, Name, and Register Number are required.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM students WHERE student_id = ?').get(student_id);
      if (existing) {
        res.status(409).json({ success: false, message: `Register Number ${student_id} already exists.` });
        return;
      }

      const userId = `usr-stu-${uuidv4().substring(0, 8)}`;
      const studentRowId = `stu-${uuidv4().substring(0, 8)}`;
      const passwordHash = bcrypt.hashSync(password || 'Demo@123', 10);

      const tx = db.transaction(() => {
        db.prepare(`
          INSERT INTO users (id, username, password_hash, role, name, email, is_active)
          VALUES (?, ?, ?, 'STUDENT', ?, ?, 1)
        `).run(userId, student_id, passwordHash, name, email);

        db.prepare(`
          INSERT INTO students (id, user_id, student_id, class_id, roll_number, biometric_enabled)
          VALUES (?, ?, ?, ?, ?, 1)
        `).run(studentRowId, userId, student_id, class_id, roll_number);

        AuditService.log({
          userId: req.user?.userId,
          role: req.user?.role || 'ADMIN',
          action: 'STUDENT_CREATED',
          targetId: student_id,
          newValue: JSON.stringify({ student_id, name, roll_number, class_id }),
          description: `Admin created student ${student_id} (${name}, Serial #${roll_number})`
        });
      });

      tx();

      res.status(201).json({
        success: true,
        message: 'Student created successfully.',
        data: { id: studentRowId, student_id, register_no: student_id, name, roll_number, serial_number: roll_number }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static update(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const { name, email, is_active, biometric_enabled, roll_number, serial_number, password, register_no, student_id } = req.body;

      const student = db.prepare(`
        SELECT s.*, u.name as current_name, u.is_active as current_active
        FROM students s JOIN users u ON s.user_id = u.id
        WHERE s.id = ? OR s.student_id = ?
      `).get(id, id) as any;

      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found.' });
        return;
      }

      const newRoll = roll_number !== undefined ? Number(roll_number) : (serial_number !== undefined ? Number(serial_number) : undefined);
      const newRegNo = (register_no || student_id) ? String(register_no || student_id).trim().toUpperCase() : undefined;

      const tx = db.transaction(() => {
        if (name !== undefined || email !== undefined || is_active !== undefined) {
          db.prepare(`
            UPDATE users SET
              name = COALESCE(?, name),
              email = COALESCE(?, email),
              is_active = COALESCE(?, is_active),
              updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(
            name ?? null,
            email ?? null,
            is_active !== undefined ? (is_active ? 1 : 0) : null,
            student.user_id
          );
        }

        if (password && String(password).trim().length >= 4) {
          const hash = bcrypt.hashSync(String(password).trim(), 10);
          db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(hash, student.user_id);
        }

        if (newRegNo && newRegNo !== student.student_id) {
          db.prepare('UPDATE users SET username = ? WHERE id = ?').run(newRegNo, student.user_id);
          db.prepare('UPDATE students SET student_id = ? WHERE id = ?').run(newRegNo, student.id);
        }

        if (newRoll !== undefined && !isNaN(newRoll)) {
          db.prepare('UPDATE students SET roll_number = ? WHERE id = ?').run(newRoll, student.id);
        }

        if (biometric_enabled !== undefined) {
          db.prepare('UPDATE students SET biometric_enabled = ? WHERE id = ?').run(biometric_enabled ? 1 : 0, student.id);
        }

        AuditService.log({
          userId: req.user?.userId,
          role: req.user?.role || 'ADMIN',
          action: 'STUDENT_UPDATED',
          targetId: student.student_id,
          previousValue: JSON.stringify({ name: student.current_name, roll_number: student.roll_number, is_active: student.current_active }),
          newValue: JSON.stringify({ name, roll_number: newRoll, is_active }),
          description: `Updated student record for ${student.student_id}`
        });
      });

      tx();

      res.status(200).json({ success: true, message: 'Student updated successfully.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * POST /api/students/:id/password
   * Admin or Tutor changes/resets student password
   */
  static changePassword(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const { password } = req.body;

      if (!password || String(password).trim().length < 4) {
        res.status(400).json({ success: false, message: 'Valid new password (min 4 chars) is required.' });
        return;
      }

      const student = db.prepare('SELECT * FROM students WHERE id = ? OR student_id = ?').get(id, id) as any;
      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found.' });
        return;
      }

      const passwordHash = bcrypt.hashSync(String(password).trim(), 10);
      db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(passwordHash, student.user_id);

      AuditService.log({
        userId: req.user?.userId,
        role: req.user?.role || 'ADMIN',
        action: 'STUDENT_PASSWORD_RESET',
        targetId: student.student_id,
        description: `Password reset for student ${student.student_id}`
      });

      res.status(200).json({
        success: true,
        message: `Password updated successfully for ${student.student_id}.`
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  private static findStudentByIdOrCode(id: string): any {
    let student = db.prepare('SELECT * FROM students WHERE id = ? OR UPPER(student_id) = UPPER(?)').get(id, id) as any;
    if (!student && /^25EC\d{3}$/i.test(id)) {
      const roll = parseInt(id.slice(4), 10);
      if (roll >= 1 && roll <= 59) {
        const regNo = `715526106${(118 + roll).toString().padStart(3, '0')}`;
        student = db.prepare('SELECT * FROM students WHERE UPPER(student_id) = UPPER(?)').get(regNo) as any;
      }
    } else if (!student && /^7155261061\d{2}$/.test(id)) {
      const roll = parseInt(id.slice(-3), 10) - 118;
      if (roll >= 1 && roll <= 59) {
        const aliasCode = `25EC${String(roll).padStart(3, '0')}`;
        student = db.prepare('SELECT * FROM students WHERE UPPER(student_id) = UPPER(?)').get(aliasCode) as any;
      }
    }
    return student;
  }

  /**
   * POST /api/students/:id/reset-device
   * Admin revokes cryptographic device binding and resets bound device ID for a student
   */
  static resetDevice(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const student = StudentsController.findStudentByIdOrCode(id);
      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found.' });
        return;
      }

      const prevDevice = student.bound_device_id || 'NONE';
      const reason = req.body?.reason || 'Admin revoked device binding';
      const revoked = DeviceBindingService.revokeDevice(
        student.student_id,
        req.user?.userId || req.user?.username || 'ADMIN001',
        reason,
        req.ip
      );

      AuditService.log({
        userId: req.user?.userId,
        role: req.user?.role || 'ADMIN',
        action: 'STUDENT_DEVICE_RESET',
        targetId: student.student_id,
        previousValue: prevDevice,
        newValue: 'REVOKED',
        reason,
        description: `Admin revoked device binding for student ${student.student_id} (was ${prevDevice})`
      });

      res.status(200).json({
        success: true,
        message: `Device binding revoked for ${student.student_id}. Student can now register a new device.`,
        data: revoked
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * DELETE /api/students/:id
   * Admin deactivates or removes a student
   */
  static remove(req: Request, res: Response): void {
    try {
      const id = req.params.id as string;
      const student = db.prepare('SELECT * FROM students WHERE id = ? OR student_id = ?').get(id, id) as any;
      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found.' });
        return;
      }

      db.prepare('UPDATE users SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(student.user_id);

      AuditService.log({
        userId: req.user?.userId,
        role: req.user?.role || 'ADMIN',
        action: 'STUDENT_DEACTIVATED',
        targetId: student.student_id,
        previousValue: 'ACTIVE',
        newValue: 'INACTIVE',
        description: `Admin deactivated student account ${student.student_id}`
      });

      res.status(200).json({
        success: true,
        message: `Student ${student.student_id} has been deactivated.`
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}
