import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../database/db';
import { generateToken, TokenPayload } from '../utils/jwt';
import { AuditService } from '../services/audit.service';
import { DeviceBindingService } from '../services/crypto.service';

export class AuthController {
  static login(req: Request, res: Response): void {
    try {
      const rawUsername = req.body.registerNumber || req.body.username || req.body.registerNo || req.body.studentId;
      const { password, deviceId, deviceInstallationId, deviceBindingId } = req.body;

      if (!rawUsername || !password) {
        res.status(400).json({ success: false, message: 'Register Number/Username and password are required.' });
        return;
      }

      const cleanUsername = String(rawUsername).trim();

      let user = db.prepare(`
        SELECT * FROM users WHERE UPPER(username) = UPPER(?) OR LOWER(email) = LOWER(?)
      `).get(cleanUsername, cleanUsername) as any;

      // Support 715526106119..715526106177 register numbers mapped to 25EC001..25EC059 and vice-versa
      if (!user && /^7155261061\d{2}$/.test(cleanUsername)) {
        const roll = parseInt(cleanUsername.slice(-3), 10) - 118;
        if (roll >= 1 && roll <= 59) {
          const aliasCode = `25EC${String(roll).padStart(3, '0')}`;
          user = db.prepare(`SELECT * FROM users WHERE UPPER(username) = UPPER(?)`).get(aliasCode) as any;
        }
      } else if (!user && /^25EC\d{3}$/i.test(cleanUsername)) {
        const roll = parseInt(cleanUsername.slice(4), 10);
        if (roll >= 1 && roll <= 59) {
          const regNo = `715526106${(118 + roll).toString().padStart(3, '0')}`;
          user = db.prepare(`SELECT * FROM users WHERE UPPER(username) = UPPER(?)`).get(regNo) as any;
        }
      }

      if (!user) {
        res.status(401).json({ success: false, message: 'Invalid credentials. User not found.' });
        return;
      }

      if (!user.is_active) {
        res.status(403).json({ success: false, message: 'Account has been deactivated. Contact Administrator.' });
        return;
      }

      const isPasswordValid = bcrypt.compareSync(password, user.password_hash);
      if (!isPasswordValid) {
        res.status(401).json({ success: false, message: 'Invalid credentials. Password incorrect.' });
        return;
      }

      // Populate role-specific context
      const payload: TokenPayload = {
        userId: user.id,
        username: user.username,
        role: user.role,
        name: user.name,
      };

      let profileData: any = {};

      if (user.role === 'STUDENT') {
        const student = db.prepare(`
          SELECT s.*, c.name as class_name
          FROM students s
          JOIN classes c ON s.class_id = c.id
          WHERE s.user_id = ?
        `).get(user.id) as any;
        if (student) {
          const cleanDeviceId = deviceId ? String(deviceId).trim() : '';
          let boundDevice = student.bound_device_id;

          if (cleanDeviceId) {
            if (!boundDevice) {
              db.prepare('UPDATE students SET bound_device_id = ? WHERE id = ?').run(cleanDeviceId, student.id);
              boundDevice = cleanDeviceId;
              AuditService.log({
                userId: user.id,
                role: 'STUDENT',
                action: 'DEVICE_BOUND',
                targetId: student.student_id,
                newValue: cleanDeviceId,
                description: `Student ${student.student_id} bound to device ${cleanDeviceId}`,
                ipAddress: req.ip,
                deviceInfo: cleanDeviceId
              });
            } else if (boundDevice !== cleanDeviceId) {
              AuditService.log({
                userId: user.id,
                role: 'STUDENT',
                action: 'DEVICE_MISMATCH_BLOCKED',
                targetId: student.student_id,
                previousValue: boundDevice,
                newValue: cleanDeviceId,
                description: `Blocked login for ${student.student_id} from unauthorized device ${cleanDeviceId} (bound to ${boundDevice})`,
                ipAddress: req.ip,
                deviceInfo: cleanDeviceId
              });
              res.status(403).json({
                success: false,
                errorCode: 'DEVICE_MISMATCH',
                message: `Account ${student.student_id} is bound to another device. Ask Admin to reset device binding.`
              });
              return;
            }
          }

          const cryptoStatus = DeviceBindingService.getDeviceStatus(
            student.student_id,
            deviceInstallationId || cleanDeviceId || undefined,
            deviceBindingId || undefined
          );

          payload.studentId = student.student_id;
          payload.classId = student.class_id;
          profileData = {
            studentId: student.student_id,
            registerNo: student.student_id,
            registerNumber: student.student_id,
            rollNumber: student.roll_number,
            serialNumber: student.roll_number,
            classId: student.class_id,
            className: student.class_name,
            biometricEnabled: Boolean(student.biometric_enabled),
            boundDeviceId: cryptoStatus.deviceBindingId || boundDevice || null,
            deviceBindingStatus: cryptoStatus.status,
            deviceBindingId: cryptoStatus.deviceBindingId,
            isCurrentDeviceBound: cryptoStatus.isCurrentDeviceBound
          };
        }
      } else if (user.role === 'TEACHER') {
        const teacher = db.prepare('SELECT * FROM teachers WHERE user_id = ?').get(user.id) as any;
        if (teacher) {
          payload.teacherId = teacher.id;
          profileData = {
            teacherCode: teacher.teacher_id,
            teacherId: teacher.id,
            department: teacher.department,
            designation: teacher.designation
          };
        }
      } else if (user.role === 'TUTOR') {
        const tutor = db.prepare('SELECT * FROM tutors WHERE user_id = ?').get(user.id) as any;
        if (tutor) {
          payload.tutorId = tutor.id;
          payload.classId = tutor.class_id;
          profileData = {
            tutorCode: tutor.tutor_id,
            tutorId: tutor.id,
            classId: tutor.class_id
          };
        }
      } else if (user.role === 'ADMIN') {
        const admin = db.prepare('SELECT * FROM admins WHERE user_id = ?').get(user.id) as any;
        if (admin) {
          payload.adminId = admin.id;
          profileData = {
            adminCode: admin.admin_id
          };
        }
      }

      const token = generateToken(payload);

      AuditService.log({
        userId: user.id,
        role: user.role,
        action: 'LOGIN',
        description: `User ${user.username} (${user.name}) logged in successfully as ${user.role}`,
        ipAddress: req.ip,
        deviceInfo: deviceId || undefined
      });

      res.status(200).json({
        success: true,
        message: 'Login successful',
        token,
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          email: user.email,
          role: user.role,
          ...profileData
        }
      });
    } catch (err: any) {
      console.error('Login error:', err);
      res.status(500).json({ success: false, message: 'Internal server error during login' });
    }
  }

  static getProfile(req: Request, res: Response): void {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Not authenticated' });
      return;
    }

    const user = db.prepare('SELECT id, username, role, name, email, is_active, created_at FROM users WHERE id = ?').get(req.user.userId) as any;
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let extra: any = {};
    if (user.role === 'STUDENT') {
      const student = db.prepare(`
        SELECT s.*, c.name as class_name, c.department as class_department
        FROM students s
        JOIN classes c ON s.class_id = c.id
        WHERE s.user_id = ?
      `).get(user.id) as any;
      extra = { student };
    }

    res.status(200).json({
      success: true,
      user: { ...user, ...extra }
    });
  }

  static logout(req: Request, res: Response): void {
    if (req.user) {
      AuditService.log({
        userId: req.user.userId,
        role: req.user.role,
        action: 'LOGOUT',
        description: `User ${req.user.username} logged out`,
        ipAddress: req.ip
      });
    }
    res.status(200).json({ success: true, message: 'Logged out successfully' });
  }
}
