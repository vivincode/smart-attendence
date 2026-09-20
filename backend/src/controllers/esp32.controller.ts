import { Request, Response } from 'express';
import { db } from '../database/db';
import { getCurrentPeriod, getTodayDateString } from '../utils/date';
import { SessionService } from '../services/session.service';
import { TimetableService } from '../services/timetable.service';
import { broadcastWS } from '../websocket/ws.server';
import { TimeService } from '../services/time.service';

export class ESP32Controller {
  /**
   * Health endpoint as specified in ESP32 System section
   */
  static getHealth(req: Request, res: Response): void {
    const authTime = TimeService.getAuthoritativeTime();
    res.status(200).json({
      status: 'ok',
      device: 'ESP32',
      class: 'ECE-C',
      network: 'local',
      date: authTime.date,
      time: authTime.time,
      timestamp: authTime.timestamp,
      timezone: authTime.timezone
    });
  }

  /**
   * Gateway current period query
   */
  static getCurrentPeriod(req: Request, res: Response): void {
    try {
      const period = getCurrentPeriod();
      const authTime = TimeService.getAuthoritativeTime();
      const currentSession = SessionService.getCurrentSession('class-ece-c', period?.period_number || 2);

      res.status(200).json({
        success: true,
        date: authTime.date,
        time: authTime.time,
        timestamp: authTime.timestamp,
        period: period?.period_number || 2,
        periodName: period?.name || 'Period 2',
        startTime: period?.start_time || '09:20',
        endTime: period?.end_time || '10:10',
        isBreak: Boolean(period?.is_break),
        isLunch: Boolean(period?.is_lunch),
        sessionStatus: currentSession.status,
        remainingSeconds: currentSession.remainingSeconds || 0,
        isManualOverride: currentSession.isManualOverride || false,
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
      const counts = currentSession.session ? SessionService.getSessionLiveStats(currentSession.session.id) : { present: 42, absent: 16, total: 58 };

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
