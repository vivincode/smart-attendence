import { Request, Response } from 'express';
import { db } from '../database/db';
import { AttendanceService } from '../services/attendance.service';
import { SessionService } from '../services/session.service';
import { getTodayDateString } from '../utils/date';
import { broadcastWS } from '../websocket/ws.server';

export class DemoController {
  /**
   * Simulate a student marking biometric attendance
   * Used for interactive demonstration without needing 58 physical phones
   */
  static simulateCheckin(req: Request, res: Response): void {
    try {
      const today = getTodayDateString();
      const session = db.prepare(`
        SELECT * FROM attendance_sessions
        WHERE class_id = 'class-ece-c' AND date = ? AND period_number = 2
      `).get(today) as any;

      if (!session) {
        res.status(400).json({ success: false, message: 'No active session for demonstration.' });
        return;
      }

      // Find the next student who hasn't marked yet (e.g. 25EC001 or first unmarked)
      const requestedStudentId = req.body.studentId;
      let targetStudent: any;

      if (requestedStudentId) {
        targetStudent = db.prepare(`
          SELECT s.*, u.id as user_id, u.name
          FROM students s
          JOIN users u ON s.user_id = u.id
          WHERE s.student_id = ?
        `).get(requestedStudentId);
      } else {
        targetStudent = db.prepare(`
          SELECT s.*, u.id as user_id, u.name
          FROM students s
          JOIN users u ON s.user_id = u.id
          WHERE s.class_id = 'class-ece-c'
          AND s.id NOT IN (
            SELECT student_id FROM attendance_records WHERE attendance_session_id = ?
          )
          ORDER BY s.roll_number ASC
          LIMIT 1
        `).get(session.id);
      }

      if (!targetStudent) {
        res.status(200).json({
          success: false,
          message: 'All 58 students have already marked attendance in this session.'
        });
        return;
      }

      const result = AttendanceService.markAttendance({
        userId: targetStudent.user_id,
        studentCode: targetStudent.student_id,
        classId: 'class-ece-c',
        periodNumber: 2,
        authenticationMethod: 'BIOMETRIC',
        ipAddress: '192.168.4.15'
      });

      res.status(200).json({
        success: true,
        isDemoSimulation: true,
        message: `Simulated check-in for ${targetStudent.student_id} (${targetStudent.name})`,
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * Reset demo scenario to initial state (42 students present, 25EC001 unmarked)
   */
  static resetDemo(req: Request, res: Response): void {
    try {
      const today = getTodayDateString();
      let session = db.prepare(`
        SELECT * FROM attendance_sessions
        WHERE class_id = 'class-ece-c' AND date = ? AND period_number = 2
      `).get(today) as any;

      let sessionId = session ? session.id : `session-today-class-ece-c-p2`;

      if (!session) {
        db.prepare(`
          INSERT INTO attendance_sessions (
            id, class_id, subject_id, teacher_id, date, period_number,
            timetable_version_id, status, started_at, active_window, created_at
          ) VALUES (?, 'class-ece-c', 'sub-ec301', 't-001', ?, 2, 'tv-v1-eccc', 'ACTIVE', datetime('now', '-10 minutes'), 'BOTH', datetime('now'))
        `).run(sessionId, today);
      } else {
        db.prepare(`
          UPDATE attendance_sessions
          SET status = 'ACTIVE', started_at = datetime('now', '-10 minutes'), closed_at = NULL, active_window = 'BOTH'
          WHERE id = ?
        `).run(sessionId);
      }

      // Delete attendance records for this session or matching class/date/period
      db.prepare(`
        DELETE FROM attendance_records 
        WHERE attendance_session_id = ? 
           OR (class_id = 'class-ece-c' AND date = ? AND period = 2)
      `).run(sessionId, today);

      // Re-seed 42 students (25EC002 to 25EC043), leaving 25EC001 unmarked
      const insertRecord = db.prepare(`
        INSERT INTO attendance_records (
          id, student_id, class_id, subject_id, teacher_id,
          date, period, timestamp, status, authentication_method,
          first_session, second_session, timestamp_first, timestamp_second, final_status,
          timetable_version_id, attendance_session_id
        ) VALUES (
          @id, @student_id, @class_id, @subject_id, @teacher_id,
          @date, @period, @timestamp, @status, @authentication_method,
          'VERIFIED', 'VERIFIED', @timestamp, @timestamp, 'PRESENT',
          @timetable_version_id, @attendance_session_id
        )
      `);

      for (let i = 2; i <= 43; i++) {
        const codeNum = i.toString().padStart(3, '0');
        const stu = db.prepare('SELECT id, student_id FROM students WHERE student_id = ?').get(`25EC${codeNum}`) as any;
        if (stu) {
          insertRecord.run({
            id: `att-${today}-p2-${stu.student_id}`,
            student_id: stu.id,
            class_id: 'class-ece-c',
            subject_id: 'sub-ec301',
            teacher_id: 't-001',
            date: today,
            period: 2,
            timestamp: new Date(Date.now() - (44 - i) * 10000).toISOString(),
            status: 'PRESENT',
            authentication_method: 'BIOMETRIC',
            timetable_version_id: 'tv-v1-eccc',
            attendance_session_id: sessionId
          });
        }
      }

      broadcastWS('SESSION_STATE_CHANGED', {
        sessionId,
        classId: 'class-ece-c',
        periodNumber: 2,
        status: 'ACTIVE'
      });

      const counts = SessionService.getSessionLiveStats(sessionId);

      res.status(200).json({
        success: true,
        message: 'Demo state reset: 42 present, 16 absent, student 25EC001 ready for biometric check-in.',
        counts
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}
