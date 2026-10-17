import { Request, Response } from 'express';
import { ReportService } from '../services/report.service';
import { getTodayDateString } from '../utils/date';

export class ReportsController {
  static getDailyReport(req: Request, res: Response): void {
    try {
      const date = (req.query.date as string) || getTodayDateString();
      const classId = (req.query.classId as string) || 'class-ece-c';

      const data = ReportService.getDailyReport(date, classId);
      res.status(200).json({ success: true, date, classId, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getWeeklyReport(req: Request, res: Response): void {
    try {
      const endDate = (req.query.date as string) || getTodayDateString();
      const classId = (req.query.classId as string) || 'class-ece-c';

      const data = ReportService.getWeeklyReport(classId, endDate);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getHeatmap(req: Request, res: Response): void {
    try {
      const date = (req.query.date as string) || getTodayDateString();
      const classId = (req.query.classId as string) || 'class-ece-c';

      const data = ReportService.getClassHeatmap(classId, date);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getStudentReport(req: Request, res: Response): void {
    try {
      const studentId = req.query.studentId as string;
      const classId = (req.query.classId as string) || 'class-ece-c';

      const data = ReportService.getStudentReport(studentId, classId);
      res.status(200).json({ success: true, count: data.length, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getSubjectReport(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || 'class-ece-c';
      const data = ReportService.getSubjectReport(classId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getAnalytics(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || 'class-ece-c';
      const timeRange = (req.query.timeRange as string) || '30days';

      const data = ReportService.getComprehensiveAnalytics(classId, timeRange);
      res.status(200).json({ success: true, classId, timeRange, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static getFilteredDailyRecords(req: Request, res: Response): void {
    try {
      const { date, studentId, section, subjectCode, period, status, mode } = req.query;
      const classId = (req.query.classId as string) || 'class-ece-c';

      const data = ReportService.getFilteredAttendanceRecords({
        classId,
        date: date as string,
        studentId: studentId as string,
        section: section as string,
        subjectCode: subjectCode as string,
        period: period ? Number(period) : undefined,
        status: status as string,
        mode: mode as string
      });

      res.status(200).json({ success: true, count: data.length, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  static exportCSV(req: Request, res: Response): void {
    try {
      const classId = (req.query.classId as string) || 'class-ece-c';
      const { date, studentId, section, subjectCode, period, status, mode } = req.query;

      const csvContent = ReportService.exportAttendanceCSV(classId, {
        date: date as string,
        studentId: studentId as string,
        section: section as string,
        subjectCode: subjectCode as string,
        period: period ? Number(period) : undefined,
        status: status as string,
        mode: mode as string
      });

      const filename = date ? `attendance_${date}.csv` : `attendance_${getTodayDateString()}.csv`;

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(csvContent);
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}
