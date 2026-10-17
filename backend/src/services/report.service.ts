import { db } from '../database/db';
import { getTodayDateString } from '../utils/date';

export interface AttendanceFilterParams {
  classId?: string;
  date?: string;
  studentId?: string;
  section?: string;
  subjectCode?: string;
  period?: number;
  status?: string;
  mode?: string; // 'BIOMETRIC', 'MANUAL_OVERRIDE'
}

export class ReportService {
  /**
   * Daily Attendance Report by Period (Summary)
   */
  static getDailyReport(date: string, classId = 'class-ece-c') {
    const summary = db.prepare(`
      SELECT p.period_number, p.name as period_name, p.start_time, p.end_time,
             COALESCE(s.name, te_sub.name) as subject_name,
             COALESCE(s.code, te_sub.code) as subject_code,
             ses.status as session_status,
             COUNT(CASE WHEN ar.status = 'PRESENT' THEN 1 END) as present_count,
             COUNT(CASE WHEN ar.status = 'ABSENT' THEN 1 END) as absent_count,
             COUNT(CASE WHEN ar.first_session = 'VERIFIED' THEN 1 END) as first_session_count,
             COUNT(CASE WHEN ar.second_session = 'VERIFIED' THEN 1 END) as second_session_count,
             (SELECT COUNT(*) FROM students WHERE class_id = ?) as total_students
      FROM period_definitions p
      LEFT JOIN attendance_sessions ses ON ses.period_number = p.period_number AND ses.date = ? AND ses.class_id = ?
      LEFT JOIN subjects s ON ses.subject_id = s.id
      LEFT JOIN timetable_versions tv ON tv.class_id = ? AND tv.status = 'PUBLISHED'
      LEFT JOIN timetable_entries te ON te.timetable_version_id = tv.id AND te.period_number = p.period_number AND te.day = 'Monday'
      LEFT JOIN subjects te_sub ON te.subject_id = te_sub.id
      LEFT JOIN attendance_records ar ON ar.attendance_session_id = ses.id
      WHERE p.is_break = 0 AND p.is_lunch = 0
      GROUP BY p.period_number
      ORDER BY p.period_number ASC
    `).all(classId, date, classId, classId);

    return summary.map((row: any) => {
      const total = row.total_students || 58;
      const present = row.present_count || 0;
      const absent = row.absent_count || (row.session_status ? total - present : 0);
      const percentage = total > 0 ? Math.round((present / total) * 100) : 0;
      return {
        ...row,
        total,
        present,
        absent,
        firstSessionVerified: row.first_session_count || 0,
        secondSessionVerified: row.second_session_count || 0,
        percentage
      };
    });
  }

  /**
   * Weekly Attendance Report (Last 7 days summary + student weekly breakdown)
   */
  static getWeeklyReport(classId = 'class-ece-c', endDate?: string) {
    const end = endDate || getTodayDateString();
    const endObj = new Date(`${end}T23:59:59`);
    const startObj = new Date(endObj.getTime() - 6 * 24 * 60 * 60 * 1000);
    const start = startObj.toISOString().split('T')[0];

    const dailyBreakdown = db.prepare(`
      SELECT date,
             COUNT(DISTINCT period) as periods_conducted,
             COUNT(id) as total_records,
             COUNT(CASE WHEN status = 'PRESENT' THEN 1 END) as present_count,
             COUNT(CASE WHEN status = 'ABSENT' THEN 1 END) as absent_count
      FROM attendance_records
      WHERE class_id = ? AND date >= ? AND date <= ?
      GROUP BY date
      ORDER BY date ASC
    `).all(classId, start, end) as any[];

    const studentWeekly = db.prepare(`
      SELECT s.id, s.student_id, s.roll_number, u.name as student_name,
             COUNT(ar.id) as total_classes,
             COUNT(CASE WHEN ar.status = 'PRESENT' THEN 1 END) as present_count,
             COUNT(CASE WHEN ar.status = 'ABSENT' THEN 1 END) as absent_count
      FROM students s
      JOIN users u ON s.user_id = u.id
      LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.date >= ? AND ar.date <= ?
      WHERE s.class_id = ?
      GROUP BY s.id
      ORDER BY s.roll_number ASC
    `).all(start, end, classId) as any[];

    return {
      startDate: start,
      endDate: end,
      classId,
      dailyBreakdown: dailyBreakdown.map(d => ({
        ...d,
        percentage: d.total_records > 0 ? Math.round((d.present_count / d.total_records) * 100) : 0
      })),
      students: studentWeekly.map(s => ({
        serialNo: s.roll_number,
        registerNo: s.student_id,
        name: s.student_name,
        totalClasses: s.total_classes || 0,
        present: s.present_count || 0,
        absent: s.absent_count || 0,
        percentage: s.total_classes > 0 ? Math.round((s.present_count / s.total_classes) * 100) : 100
      }))
    };
  }

  /**
   * Class Attendance Heatmap (Student x P1..P8 for a given date)
   */
  static getClassHeatmap(classId = 'class-ece-c', date?: string) {
    const targetDate = date || getTodayDateString();
    const periods = db.prepare(`
      SELECT period_number, name, start_time, end_time
      FROM period_definitions
      WHERE is_break = 0 AND is_lunch = 0
      ORDER BY period_number ASC
    `).all() as any[];

    const students = db.prepare(`
      SELECT s.id, s.student_id, s.roll_number, u.name
      FROM students s
      JOIN users u ON s.user_id = u.id
      WHERE s.class_id = ?
      ORDER BY s.roll_number ASC
    `).all(classId) as any[];

    const records = db.prepare(`
      SELECT student_id, period, status, first_session, second_session, final_status
      FROM attendance_records
      WHERE class_id = ? AND date = ?
    `).all(classId, targetDate) as any[];

    const recordMap = new Map<string, any>();
    for (const r of records) {
      recordMap.set(`${r.student_id}:${r.period}`, r);
    }

    const matrix = students.map(s => {
      const periodCells: Record<number, {
        status: string;
        firstSession: string;
        secondSession: string;
        finalStatus: string;
      }> = {};

      for (const p of periods) {
        const rec = recordMap.get(`${s.id}:${p.period_number}`);
        if (!rec) {
          periodCells[p.period_number] = {
            status: 'NOT_MARKED',
            firstSession: 'NOT_VERIFIED',
            secondSession: 'NOT_VERIFIED',
            finalStatus: 'NOT_MARKED'
          };
        } else {
          periodCells[p.period_number] = {
            status: rec.status,
            firstSession: rec.first_session || (rec.status === 'PRESENT' ? 'VERIFIED' : 'NOT_VERIFIED'),
            secondSession: rec.second_session || (rec.status === 'PRESENT' ? 'VERIFIED' : 'NOT_VERIFIED'),
            finalStatus: rec.final_status || rec.status
          };
        }
      }

      return {
        id: s.id,
        serialNo: s.roll_number,
        registerNo: s.student_id,
        name: s.name,
        periods: periodCells
      };
    });

    return {
      date: targetDate,
      classId,
      periods,
      students: matrix
    };
  }

  /**
   * Filtered Detailed Attendance Records (for Daily Report view & search)
   */
  static getFilteredAttendanceRecords(filters: AttendanceFilterParams) {
    const classId = filters.classId || 'class-ece-c';
    let query = `
      SELECT ar.id, ar.id as record_id, ar.date, ar.period, ar.timestamp, ar.status,
             ar.authentication_method, ar.attendance_mode,
             ar.first_session, ar.second_session, ar.timestamp_first, ar.timestamp_second,
             ar.final_status, ar.modification_reason, ar.modified_by, ar.modified_at,
             s.student_id, s.student_id as student_code, s.student_id as register_no,
             s.roll_number, s.roll_number as serial_no, u.name as student_name,
             c.name as class_name, c.section,
             sub.code as subject_code, sub.name as subject_name,
             tv.version_number as timetable_version,
             ses.id as session_id
      FROM attendance_records ar
      JOIN students s ON ar.student_id = s.id
      JOIN users u ON s.user_id = u.id
      JOIN classes c ON ar.class_id = c.id
      JOIN subjects sub ON ar.subject_id = sub.id
      JOIN timetable_versions tv ON ar.timetable_version_id = tv.id
      LEFT JOIN attendance_sessions ses ON ar.attendance_session_id = ses.id
      WHERE ar.class_id = ?
    `;

    const params: any[] = [classId];

    if (filters.date) {
      query += ` AND ar.date = ?`;
      params.push(filters.date);
    }
    if (filters.studentId) {
      query += ` AND (s.student_id = ? OR s.id = ?)`;
      params.push(filters.studentId, filters.studentId);
    }
    if (filters.subjectCode) {
      query += ` AND (sub.code = ? OR sub.id = ?)`;
      params.push(filters.subjectCode, filters.subjectCode);
    }
    if (filters.period) {
      query += ` AND ar.period = ?`;
      params.push(Number(filters.period));
    }
    if (filters.status) {
      query += ` AND (ar.status = ? OR ar.final_status = ?)`;
      params.push(filters.status.toUpperCase(), filters.status.toUpperCase());
    }
    if (filters.mode) {
      query += ` AND (ar.authentication_method = ? OR ar.attendance_mode = ?)`;
      params.push(filters.mode, filters.mode);
    }

    query += ` ORDER BY ar.date DESC, ar.period ASC, s.roll_number ASC`;

    return db.prepare(query).all(...params);
  }

  /**
   * Student-wise Attendance Report with Shortage Calculator
   */
  static getStudentReport(studentId?: string, classId = 'class-ece-c') {
    const threshRow = db.prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'MIN_ATTENDANCE_THRESHOLD'").get() as any;
    const threshold = Math.min(99, Math.max(1, parseInt(threshRow?.setting_value || '75', 10) || 75));
    const tRatio = threshold / 100;

    let query = `
      SELECT s.id, s.student_id, s.roll_number, s.bound_device_id,
             u.name as student_name, c.name as class_name,
             COUNT(ar.id) as total_classes_conducted,
             COUNT(CASE WHEN ar.status = 'PRESENT' OR ar.final_status = 'EXCUSED' THEN 1 END) as classes_attended,
             COUNT(CASE WHEN ar.status = 'ABSENT' AND COALESCE(ar.final_status, '') != 'EXCUSED' THEN 1 END) as classes_missed
      FROM students s
      JOIN users u ON s.user_id = u.id
      JOIN classes c ON s.class_id = c.id
      LEFT JOIN attendance_records ar ON ar.student_id = s.id
      WHERE s.class_id = ?
    `;
    const params: any[] = [classId];

    if (studentId) {
      query += ` AND (s.student_id = ? OR s.id = ?)`;
      params.push(studentId, studentId);
    }

    query += ` GROUP BY s.id ORDER BY s.roll_number ASC`;

    const records = db.prepare(query).all(...params) as any[];

    return records.map(r => {
      const total = r.total_classes_conducted || 0;
      const attended = r.classes_attended || 0;
      const missed = r.classes_missed || 0;
      const percentage = total > 0 ? Math.round((attended / total) * 100) : 100;

      let classesNeeded = 0;
      let classesCanMiss = 0;
      if (total > 0) {
        if (attended / total < tRatio) {
          classesNeeded = Math.max(0, Math.ceil((tRatio * total - attended) / (1 - tRatio)));
        } else {
          classesCanMiss = Math.max(0, Math.floor(attended / tRatio - total));
        }
      }

      return {
        id: r.id,
        studentId: r.student_id,
        student_id: r.student_id,
        registerNo: r.student_id,
        rollNumber: r.roll_number,
        roll_number: r.roll_number,
        serialNo: r.roll_number,
        name: r.student_name,
        className: r.class_name || 'ECE-C',
        boundDeviceId: r.bound_device_id || null,
        totalClasses: total,
        total_sessions: total,
        present: attended,
        present_count: attended,
        absent: missed,
        percentage,
        attendance_rate: percentage,
        threshold,
        classesNeeded,
        classesCanMiss,
        shortageStatus: percentage < threshold ? 'SHORTAGE' : 'SAFE'
      };
    });
  }

  /**
   * Subject-wise Attendance Report
   */
  static getSubjectReport(classId = 'class-ece-c') {
    const records = db.prepare(`
      SELECT s.id, s.code, s.name as subject_name,
             COUNT(DISTINCT ses.id) as total_sessions,
             COUNT(CASE WHEN ar.status = 'PRESENT' THEN 1 END) as total_present,
             COUNT(ar.id) as total_records
      FROM subjects s
      JOIN attendance_sessions ses ON ses.subject_id = s.id AND ses.class_id = ?
      LEFT JOIN attendance_records ar ON ar.attendance_session_id = ses.id
      GROUP BY s.id
      ORDER BY s.code ASC
    `).all(classId) as any[];

    return records.map(r => {
      const totalRecords = r.total_records || 1;
      const totalPresent = r.total_present || 0;
      const percentage = totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 100) : 0;
      return {
        subjectId: r.id,
        subject_id: r.id,
        code: r.code,
        subject_code: r.code,
        name: r.subject_name,
        subject_name: r.subject_name,
        sessions: r.total_sessions,
        total_sessions: r.total_sessions,
        totalRecords,
        total_records: totalRecords,
        totalPresent,
        present_count: totalPresent,
        percentage,
        attendance_rate: percentage
      };
    });
  }

  /**
   * Comprehensive Analytics: Daily, Period-wise, Subject-wise, Student-wise, Section-wise, Trends, Heatmap
   */
  static getComprehensiveAnalytics(classId = 'class-ece-c', timeRange = '30days') {
    // 1. Period-wise attendance stats
    const periods = db.prepare(`
      SELECT p.period_number, p.name as period_name,
             COUNT(ar.id) as total_records,
             COUNT(CASE WHEN ar.status = 'PRESENT' THEN 1 END) as present_count,
             COUNT(CASE WHEN ar.status = 'ABSENT' THEN 1 END) as absent_count
      FROM period_definitions p
      LEFT JOIN attendance_records ar ON ar.period = p.period_number AND ar.class_id = ?
      WHERE p.is_break = 0 AND p.is_lunch = 0
      GROUP BY p.period_number
      ORDER BY p.period_number ASC
    `).all(classId) as any[];

    const periodStats = periods.map(p => ({
      periodNumber: p.period_number,
      period: p.period_number,
      periodName: p.period_name,
      total: p.total_records || 0,
      total_records: p.total_records || 0,
      present: p.present_count || 0,
      present_count: p.present_count || 0,
      absent: p.absent_count || 0,
      percentage: p.total_records > 0 ? Math.round((p.present_count / p.total_records) * 100) : 0,
      attendance_rate: p.total_records > 0 ? Math.round((p.present_count / p.total_records) * 100) : 0
    }));

    // 2. Subject-wise stats
    const subjectStats = this.getSubjectReport(classId);

    // 3. Student-wise stats (with Shortage Calculator)
    const studentStats = this.getStudentReport(undefined, classId);

    // 4. Section overview
    const classInfo = db.prepare(`
      SELECT c.*, COUNT(s.id) as student_count
      FROM classes c
      LEFT JOIN students s ON s.class_id = c.id
      WHERE c.id = ?
      GROUP BY c.id
    `).get(classId) as any;

    const totalRecords = (db.prepare(`SELECT COUNT(*) as c FROM attendance_records WHERE class_id = ?`).get(classId) as any)?.c || 0;
    const totalPresent = (db.prepare(`SELECT COUNT(*) as c FROM attendance_records WHERE class_id = ? AND status = 'PRESENT'`).get(classId) as any)?.c || 0;
    const overallSectionPercentage = totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 100) : 0;

    // 5. Trends by date
    let daysLimit = 30;
    if (timeRange === 'today') daysLimit = 1;
    else if (timeRange === '7days') daysLimit = 7;

    const dailyTrends = db.prepare(`
      SELECT date,
             COUNT(id) as total_records,
             COUNT(CASE WHEN status = 'PRESENT' THEN 1 END) as present_count,
             COUNT(CASE WHEN status = 'ABSENT' THEN 1 END) as absent_count
      FROM attendance_records
      WHERE class_id = ?
      GROUP BY date
      ORDER BY date DESC
      LIMIT ?
    `).all(classId, daysLimit) as any[];

    const trends = dailyTrends.reverse().map(d => ({
      date: d.date,
      total: d.total_records,
      present: d.present_count,
      absent: d.absent_count,
      percentage: d.total_records > 0 ? Math.round((d.present_count / d.total_records) * 100) : 0
    }));

    return {
      section: {
        id: classInfo?.id || classId,
        name: classInfo?.name || 'ECE-C',
        department: classInfo?.department || 'Electronics & Communication',
        studentCount: classInfo?.student_count || 58,
        overallPercentage: overallSectionPercentage
      },
      periodStats,
      subjectStats,
      studentStats,
      trends
    };
  }

  /**
   * Generate exact 6-column CSV format string required by Master Prompt Section 17:
   * Columns ONLY: Serial No,Name,Register No,Class,First Session Attendance,Second Session Attendance
   */
  static exportAttendanceCSV(classId = 'class-ece-c', filters?: AttendanceFilterParams): string {
    const headers = [
      'Serial No',
      'Name',
      'Register No',
      'Class',
      'First Session Attendance',
      'Second Session Attendance'
    ];

    const csvLines = [headers.join(',')];
    const targetDate = filters?.date || getTodayDateString();
    const targetPeriod = filters?.period ? Number(filters.period) : undefined;

    // If exporting a full class report for a date/period, include all 58 students in Serial No order
    // (or filtered by studentId / status if specified)
    if (!filters?.subjectCode && !filters?.mode) {
      let stuQuery = `
        SELECT s.id, s.student_id, s.roll_number, u.name as student_name, c.name as class_name
        FROM students s
        JOIN users u ON s.user_id = u.id
        JOIN classes c ON s.class_id = c.id
        WHERE s.class_id = ?
      `;
      const stuParams: any[] = [classId];
      if (filters?.studentId) {
        stuQuery += ` AND (s.student_id = ? OR s.id = ?)`;
        stuParams.push(filters.studentId, filters.studentId);
      }
      stuQuery += ` ORDER BY s.roll_number ASC`;

      const students = db.prepare(stuQuery).all(...stuParams) as any[];

      // Find the relevant session or records for targetDate & targetPeriod
      let effectivePeriod = targetPeriod;
      if (!effectivePeriod) {
        const latestSess = db.prepare(`
          SELECT period_number FROM attendance_sessions
          WHERE class_id = ? AND date = ?
          ORDER BY started_at DESC LIMIT 1
        `).get(classId, targetDate) as any;
        effectivePeriod = latestSess?.period_number || 2;
      }

      const records = db.prepare(`
        SELECT * FROM attendance_records
        WHERE class_id = ? AND date = ? AND period = ?
      `).all(classId, targetDate, effectivePeriod) as any[];

      const recMap = new Map<string, any>();
      for (const r of records) {
        recMap.set(r.student_id, r);
      }

      for (const stu of students) {
        const rec = recMap.get(stu.id);
        const firstPresent = rec && (rec.first_session === 'VERIFIED' || rec.first_session === 'EXCUSED' || (rec.status === 'PRESENT' && rec.first_session !== 'NOT_VERIFIED'));
        const secondPresent = rec && (rec.second_session === 'VERIFIED' || rec.second_session === 'EXCUSED' || (rec.status === 'PRESENT' && rec.second_session !== 'NOT_VERIFIED'));

        if (filters?.status) {
          const wantPresent = filters.status.toUpperCase() === 'PRESENT';
          const isPresent = Boolean(firstPresent && secondPresent);
          if (wantPresent !== isPresent) continue;
        }

        csvLines.push([
          stu.roll_number,
          `"${(stu.student_name || '').replace(/"/g, '""')}"`,
          stu.student_id,
          stu.class_name || 'ECE-C',
          firstPresent ? 'PRESENT' : 'ABSENT',
          secondPresent ? 'PRESENT' : 'ABSENT'
        ].join(','));
      }

      return csvLines.join('\n');
    }

    // Filtered query across subject/mode
    const filterObj = { classId, ...(filters || {}) };
    const rows = this.getFilteredAttendanceRecords(filterObj) as any[];

    for (const r of rows) {
      const firstPresent = r.first_session === 'VERIFIED' || r.first_session === 'EXCUSED' || (r.status === 'PRESENT' && r.first_session !== 'NOT_VERIFIED');
      const secondPresent = r.second_session === 'VERIFIED' || r.second_session === 'EXCUSED' || (r.status === 'PRESENT' && r.second_session !== 'NOT_VERIFIED');
      csvLines.push([
        r.roll_number,
        `"${(r.student_name || '').replace(/"/g, '""')}"`,
        r.student_id,
        r.class_name || 'ECE-C',
        firstPresent ? 'PRESENT' : 'ABSENT',
        secondPresent ? 'PRESENT' : 'ABSENT'
      ].join(','));
    }

    return csvLines.join('\n');
  }
}
