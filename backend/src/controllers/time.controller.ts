import { Request, Response } from 'express';
import { TimeService } from '../services/time.service';

export class TimeController {
  /**
   * GET /api/time
   * Returns authoritative classroom time for timetable detection, attendance validation, and UI clocks.
   */
  static getTime(req: Request, res: Response): void {
    try {
      const timeData = TimeService.getAuthoritativeTime();
      res.status(200).json({
        success: true,
        ...timeData
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  /**
   * POST /api/time and POST /api/time/sync
   * Receives time synchronization from Admin, mobile app, or ESP32.
   */
  static syncTime(req: Request, res: Response): void {
    try {
      const { date, time, timestamp, source } = req.body;
      const userId = req.user?.userId || 'system';

      const timeData = TimeService.syncTime({
        date,
        time,
        timestamp: timestamp ? Number(timestamp) : undefined,
        source: source || (req.user ? `user-${req.user.role}` : 'esp32'),
        userId
      });

      res.status(200).json({
        success: true,
        message: 'Authoritative classroom time synchronized successfully.',
        ...timeData
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  /**
   * POST /api/time/demo-mode
   * Toggles Demo Mode simulation speed (1 real min = 10 simulated mins)
   */
  static setDemoMode(req: Request, res: Response): void {
    try {
      const { enabled, speed, startTime } = req.body;
      const userId = req.user?.userId || 'admin';

      const timeData = TimeService.setDemoMode({
        enabled: Boolean(enabled),
        speed: speed ? Number(speed) : 10,
        startTime,
        userId
      });

      res.status(200).json({
        success: true,
        message: timeData.demoMode
          ? `Demo Mode ACTIVE (${timeData.simulationSpeed}x speed)`
          : 'Demo Mode DISABLED (normal classroom clock)',
        ...timeData
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}
