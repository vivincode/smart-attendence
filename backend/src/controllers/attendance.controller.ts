import { Request, Response } from 'express';
import { db } from '../database/db';
import { AttendanceService } from '../services/attendance.service';
import { SessionService } from '../services/session.service';
import { ChallengeService, DeviceBindingService } from '../services/crypto.service';
import { AuditService } from '../services/audit.service';
import { getTodayDateString, getCurrentPeriod } from '../utils/date';

export class AttendanceController {
  /**
   * POST /api/attendance/challenge
   * Issues a short-lived, single-use cryptographic challenge bound to the student, device, period, and session window.
   */
  static issueChallenge(req: Request, res: Response): void {
    try {
      const {
        studentRegisterNo,
        studentId,
        deviceBindingId,
        period,
        session,
        sessionWindow,
        sessionType
      } = req.body;

      const effectiveStudentCode =
        studentRegisterNo || studentId || req.user?.studentId || req.user?.username || '';
      const effectivePeriod = Number(period || getCurrentPeriod()?.period_number || 2);
      const effectiveSession = String(session || sessionWindow || sessionType || 'FIRST')
        .trim()
        .toUpperCase();

      if (!effectiveStudentCode) {
        res.status(400).json({
          success: false,
          errorCode: 'MISSING_STUDENT_ID',
          message: 'studentRegisterNo is required.'
        });
        return;
      }

      if (
        req.user &&
        req.user.role === 'STUDENT' &&
        req.user.username &&
        !DeviceBindingService.isSameStudent(req.user.username, String(effectiveStudentCode))
      ) {
        AuditService.log({
          userId: req.user.userId,
          role: 'STUDENT',
          action: 'ATTENDANCE_REJECTED',
          targetId: String(effectiveStudentCode).trim(),
          description: `Account mismatch: ${req.user.username} attempted to request challenge for ${effectiveStudentCode}`,
          ipAddress: req.ip
        });
        res.status(403).json({
          success: false,
          errorCode: 'ACCOUNT_MISMATCH',
          message: 'You can only request an attendance challenge for your own logged-in student account.'
        });
        return;
      }

      const student = DeviceBindingService.findStudent(effectiveStudentCode);
      if (!student) {
        res.status(404).json({
          success: false,
          errorCode: 'STUDENT_NOT_FOUND',
          message: 'Student account not found.'
        });
        return;
      }

      // Pre-validate that the classroom attendance session is ACTIVE and window is open
      const sessionValidation = AttendanceService.validateAttendanceRequest({
        userId: student.user_id,
        studentCode: student.student_id,
        classId: student.class_id || 'class-ece-c',
        periodNumber: effectivePeriod,
        sessionType: effectiveSession as any
      });

      const sessionStateErrors = [
        'SESSION_NOT_FOUND',
        'SESSION_CLOSED',
        'SESSION_PAUSED',
        'SESSION_NOT_STARTED',
        'SESSION_EXPIRED',
        'SESSION_NOT_ACTIVE',
        'WINDOW_CLOSED',
        'BREAK_PERIOD',
        'LUNCH_PERIOD',
        'INVALID_PERIOD'
      ];

      if (!sessionValidation.isValid && sessionStateErrors.includes(sessionValidation.errorCode || '')) {
        AuditService.log({
          userId: student.user_id,
          role: 'STUDENT',
          action: 'ATTENDANCE_REJECTED',
          targetId: student.student_id,
          description: `Challenge rejected for ${student.student_id}: ${sessionValidation.errorMessage}`,
          ipAddress: req.ip
        });
        res.status(400).json({
          success: false,
          errorCode: sessionValidation.errorCode || 'SESSION_NOT_ACTIVE',
          message: sessionValidation.errorMessage || 'Attendance session is not active.'
        });
        return;
      }

      const challenge = ChallengeService.createChallenge({
        studentRegisterNo: student.student_id,
        deviceBindingId,
        period: effectivePeriod,
        session: effectiveSession,
        ipAddress: req.ip
      });

      if (!sessionValidation.isValid) {
        AuditService.log({
          userId: student.user_id,
          role: 'STUDENT',
          action: 'ATTENDANCE_REJECTED',
          targetId: student.student_id,
          description: `Challenge rejected for ${student.student_id}: ${sessionValidation.errorMessage}`,
          ipAddress: req.ip
        });
        res.status(400).json({
          success: false,
          errorCode: sessionValidation.errorCode || 'VALIDATION_FAILED',
          message: sessionValidation.errorMessage || 'Attendance validation failed.'
        });
        return;
      }

      res.status(200).json({
        success: true,
        ...challenge,
        data: challenge
      });
    } catch (err: any) {
      res.status(err.status || 400).json({
        success: false,
        errorCode: err.errorCode || 'CHALLENGE_ERROR',
        message: err.message || 'Failed to issue attendance challenge.'
      });
    }
  }

  /**
   * POST /api/attendance/verify
   * Verifies single-use challenge + Android Keystore cryptographic signature and marks attendance.
   */
  static verifyAttendance(req: Request, res: Response): void {
    try {
      const {
        challengeId,
        studentRegisterNo,
        studentId,
        deviceBindingId,
        period,
        session,
        sessionWindow,
        sessionType,
        timestamp,
        signature,
        subjectCode,
        biometricVerified
      } = req.body;

      const effectiveStudentCode =
        studentRegisterNo || studentId || req.user?.studentId || req.user?.username || '';

      // Explicitly reject boolean-only requests lacking challenge + signature
      if (biometricVerified !== undefined && (!challengeId || !signature)) {
        AuditService.log({
          userId: req.user?.userId,
          role: 'STUDENT',
          action: 'ATTENDANCE_REJECTED',
          targetId: String(effectiveStudentCode),
          description: `Rejected boolean-only biometricVerified attendance request for ${effectiveStudentCode}`,
          ipAddress: req.ip
        });
        res.status(403).json({
          success: false,
          errorCode: 'BOOLEAN_BIOMETRIC_REJECTED',
          message: 'Boolean biometricVerified flag is not trusted. Cryptographic challenge-response signature is required.'
        });
        return;
      }

      if (
        req.user &&
        req.user.role === 'STUDENT' &&
        req.user.username &&
        effectiveStudentCode &&
        !DeviceBindingService.isSameStudent(req.user.username, String(effectiveStudentCode))
      ) {
        AuditService.log({
          userId: req.user.userId,
          role: 'STUDENT',
          action: 'ATTENDANCE_REJECTED',
          targetId: String(effectiveStudentCode),
          description: `Account mismatch: ${req.user.username} attempted to verify attendance for ${effectiveStudentCode}`,
          ipAddress: req.ip
        });
        res.status(403).json({
          success: false,
          errorCode: 'ACCOUNT_MISMATCH',
          message: 'You can only verify attendance for your own logged-in student account.'
        });
        return;
      }

      const effectivePeriod = Number(period || 2);
      const effectiveSession = String(session || sessionWindow || sessionType || 'FIRST')
        .trim()
        .toUpperCase();

      const verified = ChallengeService.verifyChallengeAndConsume({
        challengeId,
        studentRegisterNo: String(effectiveStudentCode).trim(),
        deviceBindingId,
        period: effectivePeriod,
        session: effectiveSession,
        timestamp,
        signature,
        ipAddress: req.ip
      });

      const result = AttendanceService.markAttendance({
        userId: verified.student.user_id,
        studentCode: verified.studentRegisterNo,
        classId: verified.student.class_id || 'class-ece-c',
        periodNumber: effectivePeriod,
        subjectCode,
        sessionType: effectiveSession as any,
        authenticationMethod: 'BIOMETRIC',
        deviceId: verified.deviceBindingId,
        deviceBindingId: verified.deviceBindingId,
        challengeId: verified.challengeId,
        signatureVerified: true,
        verificationMethod: 'BIOMETRIC_CRYPTO',
        ipAddress: req.ip
      });

      res.status(200).json({
        success: true,
        message: '✓ Attendance Verified & Marked Successfully',
        cryptographicVerification: {
          verified: true,
          challengeId: verified.challengeId,
          deviceBindingId: verified.deviceBindingId,
          verificationMethod: 'CRYPTO_BIOMETRIC'
        },
        ...result,
        data: result
      });
    } catch (err: any) {
      res.status(err.status || 400).json({
        success: false,
        errorCode: err.errorCode || 'VERIFICATION_FAILED',
        message: err.message || 'Cryptographic attendance verification failed.'
      });
    }
  }

  /**
   * Student marks attendance using Android System Biometric Verification (supports First Session, Second Session, or Both)
   */
  static markAttendance(req: Request, res: Response): void {
    try {
      if (!req.user || req.user.role !== 'STUDENT') {
        res.status(403).json({ success: false, message: 'Forbidden: Only students can mark attendance.' });
        return;
      }

      const {
        period,
        subjectCode,
        authenticationMethod,
        sessionType,
        session,
        sessionWindow,
        deviceId,
        deviceBindingId,
        challengeId,
        signature,
        timestamp,
        biometricVerified
      } = req.body;

      const studentCode = req.user.studentId || req.user.username;

      // Reject boolean-only bypass attempts
      if (biometricVerified !== undefined && (!challengeId || !signature)) {
        AuditService.log({
          userId: req.user.userId,
          role: 'STUDENT',
          action: 'ATTENDANCE_REJECTED',
          targetId: studentCode,
          description: `Rejected boolean-only biometricVerified request for ${studentCode}`,
          ipAddress: req.ip
        });
        res.status(403).json({
          success: false,
          errorCode: 'BOOLEAN_BIOMETRIC_REJECTED',
          message: 'Boolean biometricVerified flag is not trusted. Cryptographic challenge-response signature is required.'
        });
        return;
      }

      if (!period) {
        res.status(400).json({ success: false, message: 'Period number is required.' });
        return;
      }

      const effectiveSession = (sessionType || session || sessionWindow)
        ? (String(sessionType || session || sessionWindow).toUpperCase() as any)
        : undefined;

      // Check if the student has a cryptographic binding record or supplied cryptographic fields
      const existingCryptoBinding = db.prepare(`
        SELECT id, status FROM device_bindings
        WHERE UPPER(student_register_no) = UPPER(?)
        ORDER BY registered_at DESC
        LIMIT 1
      `).get(studentCode) as any;

      let verifiedChallengeId: string | undefined;
      let verifiedBindingId: string | undefined;
      let isSigVerified = false;

      if (challengeId || signature || deviceBindingId || existingCryptoBinding) {
        const verified = ChallengeService.verifyChallengeAndConsume({
          challengeId,
          studentRegisterNo: studentCode,
          deviceBindingId: deviceBindingId || deviceId,
          period: Number(period),
          session: effectiveSession || 'FIRST',
          timestamp,
          signature,
          ipAddress: req.ip
        });
        verifiedChallengeId = verified.challengeId;
        verifiedBindingId = verified.deviceBindingId;
        isSigVerified = true;
      }

      const classId = req.user.classId || 'class-ece-c';

      const result = AttendanceService.markAttendance({
        userId: req.user.userId,
        studentCode,
        classId,
        periodNumber: Number(period),
        subjectCode,
        sessionType: effectiveSession,
        authenticationMethod: authenticationMethod || 'BIOMETRIC',
        deviceId: verifiedBindingId || deviceId,
        deviceBindingId: verifiedBindingId,
        challengeId: verifiedChallengeId,
        signatureVerified: isSigVerified,
        verificationMethod: isSigVerified ? 'BIOMETRIC_CRYPTO' : (authenticationMethod || 'BIOMETRIC'),
        ipAddress: req.ip
      });

      res.status(200).json({
        success: true,
        message: '✓ Attendance Marked Successfully',
        data: result
      });
    } catch (err: any) {
      console.error('Error marking attendance:', err.message);
      res.status(err.status || 400).json({
        success: false,
        errorCode: err.errorCode,
        message: err.message || 'Unable to mark attendance.'
      });
    }
  }

  /**
   * Student marks First Session attendance (POST /api/attendance/first-session)
   */
  static markFirstSession(req: Request, res: Response): void {
    req.body.sessionType = 'FIRST';
    if (!req.body.period) {
      const p = getCurrentPeriod();
      req.body.period = p?.period_number || 2;
    }
    if (!req.body.authenticationMethod) {
      req.body.authenticationMethod = 'BIOMETRIC';
    }
    AttendanceController.markAttendance(req, res);
  }

  /**
   * Student marks Second Session attendance (POST /api/attendance/second-session)
   */
  static markSecondSession(req: Request, res: Response): void {
    req.body.sessionType = 'SECOND';
    if (!req.body.period) {
      const p = getCurrentPeriod();
      req.body.period = p?.period_number || 2;
    }
    if (!req.body.authenticationMethod) {
      req.body.authenticationMethod = 'BIOMETRIC';
    }
    AttendanceController.markAttendance(req, res);
  }

  /**
   * Admin / Teacher / Tutor manually marks or modifies a student's attendance with mandatory Reason
   */
  static markManualAttendance(req: Request, res: Response): void {
    try {
      const { studentId, registerNo, classId, date, periodNumber, period, status, firstSession, secondSession, reason } = req.body;
      const targetStudentId = studentId || registerNo;

      if (!targetStudentId || !status) {
        res.status(400).json({ success: false, message: 'studentId/registerNo and status (PRESENT/ABSENT/EXCUSED) are required.' });
        return;
      }

      if (!reason || !String(reason).trim()) {
        res.status(400).json({ success: false, message: 'Reason is mandatory for manual attendance entry.' });
        return;
      }

      const result = AttendanceService.markManualAttendance({
        adminUserId: req.user?.userId || 'admin-001',
        adminRole: req.user?.role || 'ADMIN',
        studentId: String(targetStudentId).trim(),
        classId: classId || 'class-ece-c',
        date,
        periodNumber: Number(periodNumber || period || 2),
        status: String(status).toUpperCase() as any,
        firstSession: firstSession ? (String(firstSession).toUpperCase() as any) : undefined,
        secondSession: secondSession ? (String(secondSession).toUpperCase() as any) : undefined,
        reason: String(reason).trim(),
        ipAddress: req.ip
      });

      res.status(200).json({
        success: true,
        message: `Manual attendance recorded for ${result.studentId} (${result.finalStatus}).`,
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Get current attendance session for the classroom
   */
  static getCurrentSession(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';
      const period = req.query.period ? Number(req.query.period) : undefined;

      const data = SessionService.getCurrentSession(classId, period);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Teacher starts attendance session
   */
  static startSession(req: Request, res: Response): void {
    try {
      const { classId, periodNumber, subjectId, teacherId, activeWindow, sessionWindow } = req.body;
      const userId = req.user?.userId || 'usr-tea-001';

      const effectiveClassId = classId || 'class-ece-c';
      const effectivePeriod = periodNumber ? Number(periodNumber) : (getCurrentPeriod()?.period_number || 2);
      const effectiveSubject = subjectId || undefined;
      const effectiveTeacher = teacherId || req.user?.teacherId || undefined;

      const session = SessionService.startSession({
        classId: effectiveClassId,
        periodNumber: effectivePeriod,
        subjectId: effectiveSubject,
        teacherId: effectiveTeacher,
        userId,
        activeWindow: (activeWindow || sessionWindow || 'BOTH') as any
      });

      res.status(200).json({
        success: true,
        message: 'Attendance session is now ACTIVE.',
        data: session
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Teacher pauses attendance session
   */
  static pauseSession(req: Request, res: Response): void {
    try {
      const { sessionId } = req.body;
      if (!sessionId) {
        res.status(400).json({ success: false, message: 'Session ID is required.' });
        return;
      }

      const result = SessionService.pauseSession(sessionId, req.user?.userId || 'system');
      res.status(200).json({
        success: true,
        message: 'Attendance session PAUSED.',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Teacher resumes attendance session
   */
  static resumeSession(req: Request, res: Response): void {
    try {
      const { sessionId } = req.body;
      if (!sessionId) {
        res.status(400).json({ success: false, message: 'Session ID is required.' });
        return;
      }

      const result = SessionService.resumeSession(sessionId, req.user?.userId || 'system');
      res.status(200).json({
        success: true,
        message: 'Attendance session RESUMED (ACTIVE).',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Teacher closes attendance session
   */
  static closeSession(req: Request, res: Response): void {
    try {
      const { sessionId } = req.body;
      if (!sessionId) {
        res.status(400).json({ success: false, message: 'Session ID is required.' });
        return;
      }

      const result = SessionService.closeSession(sessionId, req.user?.userId || 'system');
      res.status(200).json({
        success: true,
        message: 'Attendance session CLOSED and finalized.',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Admin / Teacher manually activates attendance with duration and window (FIRST / SECOND / BOTH)
   */
  static activateManualSession(req: Request, res: Response): void {
    try {
      const { classId, periodNumber, period, durationMinutes, duration, sessionWindow, activeWindow, subjectId, teacherId, reason } = req.body;
      const userId = req.user?.userId || 'admin-001';
      const dur = durationMinutes ? Number(durationMinutes) : (duration ? Number(duration) : 5);
      const win = (sessionWindow || activeWindow || 'BOTH').toUpperCase() as 'FIRST' | 'SECOND' | 'BOTH';

      const result = SessionService.activateManualSession({
        classId: classId || 'class-ece-c',
        periodNumber: (periodNumber || period) ? Number(periodNumber || period) : 2,
        durationMinutes: dur,
        sessionWindow: win,
        subjectId,
        teacherId,
        userId,
        reason
      });

      res.status(200).json({
        success: true,
        message: `Manual attendance session (${win}) ACTIVATED for ${dur} minutes.`,
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Admin / Teacher extends manual attendance session
   */
  static extendManualSession(req: Request, res: Response): void {
    try {
      const { sessionId, additionalMinutes } = req.body;
      if (!sessionId) {
        res.status(400).json({ success: false, message: 'Session ID is required.' });
        return;
      }

      const result = SessionService.extendManualSession(
        sessionId,
        additionalMinutes ? Number(additionalMinutes) : 5,
        req.user?.userId || 'admin-001'
      );

      res.status(200).json({
        success: true,
        message: `Attendance session extended by ${additionalMinutes || 5} minutes.`,
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Admin / Teacher closes manual attendance session
   */
  static closeManualSession(req: Request, res: Response): void {
    try {
      const { sessionId } = req.body;
      if (!sessionId) {
        res.status(400).json({ success: false, message: 'Session ID is required.' });
        return;
      }

      const result = SessionService.closeSession(sessionId, req.user?.userId || 'admin-001');
      res.status(200).json({
        success: true,
        message: 'Manual attendance session CLOSED immediately.',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Live attendance data for a session (Teacher live screen)
   */
  static getLiveSessionStats(req: Request, res: Response): void {
    try {
      const sessionId = req.params.sessionId as string;
      const stats = SessionService.getSessionLiveStats(sessionId);
      res.status(200).json({ success: true, data: stats });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Today's attendance for current user / class
   */
  static getTodayAttendance(req: Request, res: Response): void {
    try {
      const today = getTodayDateString();
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';

      let records;
      if (req.user?.role === 'STUDENT') {
        const student = db.prepare('SELECT id FROM students WHERE user_id = ?').get(req.user.userId) as any;
        records = db.prepare(`
          SELECT ar.*, s.name as subject_name, s.code as subject_code
          FROM attendance_records ar
          JOIN subjects s ON ar.subject_id = s.id
          WHERE ar.student_id = ? AND ar.date = ?
          ORDER BY ar.period ASC
        `).all(student?.id || '', today);
      } else {
        records = db.prepare(`
          SELECT ar.*, s.name as subject_name, stu.student_id as student_code, u.name as student_name
          FROM attendance_records ar
          JOIN subjects s ON ar.subject_id = s.id
          JOIN students stu ON ar.student_id = stu.id
          JOIN users u ON stu.user_id = u.id
          WHERE ar.class_id = ? AND ar.date = ?
          ORDER BY ar.period ASC, stu.roll_number ASC
        `).all(classId, today);
      }

      res.status(200).json({ success: true, date: today, records });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Student attendance history and analytics
   */
  static getStudentAttendanceHistory(req: Request, res: Response): void {
    try {
      const studentIdParam = (req.params.id as string) || req.user?.studentId;

      const student = db.prepare(`
        SELECT s.*, u.name, u.email, c.name as class_name
        FROM students s
        JOIN users u ON s.user_id = u.id
        JOIN classes c ON s.class_id = c.id
        WHERE s.student_id = ? OR s.id = ?
      `).get(studentIdParam, studentIdParam) as any;

      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }

      // Attendance records
      const records = db.prepare(`
        SELECT ar.*, s.name as subject_name, s.code as subject_code,
               u.name as teacher_name, tv.version_number as timetable_version
        FROM attendance_records ar
        JOIN subjects s ON ar.subject_id = s.id
        JOIN teachers t ON ar.teacher_id = t.id
        JOIN users u ON t.user_id = u.id
        JOIN timetable_versions tv ON ar.timetable_version_id = tv.id
        WHERE ar.student_id = ?
        ORDER BY ar.date DESC, ar.period ASC
      `).all(student.id) as any[];

      // Analytics & Shortage Calculator
      const totalClasses = records.length;
      const presentCount = records.filter(r => r.status === 'PRESENT' || r.final_status === 'EXCUSED').length;
      const absentCount = records.filter(r => r.status === 'ABSENT' && r.final_status !== 'EXCUSED').length;
      const overallPercentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : 100;

      const threshRow = db.prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'MIN_ATTENDANCE_THRESHOLD'").get() as any;
      const threshold = Math.min(99, Math.max(1, parseInt(threshRow?.setting_value || '75', 10) || 75));
      const tRatio = threshold / 100;

      // Classes needed to reach threshold: (present + x) / (total + x) >= tRatio => x >= (tRatio * total - present) / (1 - tRatio)
      let classesNeeded = 0;
      let classesCanMiss = 0;
      if (totalClasses > 0) {
        if (presentCount / totalClasses < tRatio) {
          classesNeeded = Math.max(0, Math.ceil((tRatio * totalClasses - presentCount) / (1 - tRatio)));
        } else {
          // (present) / (total + y) >= tRatio => y <= (present / tRatio) - total
          classesCanMiss = Math.max(0, Math.floor(presentCount / tRatio - totalClasses));
        }
      }

      // Subject-wise analytics
      const subjectMap: Record<string, { code: string; name: string; total: number; present: number }> = {};
      for (const r of records) {
        if (!subjectMap[r.subject_code]) {
          subjectMap[r.subject_code] = { code: r.subject_code, name: r.subject_name, total: 0, present: 0 };
        }
        subjectMap[r.subject_code].total += 1;
        if (r.status === 'PRESENT' || r.final_status === 'EXCUSED') {
          subjectMap[r.subject_code].present += 1;
        }
      }

      const subjectAnalytics = Object.values(subjectMap).map(s => {
        const pct = s.total > 0 ? Math.round((s.present / s.total) * 100) : 0;
        const needed = s.total > 0 && s.present / s.total < tRatio
          ? Math.max(0, Math.ceil((tRatio * s.total - s.present) / (1 - tRatio)))
          : 0;
        const canMiss = s.total > 0 && s.present / s.total >= tRatio
          ? Math.max(0, Math.floor(s.present / tRatio - s.total))
          : 0;
        return {
          ...s,
          percentage: pct,
          classesNeeded: needed,
          classesCanMiss: canMiss
        };
      });

      res.status(200).json({
        success: true,
        data: {
          student,
          summary: {
            totalClasses,
            present: presentCount,
            absent: absentCount,
            percentage: overallPercentage,
            threshold,
            classesNeeded,
            classesCanMiss,
            shortageStatus: overallPercentage < threshold ? 'SHORTAGE' : 'SAFE'
          },
          subjectAnalytics,
          records
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}
