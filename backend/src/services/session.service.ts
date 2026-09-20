import { db } from '../database/db';
import { v4 as uuidv4 } from 'uuid';
import { broadcastWS } from '../websocket/ws.server';
import { AuditService } from './audit.service';
import { TimeService } from './time.service';

export class SessionService {
  private static expiryTimers: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Get active session or current period session for teacher/student
   */
  static getCurrentSession(classId = 'class-ece-c', periodNumber = 2): any {
    const today = TimeService.getTodayDate();
    let session = db.prepare(`
      SELECT s.*, c.name as class_name, sub.name as subject_name, sub.code as subject_code,
             u.name as teacher_name, t.teacher_id as teacher_code,
             p.name as period_name, p.start_time, p.end_time
      FROM attendance_sessions s
      JOIN classes c ON s.class_id = c.id
      JOIN subjects sub ON s.subject_id = sub.id
      JOIN teachers t ON s.teacher_id = t.id
      JOIN users u ON t.user_id = u.id
      JOIN period_definitions p ON s.period_number = p.period_number
      WHERE s.class_id = ? AND s.date = ? AND s.period_number = ?
    `).get(classId, today, periodNumber) as any;

    // Check if an active session with an expiration timestamp has expired
    if (session && session.status === 'ACTIVE' && session.expires_at) {
      const expiresAtMs = new Date(session.expires_at).getTime();
      if (!isNaN(expiresAtMs) && Date.now() >= expiresAtMs) {
        // Auto close expired session!
        this.closeSession(session.id, 'system-auto-expiry');
        session = db.prepare(`SELECT * FROM attendance_sessions WHERE id = ?`).get(session.id) as any;
      }
    }

    if (!session) {
      // Find latest published timetable entry to provide session context
      const timetableEntry = db.prepare(`
        SELECT te.*, s.name as subject_name, s.code as subject_code, u.name as teacher_name, t.id as teacher_row_id
        FROM timetable_entries te
        JOIN timetable_versions tv ON te.timetable_version_id = tv.id
        JOIN subjects s ON te.subject_id = s.id
        JOIN teachers t ON te.teacher_id = t.id
        JOIN users u ON t.user_id = u.id
        WHERE te.class_id = ? AND te.period_number = ? AND tv.status = 'PUBLISHED'
        LIMIT 1
      `).get(classId, periodNumber) as any;

      return {
        session: null,
        scheduled: timetableEntry || null,
        status: 'NOT_STARTED',
        today,
        periodNumber,
        remainingSeconds: 0,
        isManualOverride: false,
        mode: 'REGULAR'
      };
    }

    let remainingSeconds = 0;
    if (session.status === 'ACTIVE' && session.expires_at) {
      const expiresAtMs = new Date(session.expires_at).getTime();
      if (!isNaN(expiresAtMs)) {
        remainingSeconds = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      }
    }

    const counts = this.getSessionLiveStats(session.id);
    return {
      session,
      status: session.status,
      remainingSeconds,
      expiresAt: session.expires_at,
      isManualOverride: Boolean(session.is_manual_override),
      mode: session.is_manual_override ? 'MANUAL_OVERRIDE' : 'REGULAR',
      counts
    };
  }

  /**
   * Start Attendance Session
   */
  static startSession(params: {
    classId: string;
    periodNumber: number;
    subjectId: string;
    teacherId: string;
    userId: string;
  }) {
    const today = TimeService.getTodayDate();

    // Check published timetable version
    const tv = db.prepare(`
      SELECT id FROM timetable_versions WHERE class_id = ? AND status = 'PUBLISHED'
      ORDER BY version_number DESC LIMIT 1
    `).get(params.classId) as any;

    const tvId = tv ? tv.id : 'tv-v1-eccc';

    let session = db.prepare(`
      SELECT * FROM attendance_sessions WHERE class_id = ? AND date = ? AND period_number = ?
    `).get(params.classId, today, params.periodNumber) as any;

    if (session && session.status === 'CLOSED') {
      throw new Error('This attendance session is CLOSED and cannot be reopened.');
    }

    const sessionId = session ? session.id : `session-${today}-${params.classId}-p${params.periodNumber}`;

    if (!session) {
      db.prepare(`
        INSERT INTO attendance_sessions (
          id, class_id, subject_id, teacher_id, date, period_number,
          timetable_version_id, status, started_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', datetime('now'))
      `).run(sessionId, params.classId, params.subjectId, params.teacherId, today, params.periodNumber, tvId);
    } else {
      db.prepare(`
        UPDATE attendance_sessions
        SET status = 'ACTIVE', resumed_at = datetime('now')
        WHERE id = ?
      `).run(session.id);
    }

    AuditService.log({
      userId: params.userId,
      role: 'TEACHER',
      action: 'ATTENDANCE_SESSION_STARTED',
      description: `Teacher started attendance session for ${params.classId} Period ${params.periodNumber}`
    });

    broadcastWS('SESSION_STATE_CHANGED', {
      sessionId,
      classId: params.classId,
      periodNumber: params.periodNumber,
      status: 'ACTIVE'
    });

    return this.getCurrentSession(params.classId, params.periodNumber);
  }

  /**
   * Pause Attendance Session
   */
  static pauseSession(sessionId: string, userId: string) {
    const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as any;
    if (!session) throw new Error('Session not found.');
    if (session.status !== 'ACTIVE') throw new Error('Only active sessions can be paused.');

    db.prepare(`
      UPDATE attendance_sessions SET status = 'PAUSED', paused_at = datetime('now') WHERE id = ?
    `).run(sessionId);

    AuditService.log({
      userId,
      role: 'TEACHER',
      action: 'ATTENDANCE_SESSION_PAUSED',
      description: `Teacher paused attendance session ${sessionId}`
    });

    broadcastWS('SESSION_STATE_CHANGED', {
      sessionId,
      classId: session.class_id,
      periodNumber: session.period_number,
      status: 'PAUSED'
    });

    return this.getCurrentSession(session.class_id, session.period_number);
  }

  /**
   * Resume Attendance Session
   */
  static resumeSession(sessionId: string, userId: string) {
    const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as any;
    if (!session) throw new Error('Session not found.');
    if (session.status !== 'PAUSED') throw new Error('Only paused sessions can be resumed.');

    db.prepare(`
      UPDATE attendance_sessions SET status = 'ACTIVE', resumed_at = datetime('now') WHERE id = ?
    `).run(sessionId);

    AuditService.log({
      userId,
      role: 'TEACHER',
      action: 'ATTENDANCE_SESSION_RESUMED',
      description: `Teacher resumed attendance session ${sessionId}`
    });

    broadcastWS('SESSION_STATE_CHANGED', {
      sessionId,
      classId: session.class_id,
      periodNumber: session.period_number,
      status: 'ACTIVE'
    });

    return this.getCurrentSession(session.class_id, session.period_number);
  }

  /**
   * Close Attendance Session (Finalized)
   */
  static closeSession(sessionId: string, userId: string) {
    const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as any;
    if (!session) throw new Error('Session not found.');
    if (session.status === 'CLOSED') throw new Error('Session is already closed.');

    // Once closed, record absent for students who didn't mark
    const tx = db.transaction(() => {
      db.prepare(`
        UPDATE attendance_sessions SET status = 'CLOSED', closed_at = datetime('now') WHERE id = ?
      `).run(sessionId);

      // Find unmarked students and populate ABSENT records
      const unmarkedStudents = db.prepare(`
        SELECT s.id, s.student_id
        FROM students s
        WHERE s.class_id = ?
        AND s.id NOT IN (
          SELECT student_id FROM attendance_records WHERE attendance_session_id = ?
        )
      `).all(session.class_id, sessionId) as any[];

      const insertAbsent = db.prepare(`
        INSERT OR IGNORE INTO attendance_records (
          id, student_id, class_id, subject_id, teacher_id,
          date, period, timestamp, status, authentication_method,
          timetable_version_id, attendance_session_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), 'ABSENT', 'MANUAL_OVERRIDE', ?, ?)
      `);

      for (const stu of unmarkedStudents) {
        insertAbsent.run(
          `att-${session.date}-p${session.period_number}-${stu.student_id}-absent`,
          stu.id,
          session.class_id,
          session.subject_id,
          session.teacher_id,
          session.date,
          session.period_number,
          session.timetable_version_id,
          sessionId
        );
      }

      AuditService.log({
        userId,
        role: 'TEACHER',
        action: 'ATTENDANCE_SESSION_CLOSED',
        description: `Teacher closed attendance session ${sessionId}. Unmarked students logged as ABSENT.`
      });
    });
    tx();

    if (this.expiryTimers.has(sessionId)) {
      clearTimeout(this.expiryTimers.get(sessionId)!);
      this.expiryTimers.delete(sessionId);
    }

    // Broadcast session closed
    broadcastWS('SESSION_STATE_CHANGED', {
      sessionId,
      classId: session.class_id,
      periodNumber: session.period_number,
      status: 'CLOSED',
      mode: session.is_manual_override ? 'MANUAL_OVERRIDE' : 'REGULAR'
    });

    if (session.is_manual_override) {
      broadcastWS('ADMIN_OVERRIDE_CLOSED', {
        sessionId,
        classId: session.class_id,
        periodNumber: session.period_number,
        closedAt: new Date().toISOString()
      });
    }

    const closed = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as any;
    return {
      session: closed,
      status: closed ? closed.status : 'CLOSED',
      remainingSeconds: 0,
      expiresAt: closed?.expires_at,
      isManualOverride: Boolean(closed?.is_manual_override),
      mode: closed?.is_manual_override ? 'MANUAL_OVERRIDE' : 'REGULAR',
      counts: this.getSessionLiveStats(sessionId)
    };
  }

  /**
   * Manually activate attendance override with configurable duration
   */
  static activateManualSession(params: {
    classId?: string;
    periodNumber?: number;
    durationMinutes: number;
    subjectId?: string;
    teacherId?: string;
    userId: string;
    reason?: string;
  }) {
    const classId = params.classId || 'class-ece-c';
    const periodNumber = params.periodNumber || 2;
    const durationMinutes = Math.max(1, params.durationMinutes || 10);
    const today = TimeService.getTodayDate();

    const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000).toISOString();

    // Check published timetable version
    const tv = db.prepare(`
      SELECT id FROM timetable_versions WHERE class_id = ? AND status = 'PUBLISHED'
      ORDER BY version_number DESC LIMIT 1
    `).get(classId) as any;
    const tvId = tv ? tv.id : 'tv-v1-eccc';

    // Get period scheduled info if subject/teacher not passed
    let subjectId = params.subjectId;
    let teacherId = params.teacherId;

    if (!subjectId || !teacherId) {
      const scheduled = db.prepare(`
        SELECT subject_id, teacher_id FROM timetable_entries
        WHERE class_id = ? AND period_number = ? AND timetable_version_id = ?
        LIMIT 1
      `).get(classId, periodNumber, tvId) as any;

      subjectId = subjectId || scheduled?.subject_id || 'sub-ec301';
      teacherId = teacherId || scheduled?.teacher_id || 't-001';
    }

    let session = db.prepare(`
      SELECT * FROM attendance_sessions WHERE class_id = ? AND date = ? AND period_number = ?
    `).get(classId, today, periodNumber) as any;

    const sessionId = session ? session.id : `session-${today}-${classId}-p${periodNumber}`;

    if (!session) {
      db.prepare(`
        INSERT INTO attendance_sessions (
          id, class_id, subject_id, teacher_id, date, period_number,
          timetable_version_id, status, started_at, is_manual_override,
          duration_minutes, expires_at, activated_by, reason
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', datetime('now'), 1, ?, ?, ?, ?)
      `).run(
        sessionId, classId, subjectId, teacherId, today, periodNumber,
        tvId, durationMinutes, expiresAt, params.userId,
        params.reason || 'Manual override activated by administrator'
      );
    } else {
      db.prepare(`
        UPDATE attendance_sessions
        SET status = 'ACTIVE',
            resumed_at = datetime('now'),
            is_manual_override = 1,
            duration_minutes = ?,
            expires_at = ?,
            activated_by = ?,
            reason = ?
        WHERE id = ?
      `).run(
        durationMinutes, expiresAt, params.userId,
        params.reason || 'Manual override activated by administrator',
        session.id
      );
    }

    // Set auto-expiry timeout
    if (this.expiryTimers.has(sessionId)) {
      clearTimeout(this.expiryTimers.get(sessionId)!);
    }

    const timer = setTimeout(() => {
      try {
        console.log(`[SESSION] Auto-expiring manual session ${sessionId} after ${durationMinutes} minutes.`);
        this.closeSession(sessionId, 'system-auto-expiry');
      } catch (err) {
        console.error('Error auto-expiring manual session:', err);
      }
    }, durationMinutes * 60 * 1000);

    this.expiryTimers.set(sessionId, timer);

    // Fetch subject details for display
    const subject = db.prepare('SELECT name, code FROM subjects WHERE id = ?').get(subjectId) as any;

    AuditService.log({
      userId: params.userId,
      role: 'ADMIN',
      action: 'ADMIN_OVERRIDE_STARTED',
      description: `Admin manually activated attendance for ${classId} Period ${periodNumber} (${subject?.name || 'Class'}) for ${durationMinutes} minutes. Expires at ${expiresAt}`
    });

    broadcastWS('ADMIN_OVERRIDE_STARTED', {
      sessionId,
      classId,
      periodNumber,
      durationMinutes,
      expiresAt,
      startedAt: new Date().toISOString(),
      subjectName: subject?.name || 'Class Subject',
      subjectCode: subject?.code || ''
    });

    broadcastWS('SESSION_STATE_CHANGED', {
      sessionId,
      classId,
      periodNumber,
      status: 'ACTIVE',
      mode: 'MANUAL_OVERRIDE',
      durationMinutes,
      expiresAt,
      remainingSeconds: durationMinutes * 60
    });

    return this.getCurrentSession(classId, periodNumber);
  }

  /**
   * Extend manual attendance session
   */
  static extendManualSession(sessionId: string, additionalMinutes: number, userId: string) {
    const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as any;
    if (!session) throw new Error('Session not found.');
    if (session.status !== 'ACTIVE') throw new Error('Cannot extend a session that is not ACTIVE.');

    const currentExpiresMs = session.expires_at ? new Date(session.expires_at).getTime() : Date.now();
    const baseMs = Math.max(Date.now(), currentExpiresMs);
    const newExpiresAt = new Date(baseMs + additionalMinutes * 60 * 1000).toISOString();
    const newDuration = (session.duration_minutes || 0) + additionalMinutes;

    db.prepare(`
      UPDATE attendance_sessions
      SET expires_at = ?, duration_minutes = ?
      WHERE id = ?
    `).run(newExpiresAt, newDuration, sessionId);

    // Update timer
    if (this.expiryTimers.has(sessionId)) {
      clearTimeout(this.expiryTimers.get(sessionId)!);
    }

    const remainingMs = Math.max(0, new Date(newExpiresAt).getTime() - Date.now());
    const timer = setTimeout(() => {
      try {
        console.log(`[SESSION] Auto-expiring extended session ${sessionId}`);
        this.closeSession(sessionId, 'system-auto-expiry');
      } catch (err) {
        console.error('Error auto-expiring extended session:', err);
      }
    }, remainingMs);

    this.expiryTimers.set(sessionId, timer);

    AuditService.log({
      userId,
      role: 'ADMIN',
      action: 'ADMIN_OVERRIDE_EXTENDED',
      description: `Admin extended attendance session ${sessionId} by ${additionalMinutes} minutes. New expiration: ${newExpiresAt}`
    });

    broadcastWS('ADMIN_OVERRIDE_EXTENDED', {
      sessionId,
      classId: session.class_id,
      periodNumber: session.period_number,
      additionalMinutes,
      expiresAt: newExpiresAt,
      remainingSeconds: Math.floor(remainingMs / 1000)
    });

    broadcastWS('SESSION_STATE_CHANGED', {
      sessionId,
      classId: session.class_id,
      periodNumber: session.period_number,
      status: 'ACTIVE',
      mode: 'MANUAL_OVERRIDE',
      expiresAt: newExpiresAt,
      remainingSeconds: Math.floor(remainingMs / 1000)
    });

    return this.getCurrentSession(session.class_id, session.period_number);
  }

  /**
   * Live statistics and student grid for Teacher Live Attendance screen
   */
  static getSessionLiveStats(sessionId: string) {
    const session = db.prepare('SELECT * FROM attendance_sessions WHERE id = ?').get(sessionId) as any;
    if (!session) return { total: 0, present: 0, absent: 0, notMarked: 0, students: [] };

    // Get all 58 students in class and their status for this session
    const students = db.prepare(`
      SELECT s.id, s.student_id, s.roll_number, u.name,
             ar.status as attendance_status, ar.timestamp, ar.authentication_method
      FROM students s
      JOIN users u ON s.user_id = u.id
      LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attendance_session_id = ?
      WHERE s.class_id = ?
      ORDER BY s.roll_number ASC
    `).all(sessionId, session.class_id) as any[];

    let present = 0;
    let absent = 0;
    let notMarked = 0;

    const studentList = students.map(s => {
      let status = 'NOT_MARKED';
      if (s.attendance_status === 'PRESENT') {
        status = 'PRESENT';
        present++;
      } else if (s.attendance_status === 'ABSENT' || session.status === 'CLOSED') {
        status = 'ABSENT';
        absent++;
      } else {
        notMarked++;
      }

      return {
        id: s.id,
        studentId: s.student_id,
        rollNumber: s.roll_number,
        name: s.name,
        status,
        time: s.timestamp ? new Date(s.timestamp).toLocaleTimeString() : null,
        authentication: s.authentication_method || (status === 'PRESENT' ? 'BIOMETRIC' : null)
      };
    });

    return {
      sessionId,
      sessionStatus: session.status,
      total: students.length,
      present,
      absent,
      notMarked,
      percentage: students.length > 0 ? Math.round((present / students.length) * 100) : 0,
      students: studentList
    };
  }
}
