import { db } from '../database/db';

export interface AttendanceFilterParams {
  classId?: string;
  date?: string;
  studentId?: string;
  section?: string;
  subjectCode?: string;
  period?: number;
  status?: string;
  mode?: string; // 'BIOMETRIC', 'FACE_VERIFICATION', 'MANUAL_OVERRIDE'
}

export class ReportService {
  /**
   * Daily Attendance Report by Period (Summary)
   */
  static getDailyReport(date: string, classId = 'class-ece-c') {
    const summary = db.prepare(`
      SELECT p.period_number, p.name as period_name, s.name as subject_name,
             COUNT(CASE WHEN ar.status = 'PRESENT' THEN 1 END) as present_count,
             COUNT(CASE WHEN ar.status = 'ABSENT' THEN 1 END) as absent_count,
             (SELECT COUNT(*) FROM students WHERE class_id = ?) as total_students
      FROM period_definitions p
      LEFT JOIN attendance_sessions ses ON ses.period_number = p.period_number AND ses.date = ? AND ses.class_id = ?
      LEFT JOIN subjects s ON ses.subject_id = s.id
      LEFT JOIN attendance_records ar ON ar.attendance_session_id = ses.id
      WHERE p.is_break = 0 AND p.is_lunch = 0
      GROUP BY p.period_number
      ORDER BY p.period_number ASC
    `).all(classId, date, classId);

    return summary.map((row: any) => {
      const total = row.total_students || 58;
      const present = row.present_count || 0;
      const absent = row.absent_count || (total - present);
      const percentage = total > 0 ? Math.round((present / total) * 100) : 0;
      return {
        ...row,
        total,
        present,
        absent,
        percentage
      };
    });
  }

  /**
   * Filtered Detailed Attendance Records (for Daily Report view & search)
   */
  static getFilteredAttendanceRecords(filters: AttendanceFilterParams) {
    const classId = filters.classId || 'class-ece-c';
    let query = `
      SELECT ar.id as record_id, ar.date, ar.period, ar.timestamp, ar.status,
             ar.authentication_method, ar.attendance_mode,
             s.student_id, s.roll_number, u.name as student_name,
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
      query += ` AND ar.status = ?`;
      params.push(filters.status.toUpperCase());
    }
    if (filters.mode) {
      query += ` AND (ar.authentication_method = ? OR ar.attendance_mode = ?)`;
      params.push(filters.mode, filters.mode);
    }

    query += ` ORDER BY ar.date DESC, ar.period ASC, s.roll_number ASC`;

    return db.prepare(query).all(...params);
  }

  /**
   * Student-wise Attendance Report
   */
  static getStudentReport(studentId?: string, classId = 'class-ece-c') {
    let query = `
      SELECT s.id, s.student_id, s.roll_number, u.name as student_name,
             COUNT(ar.id) as total_classes_conducted,
             COUNT(CASE WHEN ar.status = 'PRESENT' THEN 1 END) as classes_attended,
             COUNT(CASE WHEN ar.status = 'ABSENT' THEN 1 END) as classes_missed
      FROM students s
      JOIN users u ON s.user_id = u.id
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
      return {
        id: r.id,
        studentId: r.student_id,
        rollNumber: r.roll_number,
        name: r.student_name,
        totalClasses: total,
        present: attended,
        absent: missed,
        percentage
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
        code: r.code,
        name: r.subject_name,
        sessions: r.total_sessions,
        totalRecords,
        totalPresent,
        percentage
      };
    });
  }

  /**
   * Comprehensive Analytics: Daily, Period-wise, Subject-wise, Student-wise, Section-wise, Trends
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
      periodName: p.period_name,
      total: p.total_records || 0,
      present: p.present_count || 0,
      absent: p.absent_count || 0,
      percentage: p.total_records > 0 ? Math.round((p.present_count / p.total_records) * 100) : 0
    }));

    // 2. Subject-wise stats
    const subjectStats = this.getSubjectReport(classId);

    // 3. Student-wise stats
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
   * Generate CSV format string with optional filters
   */
  static exportAttendanceCSV(classId = 'class-ece-c', filters?: AttendanceFilterParams): string {
    const filterObj = { classId, ...(filters || {}) };
    const rows = this.getFilteredAttendanceRecords(filterObj) as any[];

    const headers = [
      'Date', 'Period', 'Student ID', 'Name', 'Section',
      'Subject Code', 'Subject Name', 'Status', 'Attendance Mode',
      'Auth Method', 'Timestamp', 'Session ID', 'Timetable Version'
    ];

    const csvLines = [headers.join(',')];

    for (const r of rows) {
      csvLines.push([
        r.date,
        r.period,
        r.student_id,
        `"${(r.student_name || '').replace(/"/g, '""')}"`,
        r.section || 'C',
        r.subject_code,
        `"${(r.subject_name || '').replace(/"/g, '""')}"`,
        r.status,
        r.attendance_mode || 'REGULAR',
        r.authentication_method,
        r.timestamp,
        r.session_id || '',
        `v${r.timetable_version}`
      ].join(','));
    }

    return csvLines.join('\n');
  }
}
