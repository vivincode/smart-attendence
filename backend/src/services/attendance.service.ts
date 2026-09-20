import { db } from '../database/db';
import crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();
import { getTodayDateString, getCurrentTimeString } from '../utils/date';
import { AuditService } from './audit.service';
import { broadcastWS } from '../websocket/ws.server';

import { TimeService } from './time.service';
import { SessionService } from './session.service';

export interface MarkAttendanceParams {
  userId: string;
  studentCode: string; // e.g. 25EC001
  classId: string;
  periodNumber: number;
  subjectCode?: string;
  authenticationMethod?: 'BIOMETRIC' | 'FACE_VERIFICATION' | 'MANUAL_OVERRIDE' | string;
  ipAddress?: string;
}

export interface ValidationResult {
  isValid: boolean;
  errorCode?: string;
  errorMessage?: string;
  data?: {
    studentId: string;
    studentName: string;
    rollNumber: number;
    classId: string;
    subjectId: string;
    teacherId: string;
    timetableVersionId: string;
    sessionId: string;
    date: string;
    period: number;
    attendanceMode: 'REGULAR' | 'MANUAL_OVERRIDE';
  };
}

export class AttendanceService {
  /**
   * The 17-Point Attendance Validation Engine
   */
  static validateAttendanceRequest(params: MarkAttendanceParams): ValidationResult {
    const today = TimeService.getTodayDate();
    const currentTime = TimeService.getCurrentTime();

    // 16. Request is authenticated (caller passed authenticated userId)
    if (!params.userId) {
      return { isValid: false, errorCode: 'AUTH_REQUIRED', errorMessage: 'Authentication required.' };
    }

    // 1. Student exists
    // 2. Student account is active
    const studentUser = db.prepare(`
      SELECT s.id as student_row_id, s.student_id, s.class_id, s.roll_number, s.biometric_enabled,
             u.id as user_id, u.is_active, u.role, u.name as student_name
      FROM students s
      JOIN users u ON s.user_id = u.id
      WHERE s.student_id = ? OR u.id = ?
    `).get(params.studentCode, params.userId) as any;

    if (!studentUser) {
      return { isValid: false, errorCode: 'STUDENT_NOT_FOUND', errorMessage: 'Student does not exist.' };
    }

    if (!studentUser.is_active) {
      return { isValid: false, errorCode: 'ACCOUNT_INACTIVE', errorMessage: 'Student account is inactive.' };
    }

    // 17. User has permission to perform the operation (must be STUDENT)
    if (studentUser.role !== 'STUDENT') {
      return { isValid: false, errorCode: 'FORBIDDEN', errorMessage: 'Only students can mark student attendance.' };
    }

    // 3. Student belongs to the class
    if (studentUser.class_id !== params.classId) {
      return { isValid: false, errorCode: 'CLASS_MISMATCH', errorMessage: 'Student does not belong to this class.' };
    }

    // Check period definition
    const periodDef = db.prepare(`SELECT * FROM period_definitions WHERE period_number = ?`).get(params.periodNumber) as any;
    if (!periodDef) {
      return { isValid: false, errorCode: 'INVALID_PERIOD', errorMessage: 'Invalid period number.' };
    }

    // 12. Current period is not a break
    if (periodDef.is_break === 1) {
      return { isValid: false, errorCode: 'BREAK_PERIOD', errorMessage: 'This is a break period. Attendance cannot be marked.' };
    }

    // 13. Current period is not lunch
    if (periodDef.is_lunch === 1) {
      return { isValid: false, errorCode: 'LUNCH_PERIOD', errorMessage: 'This is lunch time. Attendance cannot be marked.' };
    }

    // 8. Attendance session exists
    const session = db.prepare(`
      SELECT * FROM attendance_sessions
      WHERE class_id = ? AND date = ? AND period_number = ?
    `).get(params.classId, today, params.periodNumber) as any;

    if (!session) {
      return {
        isValid: false,
        errorCode: 'SESSION_NOT_FOUND',
        errorMessage: 'Attendance session does not exist for this class, date, and period.'
      };
    }

    const isManualOverride = Boolean(session.is_manual_override);

    // Check manual override expiration
    if (isManualOverride && session.expires_at) {
      const expiresAtMs = new Date(session.expires_at).getTime();
      if (!isNaN(expiresAtMs) && Date.now() >= expiresAtMs) {
        SessionService.closeSession(session.id, 'system-auto-expiry');
        return { isValid: false, errorCode: 'SESSION_EXPIRED', errorMessage: 'Attendance window has expired.' };
      }
    }

    // 9. Attendance session state check
    if (session.status === 'NOT_STARTED') {
      return { isValid: false, errorCode: 'SESSION_NOT_STARTED', errorMessage: 'Attendance session is not started yet.' };
    }
    if (session.status === 'PAUSED') {
      return { isValid: false, errorCode: 'SESSION_PAUSED', errorMessage: 'Attendance session is currently paused by the teacher.' };
    }
    if (session.status === 'CLOSED') {
      return { isValid: false, errorCode: 'SESSION_CLOSED', errorMessage: 'Attendance session is closed.' };
    }
    if (session.status !== 'ACTIVE') {
      return { isValid: false, errorCode: 'SESSION_NOT_ACTIVE', errorMessage: 'Attendance session is not active.' };
    }

    // 5. Correct date
    if (session.date !== today) {
      return { isValid: false, errorCode: 'DATE_MISMATCH', errorMessage: 'Attendance date mismatch.' };
    }

    // 6. Correct period
    if (session.period_number !== params.periodNumber) {
      return { isValid: false, errorCode: 'PERIOD_MISMATCH', errorMessage: 'Period does not match the active session.' };
    }

    // 7. Correct subject
    if (params.subjectCode && !isManualOverride) {
      const subject = db.prepare(`SELECT code FROM subjects WHERE id = ?`).get(session.subject_id) as any;
      if (subject && subject.code !== params.subjectCode) {
        return { isValid: false, errorCode: 'SUBJECT_MISMATCH', errorMessage: 'Subject does not match the active session.' };
      }
    }

    // 11. Duplicate check: Student has not already marked attendance for this session
    const existingRecord = db.prepare(`
      SELECT id FROM attendance_records
      WHERE student_id = ? AND date = ? AND period = ? AND class_id = ?
    `).get(studentUser.student_row_id, today, params.periodNumber, params.classId);

    if (existingRecord) {
      return { isValid: false, errorCode: 'DUPLICATE_ATTENDANCE', errorMessage: 'Attendance already marked for this session.' };
    }

    return {
      isValid: true,
      data: {
        studentId: studentUser.student_row_id,
        studentName: studentUser.student_name,
        rollNumber: studentUser.roll_number,
        classId: params.classId,
        subjectId: session.subject_id,
        teacherId: session.teacher_id,
        timetableVersionId: session.timetable_version_id,
        sessionId: session.id,
        date: today,
        period: params.periodNumber,
        attendanceMode: isManualOverride ? 'MANUAL_OVERRIDE' : 'REGULAR'
      }
    };
  }

  /**
   * Execute student attendance record creation
   */
  static markAttendance(params: MarkAttendanceParams): any {
    const validation = this.validateAttendanceRequest(params);
    if (!validation.isValid || !validation.data) {
      throw new Error(validation.errorMessage || 'Attendance validation failed');
    }

    const { data } = validation;
    const recordId = `att-${data.date}-p${data.period}-${params.studentCode}`;
    const timestamp = new Date().toISOString();
    const authMethod = params.authenticationMethod || 'BIOMETRIC';
    const dbAuthMethod = authMethod === 'MANUAL_OVERRIDE' ? 'MANUAL_OVERRIDE' : 'BIOMETRIC';

    const insertStmt = db.prepare(`
      INSERT INTO attendance_records (
        id, student_id, class_id, subject_id, teacher_id,
        date, period, timestamp, status, authentication_method,
        attendance_mode, timetable_version_id, attendance_session_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PRESENT', ?, ?, ?, ?)
    `);

    insertStmt.run(
      recordId,
      data.studentId,
      data.classId,
      data.subjectId,
      data.teacherId,
      data.date,
      data.period,
      timestamp,
      dbAuthMethod,
      data.attendanceMode,
      data.timetableVersionId,
      data.sessionId
    );

    // Get current counts for class
    const counts = this.getSessionAttendanceCounts(data.sessionId);

    // Log to audit log
    AuditService.log({
      userId: params.userId,
      role: 'STUDENT',
      action: 'ATTENDANCE_MARKED',
      description: `Student ${params.studentCode} (${data.studentName}) marked PRESENT for Period ${data.period} via ${authMethod} (${data.attendanceMode})`,
      ipAddress: params.ipAddress
    });

    // Broadcast live event via WebSocket!
    broadcastWS('ATTENDANCE_MARKED', {
      sessionId: data.sessionId,
      studentId: params.studentCode,
      studentName: data.studentName,
      rollNumber: data.rollNumber,
      status: 'PRESENT',
      timestamp,
      attendanceMode: data.attendanceMode,
      presentCount: counts.present,
      absentCount: counts.absent,
      totalCount: counts.total
    });

    // Subject details for confirmation
    const subject = db.prepare('SELECT name, code FROM subjects WHERE id = ?').get(data.subjectId) as any;

    return {
      recordId,
      studentCode: params.studentCode,
      studentName: data.studentName,
      subjectName: subject?.name || 'Class Subject',
      subjectCode: subject?.code || '',
      period: data.period,
      date: data.date,
      time: TimeService.getCurrentTime(),
      timestamp,
      status: 'PRESENT',
      mode: data.attendanceMode === 'MANUAL_OVERRIDE' ? 'Manual Override' : 'Regular',
      authenticationMethod: authMethod,
      presentCount: counts.present,
      absentCount: counts.absent,
      totalStudents: counts.total
    };
  }

  static getSessionAttendanceCounts(sessionId: string) {
    const session = db.prepare('SELECT class_id FROM attendance_sessions WHERE id = ?').get(sessionId) as any;
    const totalStudents = db.prepare('SELECT COUNT(*) as count FROM students WHERE class_id = ?').get(session?.class_id || 'class-ece-c') as any;
    const presentStudents = db.prepare("SELECT COUNT(*) as count FROM attendance_records WHERE attendance_session_id = ? AND status = 'PRESENT'").get(sessionId) as any;

    const total = totalStudents?.count || 58;
    const present = presentStudents?.count || 0;
    const absent = Math.max(0, total - present);

    return { total, present, absent, percentage: Math.round((present / total) * 100) };
  }
}
