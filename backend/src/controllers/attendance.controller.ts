import { Request, Response } from 'express';
import { db } from '../database/db';
import { AttendanceService } from '../services/attendance.service';
import { SessionService } from '../services/session.service';
import { getTodayDateString, getCurrentPeriod } from '../utils/date';

export class AttendanceController {
  /**
   * Student marks attendance using Biometric Authentication
   */
  static markAttendance(req: Request, res: Response): void {
    try {
      if (!req.user || req.user.role !== 'STUDENT') {
        res.status(403).json({ success: false, message: 'Forbidden: Only students can mark attendance.' });
        return;
      }

      const { period, subjectCode, authenticationMethod } = req.body;

      if (!period) {
        res.status(400).json({ success: false, message: 'Period number is required.' });
        return;
      }

      const studentCode = req.user.studentId || req.user.username;
      const classId = req.user.classId || 'class-ece-c';

      const result = AttendanceService.markAttendance({
        userId: req.user.userId,
        studentCode,
        classId,
        periodNumber: Number(period),
        subjectCode,
        authenticationMethod: authenticationMethod || 'BIOMETRIC',
        ipAddress: req.ip
      });

      res.status(200).json({
        success: true,
        message: '✓ Attendance Marked Successfully',
        data: result
      });
    } catch (err: any) {
      console.error('Error marking attendance:', err.message);
      res.status(400).json({
        success: false,
        message: err.message || 'Unable to mark attendance.'
      });
    }
  }

  /**
   * Get current attendance session for the classroom
   */
  static getCurrentSession(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';
      const period = req.query.period ? Number(req.query.period) : 2;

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
      const { classId, periodNumber, subjectId, teacherId } = req.body;
      const userId = req.user?.userId || 'usr-tea-001';

      const effectiveClassId = classId || 'class-ece-c';
      const effectivePeriod = periodNumber ? Number(periodNumber) : 2;
      const effectiveSubject = subjectId || 'sub-ec301';
      const effectiveTeacher = teacherId || req.user?.teacherId || 't-001';

      const session = SessionService.startSession({
        classId: effectiveClassId,
        periodNumber: effectivePeriod,
        subjectId: effectiveSubject,
        teacherId: effectiveTeacher,
        userId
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
   * Admin / Teacher manually activates attendance with duration
   */
  static activateManualSession(req: Request, res: Response): void {
    try {
      const { classId, periodNumber, durationMinutes, subjectId, teacherId, reason } = req.body;
      const userId = req.user?.userId || 'admin-001';

      const result = SessionService.activateManualSession({
        classId: classId || 'class-ece-c',
        periodNumber: periodNumber ? Number(periodNumber) : 2,
        durationMinutes: durationMinutes ? Number(durationMinutes) : 10,
        subjectId,
        teacherId,
        userId,
        reason
      });

      res.status(200).json({
        success: true,
        message: `Manual attendance session ACTIVATED for ${durationMinutes || 10} minutes.`,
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

      // Analytics
      const totalClasses = records.length;
      const presentCount = records.filter(r => r.status === 'PRESENT').length;
      const absentCount = records.filter(r => r.status === 'ABSENT').length;
      const overallPercentage = totalClasses > 0 ? Math.round((presentCount / totalClasses) * 100) : 100;

      // Subject-wise analytics
      const subjectMap: Record<string, { code: string; name: string; total: number; present: number }> = {};
      for (const r of records) {
        if (!subjectMap[r.subject_code]) {
          subjectMap[r.subject_code] = { code: r.subject_code, name: r.subject_name, total: 0, present: 0 };
        }
        subjectMap[r.subject_code].total += 1;
        if (r.status === 'PRESENT') {
          subjectMap[r.subject_code].present += 1;
        }
      }

      const subjectAnalytics = Object.values(subjectMap).map(s => ({
        ...s,
        percentage: s.total > 0 ? Math.round((s.present / s.total) * 100) : 0
      }));

      res.status(200).json({
        success: true,
        data: {
          student,
          summary: {
            totalClasses,
            present: presentCount,
            absent: absentCount,
            percentage: overallPercentage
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
