import { Request, Response } from 'express';
import { db } from '../database/db';
import { getCurrentPeriod, getTodayDateString, computeDynamicPeriodContext } from '../utils/date';
import { SessionService } from '../services/session.service';
import { TimetableService } from '../services/timetable.service';
import { broadcastWS } from '../websocket/ws.server';
import { TimeService } from '../services/time.service';
import os from 'os';

export class ESP32Controller {
  /**
   * Health endpoint as specified in ESP32 System section
   */
  static getHealth(req: Request, res: Response): void {
    const authTime = TimeService.getAuthoritativeTime();
    const totalStudents = (db.prepare('SELECT COUNT(*) as c FROM students').get() as any)?.c || 59;
    const todayRecords = (db.prepare('SELECT COUNT(*) as c FROM attendance_records WHERE date = ?').get(authTime.date) as any)?.c || 0;

    res.status(200).json({
      status: 'ok',
      device: 'ESP32',
      class: 'ECE-C',
      network: 'local',
      ssid: 'ECE_CLASSROOM_WIFI',
      ipAddress: (req.headers.host ? req.headers.host.split(':')[0] : 'attendance.ecec'),
      hostname: 'attendance.ecec',
      uptimeSeconds: Math.floor(process.uptime()),
      freeMemoryBytes: os.freemem(),
      totalMemoryBytes: os.totalmem(),
      storageRecordsCount: todayRecords,
      totalStudents,
      date: authTime.date,
      time: authTime.time,
      timestamp: authTime.timestamp,
      timezone: authTime.timezone,
      demoMode: authTime.demoMode || false,
      simulationSpeed: authTime.simulationSpeed || 1
    });
  }

  /**
   * Gateway current period query (polled every 2-3s by Android app and Web Dashboard)
   */
  static getCurrentPeriod(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || 'class-ece-c';
      const dyn = computeDynamicPeriodContext(classId);
      const period = dyn.period;
      const authTime = TimeService.getAuthoritativeTime();
      const currentSession = SessionService.getCurrentSession(classId, period?.period_number || 2);
      const sess = currentSession.session;
      const sched = currentSession.scheduled || dyn.scheduled;

      // Student-specific session state if queried
      const studentQuery = (req.query.studentId as string) || (req.query.studentRegisterNo as string);
      let studentFirstSession = 'NOT_VERIFIED';
      let studentSecondSession = 'NOT_VERIFIED';
      let studentFinalStatus = 'NOT_MARKED';

      if (studentQuery) {
        const student = db.prepare(`
          SELECT s.id as student_row_id FROM students s
          JOIN users u ON s.user_id = u.id
          WHERE s.student_id = ? OR u.username = ? OR s.id = ?
        `).get(studentQuery, studentQuery, studentQuery) as any;

        if (student) {
          const rec = db.prepare(`
            SELECT first_session, second_session, final_status
            FROM attendance_records
            WHERE student_id = ? AND date = ? AND period = ?
          `).get(student.student_row_id, authTime.date, period?.period_number || 2) as any;

          if (rec) {
            studentFirstSession = rec.first_session || 'NOT_VERIFIED';
            studentSecondSession = rec.second_session || 'NOT_VERIFIED';
            studentFinalStatus = rec.final_status || 'NOT_MARKED';
          }
        }
      }

      const isSessionActive = currentSession.status === 'ACTIVE';
      const effectiveWindow = sess?.active_window || dyn.activeWindow || 'BOTH';
      const firstSessionOpen = isSessionActive && (effectiveWindow === 'FIRST' || effectiveWindow === 'BOTH');
      const secondSessionOpen = isSessionActive && (effectiveWindow === 'SECOND' || effectiveWindow === 'BOTH');

      const counts = currentSession.counts || { present: 0, absent: 59, total: 59, percentage: 0 };

      res.status(200).json({
        success: true,
        date: authTime.date,
        time: authTime.time,
        timestamp: authTime.timestamp,
        dayOfWeek: dyn.dayOfWeek,
        demoMode: authTime.demoMode || false,
        simulationSpeed: authTime.simulationSpeed || 1,
        period: period?.period_number || 2,
        periodName: period?.name || 'Period 2',
        startTime: period?.start_time || '09:20',
        endTime: period?.end_time || '10:10',
        isBreak: Boolean(period?.is_break),
        isLunch: Boolean(period?.is_lunch),
        subjectName: sess?.subject_name || sched?.subject_name || (period?.is_break ? 'Break' : (period?.is_lunch ? 'Lunch Break' : 'Scheduled Class')),
        subjectCode: sess?.subject_code || sched?.subject_code || '',
        teacherName: sess?.teacher_name || sched?.teacher_name || '',
        room: sched?.room || 'ECE-302',
        sessionId: sess?.id || null,
        sessionStatus: currentSession.status,
        session_status: currentSession.status,
        activeWindow: effectiveWindow,
        active_window: effectiveWindow,
        firstWindow: dyn.firstWindow,
        secondWindow: dyn.secondWindow,
        firstSessionOpen,
        secondSessionOpen,
        first_session_open: firstSessionOpen,
        second_session_open: secondSessionOpen,
        remainingSeconds: currentSession.remainingSeconds || 0,
        remaining_seconds: currentSession.remainingSeconds || 0,
        isManualOverride: currentSession.isManualOverride || false,
        is_manual_override: currentSession.isManualOverride || false,
        studentFirstSession,
        studentSecondSession,
        studentFinalStatus,
        student_first_session: studentFirstSession,
        student_second_session: studentSecondSession,
        student_final_status: studentFinalStatus,
        present: counts.present,
        absent: counts.absent,
        total: counts.total,
        percentage: counts.percentage,
        attendance_pct: counts.percentage,
        nextPeriod: dyn.nextPeriod ? {
          periodNumber: dyn.nextPeriod.period_number,
          name: dyn.nextPeriod.name,
          startTime: dyn.nextPeriod.start_time,
          endTime: dyn.nextPeriod.end_time,
          subjectName: dyn.nextScheduled?.subject_name || '',
          subjectCode: dyn.nextScheduled?.subject_code || ''
        } : null,
        counts,
        class: 'ECE-C'
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Classroom summary timetable for ESP32 gateway display/nodes
   */
  static getTimetableSummary(req: Request, res: Response): void {
    try {
      const timetable = TimetableService.getActiveTimetable('class-ece-c');
      res.status(200).json({
        success: true,
        class: 'ECE-C',
        version: timetable.version?.version_number || 1,
        entries: timetable.entries.map((e: any) => ({
          day: e.day,
          period: e.period_number,
          subject: e.subject_code,
          room: e.room
        }))
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * Classroom dashboard stats for ESP32
   */
  static getDashboardSummary(req: Request, res: Response): void {
    try {
      const currentSession = SessionService.getCurrentSession('class-ece-c', 2);
      const counts = currentSession.session ? SessionService.getSessionLiveStats(currentSession.session.id) : { present: 42, absent: 17, total: 59 };

      res.status(200).json({
        success: true,
        class: 'ECE-C',
        sessionStatus: currentSession.status,
        stats: {
          present: counts.present,
          absent: counts.absent,
          total: counts.total
        }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * ESP32 Device List for Admin Dashboard
   */
  static getDevices(req: Request, res: Response): void {
    try {
      const devices = db.prepare('SELECT * FROM esp32_devices ORDER BY created_at ASC').all();
      res.status(200).json({ success: true, count: devices.length, data: devices });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * ESP32 Heartbeat receiver
   */
  static heartbeat(req: Request, res: Response): void {
    try {
      const { deviceId, ipAddress, macAddress, firmwareVersion } = req.body;
      const id = deviceId || 'ESP32-ECEC-01';

      db.prepare(`
        UPDATE esp32_devices
        SET status = 'ONLINE',
            last_heartbeat = datetime('now'),
            ip_address = COALESCE(?, ip_address),
            mac_address = COALESCE(?, mac_address),
            firmware_version = COALESCE(?, firmware_version)
        WHERE device_id = ?
      `).run(ipAddress, macAddress, firmwareVersion, id);

      broadcastWS('DEVICE_STATUS', { deviceId: id, status: 'ONLINE', timestamp: new Date().toISOString() });

      res.status(200).json({ success: true, message: 'Heartbeat received.' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}
