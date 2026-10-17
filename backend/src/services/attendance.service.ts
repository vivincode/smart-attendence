import { db } from '../database/db';
import crypto from 'crypto';
const uuidv4 = () => crypto.randomUUID();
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
  sessionType?: 'FIRST' | 'SECOND' | 'BOTH';
  authenticationMethod?: 'BIOMETRIC' | 'BIOMETRIC_CRYPTO' | 'MANUAL_OVERRIDE' | string;
  deviceId?: string;
  deviceBindingId?: string;
  challengeId?: string;
  signatureVerified?: boolean;
  verificationMethod?: string;
  ipAddress?: string;
}

export interface ManualAttendanceMarkParams {
  adminUserId: string;
  adminRole: string;
  studentId: string; // student_id e.g. 25EC001 or row id
  classId?: string;
  date?: string;
  periodNumber: number;
  status: 'PRESENT' | 'ABSENT' | 'EXCUSED';
  firstSession?: 'VERIFIED' | 'NOT_VERIFIED' | 'EXCUSED';
  secondSession?: 'VERIFIED' | 'NOT_VERIFIED' | 'EXCUSED';
  reason: string;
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
    effectiveWindow: 'FIRST' | 'SECOND' | 'BOTH';
    existingRecord?: any;
  };
}

export class AttendanceService {
  /**
   * The 17-Point + Two-Stage & Device Attendance Validation Engine
   */
  static validateAttendanceRequest(params: MarkAttendanceParams): ValidationResult {
    const today = TimeService.getTodayDate();

    // 16. Request is authenticated (caller passed authenticated userId)
    if (!params.userId) {
      return { isValid: false, errorCode: 'AUTH_REQUIRED', errorMessage: 'Authentication required.' };
    }

    // 1. Student exists
    // 2. Student account is active
    const studentUser = db.prepare(`
      SELECT s.id as student_row_id, s.student_id, s.class_id, s.roll_number, s.biometric_enabled,
             s.bound_device_id,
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

    // Device binding enforcement
    if (params.deviceId && studentUser.bound_device_id && studentUser.bound_device_id !== params.deviceId) {
      return {
        isValid: false,
        errorCode: 'DEVICE_MISMATCH',
        errorMessage: 'Device mismatch: Attendance must be marked from your registered device.'
      };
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

    // Determine effective session window (FIRST, SECOND, or BOTH)
    const sessionWindow = (session.active_window || 'BOTH') as 'FIRST' | 'SECOND' | 'BOTH';
    const requestedWindow = params.sessionType || sessionWindow;

    if (sessionWindow !== 'BOTH' && params.sessionType && params.sessionType !== sessionWindow) {
      return {
        isValid: false,
        errorCode: 'WINDOW_CLOSED',
        errorMessage: `${params.sessionType === 'FIRST' ? 'First' : 'Second'} session attendance window is not currently open (active window: ${sessionWindow}).`
      };
    }

    // 11. Duplicate check per session window
    const existingRecord = db.prepare(`
      SELECT * FROM attendance_records
      WHERE student_id = ? AND date = ? AND period = ? AND class_id = ?
    `).get(studentUser.student_row_id, today, params.periodNumber, params.classId) as any;

    if (existingRecord) {
      if (requestedWindow === 'FIRST' && existingRecord.first_session === 'VERIFIED') {
        return { isValid: false, errorCode: 'DUPLICATE_ATTENDANCE', errorMessage: 'Attendance already marked for First Session in this period.' };
      }
      if (requestedWindow === 'SECOND' && existingRecord.second_session === 'VERIFIED') {
        return { isValid: false, errorCode: 'DUPLICATE_ATTENDANCE', errorMessage: 'Attendance already marked for Second Session in this period.' };
      }
      if (requestedWindow === 'BOTH' && existingRecord.first_session === 'VERIFIED' && existingRecord.second_session === 'VERIFIED') {
        return { isValid: false, errorCode: 'DUPLICATE_ATTENDANCE', errorMessage: 'Attendance already marked for this session.' };
      }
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
        attendanceMode: isManualOverride ? 'MANUAL_OVERRIDE' : 'REGULAR',
        effectiveWindow: requestedWindow,
        existingRecord
      }
    };
  }

  /**
   * Execute student attendance record creation or two-stage update
   */
  static markAttendance(params: MarkAttendanceParams): any {
    const validation = this.validateAttendanceRequest(params);
    if (!validation.isValid || !validation.data) {
      throw new Error(validation.errorMessage || 'Attendance validation failed');
    }

    const { data } = validation;
    const recordId = data.existingRecord?.id || `att-${data.date}-p${data.period}-${params.studentCode}`;
    const timestamp = new Date().toISOString();
    const authMethod = params.authenticationMethod || 'BIOMETRIC';
    const dbAuthMethod = authMethod === 'MANUAL_OVERRIDE' ? 'MANUAL_OVERRIDE' : 'BIOMETRIC';

    let firstSession = data.existingRecord?.first_session || 'NOT_VERIFIED';
    let secondSession = data.existingRecord?.second_session || 'NOT_VERIFIED';
    let timestampFirst = data.existingRecord?.timestamp_first || null;
    let timestampSecond = data.existingRecord?.timestamp_second || null;

    if (data.effectiveWindow === 'FIRST') {
      firstSession = 'VERIFIED';
      timestampFirst = timestamp;
    } else if (data.effectiveWindow === 'SECOND') {
      secondSession = 'VERIFIED';
      timestampSecond = timestamp;
    } else {
      // BOTH (or sequential progression if first already verified)
      if (firstSession !== 'VERIFIED') {
        firstSession = 'VERIFIED';
        timestampFirst = timestamp;
      }
      secondSession = 'VERIFIED';
      timestampSecond = timestamp;
    }

    let finalStatus = 'NOT_MARKED';
    if (firstSession === 'VERIFIED' && secondSession === 'VERIFIED') {
      finalStatus = 'PRESENT';
    } else if (firstSession === 'VERIFIED') {
      finalStatus = 'FIRST_SESSION_VERIFIED';
    } else if (secondSession === 'VERIFIED') {
      finalStatus = 'SECOND_SESSION_VERIFIED';
    }

    if (!data.existingRecord) {
      const insertStmt = db.prepare(`
        INSERT INTO attendance_records (
          id, student_id, class_id, subject_id, teacher_id,
          date, period, timestamp, status, authentication_method,
          attendance_mode, first_session, second_session,
          timestamp_first, timestamp_second, final_status, device_id,
          device_binding_id, challenge_id, signature_verified, verification_method,
          timetable_version_id, attendance_session_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PRESENT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        firstSession,
        secondSession,
        timestampFirst,
        timestampSecond,
        finalStatus,
        params.deviceId || params.deviceBindingId || null,
        params.deviceBindingId || null,
        params.challengeId || null,
        params.signatureVerified ? 1 : 0,
        params.verificationMethod || (params.signatureVerified ? 'BIOMETRIC_CRYPTO' : dbAuthMethod),
        data.timetableVersionId,
        data.sessionId
      );
    } else {
      db.prepare(`
        UPDATE attendance_records
        SET timestamp = ?,
            status = 'PRESENT',
            authentication_method = ?,
            first_session = ?,
            second_session = ?,
            timestamp_first = ?,
            timestamp_second = ?,
            final_status = ?,
            device_id = COALESCE(?, device_id),
            device_binding_id = COALESCE(?, device_binding_id),
            challenge_id = COALESCE(?, challenge_id),
            signature_verified = COALESCE(?, signature_verified),
            verification_method = COALESCE(?, verification_method)
        WHERE id = ?
      `).run(
        timestamp,
        dbAuthMethod,
        firstSession,
        secondSession,
        timestampFirst,
        timestampSecond,
        finalStatus,
        params.deviceId || params.deviceBindingId || null,
        params.deviceBindingId || null,
        params.challengeId || null,
        params.signatureVerified ? 1 : 0,
        params.verificationMethod || (params.signatureVerified ? 'BIOMETRIC_CRYPTO' : dbAuthMethod),
        data.existingRecord.id
      );
    }

    // Get current counts for class
    const counts = this.getSessionAttendanceCounts(data.sessionId);

    // Log to audit log
    AuditService.log({
      userId: params.userId,
      role: 'STUDENT',
      action: 'ATTENDANCE_MARKED',
      targetId: params.studentCode,
      newValue: `${finalStatus} (1st:${firstSession}, 2nd:${secondSession})`,
      description: `Student ${params.studentCode} (${data.studentName}) marked ${finalStatus} for Period ${data.period} (${data.effectiveWindow}) via ${authMethod} (${data.attendanceMode})`,
      ipAddress: params.ipAddress,
      deviceInfo: params.deviceBindingId || params.deviceId
    });

    if (params.signatureVerified) {
      AuditService.log({
        userId: params.userId,
        role: 'STUDENT',
        action: 'ATTENDANCE_RECORDED',
        targetId: params.studentCode,
        previousValue: params.challengeId,
        newValue: `${finalStatus} (device:${params.deviceBindingId})`,
        description: `Cryptographically verified attendance recorded for ${params.studentCode} (Challenge ${params.challengeId}, Device ${params.deviceBindingId})`,
        ipAddress: params.ipAddress,
        deviceInfo: params.deviceBindingId
      });
    }

    // Broadcast live event via WebSocket!
    broadcastWS('ATTENDANCE_MARKED', {
      sessionId: data.sessionId,
      studentId: params.studentCode,
      studentName: data.studentName,
      rollNumber: data.rollNumber,
      status: 'PRESENT',
      finalStatus,
      firstSession,
      secondSession,
      timestamp,
      attendanceMode: data.attendanceMode,
      deviceBindingId: params.deviceBindingId || null,
      signatureVerified: Boolean(params.signatureVerified),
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
      finalStatus,
      firstSession,
      secondSession,
      timestampFirst,
      timestampSecond,
      mode: data.attendanceMode === 'MANUAL_OVERRIDE' ? 'Manual Override' : 'Regular',
      authenticationMethod: authMethod,
      verificationMethod: params.verificationMethod || (params.signatureVerified ? 'BIOMETRIC_CRYPTO' : authMethod),
      deviceBindingId: params.deviceBindingId || null,
      challengeId: params.challengeId || null,
      signatureVerified: Boolean(params.signatureVerified),
      presentCount: counts.present,
      absentCount: counts.absent,
      totalStudents: counts.total
    };
  }

  /**
   * Admin / Tutor / Teacher Manual Attendance Entry with Mandatory Reason & Audit Logging
   */
  static markManualAttendance(params: ManualAttendanceMarkParams) {
    const cleanReason = (params.reason || '').trim();
    if (!cleanReason) {
      throw new Error('Reason is mandatory for manual attendance modification.');
    }

    const classId = params.classId || 'class-ece-c';
    const date = params.date || TimeService.getTodayDate();
    const period = Number(params.periodNumber || 2);

    let student = db.prepare(`
      SELECT s.*, u.name as student_name
      FROM students s
      JOIN users u ON s.user_id = u.id
      WHERE UPPER(s.student_id) = UPPER(?) OR s.id = ?
    `).get(params.studentId, params.studentId) as any;

    if (!student && /^25EC\d{3}$/i.test(params.studentId)) {
      const roll = parseInt(params.studentId.slice(4), 10);
      if (roll >= 1 && roll <= 59) {
        const regNo = `715526106${(118 + roll).toString().padStart(3, '0')}`;
        student = db.prepare(`
          SELECT s.*, u.name as student_name
          FROM students s
          JOIN users u ON s.user_id = u.id
          WHERE UPPER(s.student_id) = UPPER(?)
        `).get(regNo) as any;
      }
    } else if (!student && /^7155261061\d{2}$/.test(params.studentId)) {
      const roll = parseInt(params.studentId.slice(-3), 10) - 118;
      if (roll >= 1 && roll <= 59) {
        const aliasCode = `25EC${String(roll).padStart(3, '0')}`;
        student = db.prepare(`
          SELECT s.*, u.name as student_name
          FROM students s
          JOIN users u ON s.user_id = u.id
          WHERE UPPER(s.student_id) = UPPER(?)
        `).get(aliasCode) as any;
      }
    }

    if (!student) {
      throw new Error(`Student ${params.studentId} not found.`);
    }

    // Ensure session exists for that date/period
    const tv = db.prepare(`
      SELECT id FROM timetable_versions WHERE class_id = ? AND status = 'PUBLISHED'
      ORDER BY version_number DESC LIMIT 1
    `).get(classId) as any;
    const tvId = tv ? tv.id : 'tv-v1-eccc';

    const scheduled = db.prepare(`
      SELECT subject_id, teacher_id FROM timetable_entries
      WHERE class_id = ? AND period_number = ? AND timetable_version_id = ?
      LIMIT 1
    `).get(classId, period, tvId) as any;

    const subjectId = scheduled?.subject_id || 'sub-ec301';
    const teacherId = scheduled?.teacher_id || 't-001';

    let session = db.prepare(`
      SELECT * FROM attendance_sessions WHERE class_id = ? AND date = ? AND period_number = ?
    `).get(classId, date, period) as any;

    const sessionId = session ? session.id : `session-${date}-${classId}-p${period}`;
    if (!session) {
      db.prepare(`
        INSERT INTO attendance_sessions (
          id, class_id, subject_id, teacher_id, date, period_number,
          timetable_version_id, status, started_at, is_manual_override, reason, active_window
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', datetime('now'), 1, ?, 'BOTH')
      `).run(sessionId, classId, subjectId, teacherId, date, period, tvId, cleanReason);
    }

    const existing = db.prepare(`
      SELECT * FROM attendance_records
      WHERE student_id = ? AND date = ? AND period = ? AND class_id = ?
    `).get(student.id, date, period, classId) as any;

    const prevSummary = existing
      ? `${existing.final_status || existing.status} (1st:${existing.first_session}, 2nd:${existing.second_session})`
      : 'NOT_MARKED';

    const nowIso = new Date().toISOString();
    const requestedStatus = params.status.toUpperCase() as 'PRESENT' | 'ABSENT' | 'EXCUSED';
    const dbStatus = requestedStatus === 'ABSENT' ? 'ABSENT' : 'PRESENT';

    const firstSess = params.firstSession || (requestedStatus === 'PRESENT' ? 'VERIFIED' : (requestedStatus === 'EXCUSED' ? 'EXCUSED' : 'NOT_VERIFIED'));
    const secondSess = params.secondSession || (requestedStatus === 'PRESENT' ? 'VERIFIED' : (requestedStatus === 'EXCUSED' ? 'EXCUSED' : 'NOT_VERIFIED'));
    const finalStatus = requestedStatus;

    const recordId = existing ? existing.id : `att-${date}-p${period}-${student.student_id}`;

    if (!existing) {
      db.prepare(`
        INSERT INTO attendance_records (
          id, student_id, class_id, subject_id, teacher_id,
          date, period, timestamp, status, authentication_method,
          attendance_mode, first_session, second_session,
          timestamp_first, timestamp_second, final_status,
          modified_by, modified_at, modification_reason,
          timetable_version_id, attendance_session_id, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL_OVERRIDE', 'MANUAL_OVERRIDE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        recordId,
        student.id,
        classId,
        subjectId,
        teacherId,
        date,
        period,
        nowIso,
        dbStatus,
        firstSess,
        secondSess,
        firstSess === 'VERIFIED' ? nowIso : null,
        secondSess === 'VERIFIED' ? nowIso : null,
        finalStatus,
        params.adminUserId,
        nowIso,
        cleanReason,
        tvId,
        sessionId,
        cleanReason
      );
    } else {
      db.prepare(`
        UPDATE attendance_records
        SET status = ?,
            authentication_method = 'MANUAL_OVERRIDE',
            attendance_mode = 'MANUAL_OVERRIDE',
            first_session = ?,
            second_session = ?,
            timestamp_first = COALESCE(timestamp_first, ?),
            timestamp_second = COALESCE(timestamp_second, ?),
            final_status = ?,
            modified_by = ?,
            modified_at = ?,
            modification_reason = ?,
            notes = ?
        WHERE id = ?
      `).run(
        dbStatus,
        firstSess,
        secondSess,
        firstSess === 'VERIFIED' ? nowIso : null,
        secondSess === 'VERIFIED' ? nowIso : null,
        finalStatus,
        params.adminUserId,
        nowIso,
        cleanReason,
        cleanReason,
        existing.id
      );
    }

    const newSummary = `${finalStatus} (1st:${firstSess}, 2nd:${secondSess})`;

    AuditService.log({
      userId: params.adminUserId,
      role: params.adminRole || 'ADMIN',
      action: 'MANUAL_ATTENDANCE_OVERRIDE',
      targetId: student.student_id,
      previousValue: prevSummary,
      newValue: newSummary,
      reason: cleanReason,
      description: `Manual attendance override for ${student.student_id} (${student.student_name}) on ${date} P${period}: ${prevSummary} -> ${newSummary}. Reason: ${cleanReason}`,
      ipAddress: params.ipAddress
    });

    const counts = this.getSessionAttendanceCounts(sessionId);

    broadcastWS('ATTENDANCE_MARKED', {
      sessionId,
      studentId: student.student_id,
      studentName: student.student_name,
      rollNumber: student.roll_number,
      status: dbStatus,
      finalStatus,
      firstSession: firstSess,
      secondSession: secondSess,
      timestamp: nowIso,
      attendanceMode: 'MANUAL_OVERRIDE',
      reason: cleanReason,
      presentCount: counts.present,
      absentCount: counts.absent,
      totalCount: counts.total
    });

    return {
      recordId,
      studentId: student.student_id,
      studentName: student.student_name,
      date,
      period,
      status: dbStatus,
      finalStatus,
      firstSession: firstSess,
      secondSession: secondSess,
      reason: cleanReason,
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
