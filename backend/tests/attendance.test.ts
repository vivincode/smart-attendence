import request from 'supertest';
import { app } from '../src/index';
import { db } from '../src/database/db';
import { runSeed } from '../src/database/seed';

describe('Smart Attendance System - Complete Test Suite', () => {
  let studentToken: string;
  let teacherToken: string;
  let tutorToken: string;
  let adminToken: string;

  beforeAll(() => {
    // Reset database with full seed
    runSeed();
  });

  describe('1. Authentication & RBAC', () => {
    it('should authenticate Student (25EC001) successfully', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: '25EC001', password: 'Demo@123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user.role).toBe('STUDENT');
      expect(res.body.token).toBeDefined();
      studentToken = res.body.token;
    });

    it('should authenticate Teacher (TEACHER001) successfully', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: 'TEACHER001', password: 'Demo@123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user.role).toBe('TEACHER');
      teacherToken = res.body.token;
    });

    it('should authenticate Tutor (TUTOR001) successfully', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: 'TUTOR001', password: 'Demo@123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user.role).toBe('TUTOR');
      tutorToken = res.body.token;
    });

    it('should authenticate Admin (ADMIN001) successfully', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: 'ADMIN001', password: 'Demo@123' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.user.role).toBe('ADMIN');
      adminToken = res.body.token;
    });

    it('should reject invalid password', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ username: '25EC001', password: 'WrongPassword' });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should prevent Student from starting attendance session (RBAC)', async () => {
      const res = await request(app)
        .post('/api/attendance/start')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ classId: 'class-ece-c', periodNumber: 2 });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should prevent Teacher from publishing timetable (Tutor only)', async () => {
      const res = await request(app)
        .post('/api/timetable/publish')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ classId: 'class-ece-c' });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });

  describe('2. Attendance Session State Machine (NOT_STARTED, ACTIVE, PAUSED, CLOSED)', () => {
    let currentSessionId: string;

    it('should fetch current session info', async () => {
      const res = await request(app)
        .get('/api/attendance/session/current?classId=class-ece-c&period=2')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.session).toBeDefined();
      currentSessionId = res.body.data.session.id;
    });

    it('should allow teacher to pause an active session', async () => {
      const res = await request(app)
        .post('/api/attendance/pause')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ sessionId: currentSessionId });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.session.status).toBe('PAUSED');
    });

    it('should reject student attendance marking when session is PAUSED', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ period: 2, authenticationMethod: 'BIOMETRIC' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('paused');
    });

    it('should allow teacher to resume session', async () => {
      const res = await request(app)
        .post('/api/attendance/resume')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ sessionId: currentSessionId });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.session.status).toBe('ACTIVE');
    });
  });

  describe('3. Student Attendance Marking & 17-Point Validation', () => {
    it('should allow student 25EC001 to mark attendance when session is ACTIVE', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ period: 2, authenticationMethod: 'BIOMETRIC' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('PRESENT');
      expect(res.body.data.authenticationMethod).toBe('BIOMETRIC');
      // Present count should increment from 42 to 43!
      expect(res.body.data.presentCount).toBe(43);
    });

    it('should reject duplicate attendance marking for same student/date/period', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ period: 2, authenticationMethod: 'BIOMETRIC' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('already marked');
    });

    it('should reject attendance during Morning Break (Period 91)', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ period: 91, authenticationMethod: 'BIOMETRIC' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('break period');
    });

    it('should reject attendance during Lunch Break (Period 92)', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ period: 92, authenticationMethod: 'BIOMETRIC' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('lunch');
    });

    it('should reject attendance when session does not exist', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ period: 8, authenticationMethod: 'BIOMETRIC' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Attendance session does not exist');
    });
  });

  describe('4. Timetable System & Versioning (Historical Immutability)', () => {
    it('should fetch active published timetable version 1', async () => {
      const res = await request(app)
        .get('/api/timetable?classId=class-ece-c')
        .set('Authorization', `Bearer ${tutorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.version.version_number).toBe(1);
      expect(res.body.data.entries.length).toBeGreaterThan(0);
    });

    it('should allow Tutor to save a draft timetable', async () => {
      const entries = [
        { day: 'Monday', period_number: 1, subject_id: 'sub-ec303', teacher_id: 't-003', room: 'ECE-401' }, // Changed to VLSI
        { day: 'Monday', period_number: 2, subject_id: 'sub-ec301', teacher_id: 't-001', room: 'ECE-401' },
      ];

      const res = await request(app)
        .post('/api/timetable/draft')
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({ classId: 'class-ece-c', entries, notes: 'Modified Monday Morning' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.draft.status).toBe('DRAFT');
    });

    it('should allow Tutor to publish draft timetable creating Version 2', async () => {
      const res = await request(app)
        .post('/api/timetable/publish')
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({ classId: 'class-ece-c' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.version.version_number).toBe(2);
      expect(res.body.data.version.status).toBe('PUBLISHED');
    });

    it('should guarantee historical attendance records retain Version 1 and do NOT change', async () => {
      const pastRecords = db.prepare(`
        SELECT DISTINCT timetable_version_id FROM attendance_records
        WHERE date < CURRENT_DATE
      `).all() as any[];

      expect(pastRecords.length).toBeGreaterThan(0);
      expect(pastRecords[0].timetable_version_id).toBe('tv-v1-eccc');
    });

    it('should create a NEW version (Version 3) when restoring Version 1', async () => {
      const res = await request(app)
        .post('/api/timetable/restore/tv-v1-eccc')
        .set('Authorization', `Bearer ${tutorToken}`)
        .send({ classId: 'class-ece-c' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.version.version_number).toBe(3);
    });
  });

  describe('5. Reports & Analytics', () => {
    it('should generate Daily Attendance Report with present/absent/percentage', async () => {
      const res = await request(app)
        .get('/api/reports/daily?classId=class-ece-c')
        .set('Authorization', `Bearer ${teacherToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should generate Student-wise attendance report for all 59 students', async () => {
      const res = await request(app)
        .get('/api/reports/student?classId=class-ece-c')
        .set('Authorization', `Bearer ${tutorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.count).toBe(59);
    });

    it('should export attendance records as valid CSV format', async () => {
      const res = await request(app)
        .get('/api/reports/export/csv?classId=class-ece-c')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('text/csv');
      expect(res.text).toContain('Serial No,Name,Register No,Class,First Session Attendance,Second Session Attendance');
    });
  });

  describe('6. ESP32 Gateway Endpoints', () => {
    it('should respond to GET /api/health with local network status', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.device).toBe('ESP32');
      expect(res.body.class).toBe('ECE-C');
    });

    it('should respond to GET /api/current-period', async () => {
      const res = await request(app).get('/api/current-period');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.class).toBe('ECE-C');
    });

    it('should respond to GET /api/dashboard', async () => {
      const res = await request(app).get('/api/dashboard');
      expect(res.status).toBe(200);
      expect(res.body.stats.total).toBe(59);
    });
  });

  describe('7. Admin Audit Logs & Controls', () => {
    it('should record audit logs for all security and management operations', async () => {
      const res = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.count).toBeGreaterThan(0);
      const actions = res.body.data.map((l: any) => l.action);
      expect(actions).toContain('LOGIN');
      expect(actions).toContain('ATTENDANCE_MARKED');
    });
  });
});
