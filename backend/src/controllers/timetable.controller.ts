import { Request, Response } from 'express';
import { TimetableService } from '../services/timetable.service';
import { db } from '../database/db';
import { broadcastWS } from '../websocket/ws.server';

export class TimetableController {
  static getActiveTimetable(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';
      const data = TimetableService.getActiveTimetable(classId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getDraftTimetable(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';
      const data = TimetableService.getDraftTimetable(classId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static saveDraft(req: Request, res: Response): void {
    try {
      const { classId, entries, notes } = req.body;
      const targetClass = classId || req.user?.classId || 'class-ece-c';
      const userId = req.user?.userId || 'usr-tutor-001';

      if (!entries || !Array.isArray(entries)) {
        res.status(400).json({ success: false, message: 'Timetable entries array is required.' });
        return;
      }

      const result = TimetableService.saveDraft(targetClass, entries, userId, notes);
      res.status(200).json({
        success: true,
        message: 'Draft timetable saved successfully.',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static publishTimetable(req: Request, res: Response): void {
    try {
      const { classId } = req.body;
      const targetClass = classId || req.user?.classId || 'class-ece-c';
      const userId = req.user?.userId || 'usr-tutor-001';

      const result = TimetableService.publishTimetable(targetClass, userId);

      broadcastWS('TIMETABLE_UPDATED', {
        classId: targetClass,
        version: result.version?.version_number,
        versionId: result.version?.id,
        action: 'PUBLISHED',
        timestamp: new Date().toISOString()
      });

      res.status(200).json({
        success: true,
        message: 'Timetable published successfully! New version active. Historical attendance preserved.',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static getVersionHistory(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';
      const versions = TimetableService.getVersionHistory(classId);
      res.status(200).json({ success: true, data: versions });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static restoreVersion(req: Request, res: Response): void {
    try {
      const versionId = req.params.versionId as string;
      const { classId } = req.body;
      const targetClass = classId || req.user?.classId || 'class-ece-c';
      const userId = req.user?.userId || 'usr-tutor-001';

      if (!versionId) {
        res.status(400).json({ success: false, message: 'Version ID is required.' });
        return;
      }

      const result = TimetableService.restoreVersion(targetClass, versionId, userId);

      broadcastWS('TIMETABLE_UPDATED', {
        classId: targetClass,
        version: result.version?.version_number,
        versionId: result.version?.id,
        action: 'RESTORED',
        timestamp: new Date().toISOString()
      });

      res.status(200).json({
        success: true,
        message: 'Timetable restored! A NEW published version has been created.',
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  static getMetadata(req: Request, res: Response): void {
    try {
      const subjects = db.prepare('SELECT id, code, name, credits FROM subjects ORDER BY code ASC').all();
      const teachers = db.prepare(`
        SELECT t.id, t.teacher_id, t.department, u.name, u.email
        FROM teachers t
        JOIN users u ON t.user_id = u.id
        ORDER BY u.name ASC
      `).all();
      const periods = db.prepare('SELECT * FROM period_definitions ORDER BY period_number ASC').all();
      const classes = db.prepare('SELECT * FROM classes ORDER BY name ASC').all();

      res.status(200).json({
        success: true,
        data: { subjects, teachers, periods, classes }
      });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getDiff(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || req.user?.classId || 'class-ece-c';
      const oldVersionId = req.query.oldVersionId as string | undefined;
      const newVersionId = req.query.newVersionId as string | undefined;
      const diff = TimetableService.getDiff(classId, oldVersionId, newVersionId);
      res.status(200).json({ success: true, data: diff });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static importTimetable(req: Request, res: Response): void {
    try {
      const classId = req.body.classId || req.user?.classId || 'class-ece-c';
      const userId = req.user?.userId || 'usr-tutor-001';
      const { csvText, rows, notes } = req.body;

      const result = TimetableService.importTimetable(classId, { csvText, rows, notes }, userId);
      res.status(200).json({
        success: true,
        message: `Successfully validated and saved ${result.importedCount} timetable entries to draft.`,
        data: result
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}
