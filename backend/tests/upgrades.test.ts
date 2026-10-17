import request from 'supertest';
import { app } from '../src/index';
import { runSeed } from '../src/database/seed';

describe('Smart Attendance System - Comprehensive Upgrade Test Suite', () => {
  let studentToken: string;
  let adminToken: string;

  beforeAll(async () => {
    runSeed();

    // Login Student
    const studentRes = await request(app)
      .post('/api/auth/login')
      .send({ username: '25EC002', password: 'Demo@123' });
    studentToken = studentRes.body.token;

    // Login Admin
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'ADMIN001', password: 'Demo@123' });
    adminToken = adminRes.body.token;
  });

  describe('1. Authoritative Time Synchronization', () => {
    it('should return authoritative classroom time via GET /api/time', async () => {
      const res = await request(app).get('/api/time');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(res.body.time).toMatch(/^\d{2}:\d{2}:\d{2}$/);
      expect(res.body.timestamp).toBeGreaterThan(0);
      expect(res.body.timezone).toBe('Asia/Kolkata');
      expect(res.body.source).toBe('classroom');
    });

    it('should allow admin or gateway to sync time via POST /api/time', async () => {
      const res = await request(app)
        .post('/api/time')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          date: '2026-09-20',
          time: '10:32:18',
          source: 'classroom-admin'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.date).toBe('2026-09-20');
      expect(res.body.time).toBe('10:32:18');
      expect(res.body.isSynchronized).toBe(true);
    });

    it('should support POST /api/time/sync as required by ESP32 protocol', async () => {
      const res = await request(app)
        .post('/api/time/sync')
        .send({
          date: '2026-09-20',
          time: '10:35:00',
          source: 'esp32-gateway'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('2. Manual Attendance Activation & Auto-Expiry Override', () => {
    let manualSessionId: string;

    it('should allow admin to manually activate attendance with duration', async () => {
      const res = await request(app)
        .post('/api/attendance/manual/activate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          classId: 'class-ece-c',
          periodNumber: 3,
          durationMinutes: 10,
          reason: 'Lab evaluation override'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ACTIVE');
      expect(res.body.data.isManualOverride).toBe(true);
      expect(res.body.data.remainingSeconds).toBeGreaterThan(0);
      manualSessionId = res.body.data.session.id;
    });

    it('should allow student to mark attendance in Manual Override mode', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          period: 3,
          authenticationMethod: 'BIOMETRIC'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('PRESENT');
      expect(res.body.data.mode).toBe('Manual Override');
      expect(res.body.data.authenticationMethod).toBe('BIOMETRIC');
    });

    it('should reject duplicate attendance marking for student in same session', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          period: 3,
          authenticationMethod: 'BIOMETRIC'
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('already marked');
    });

    it('should allow admin to extend manual session by 5 minutes', async () => {
      const res = await request(app)
        .post('/api/attendance/manual/extend')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sessionId: manualSessionId,
          additionalMinutes: 5
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should allow admin to close manual session immediately', async () => {
      const res = await request(app)
        .post('/api/attendance/manual/close')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sessionId: manualSessionId
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('CLOSED');
    });
  });

  describe('3. Comprehensive Analytics & Filtered Reports', () => {
    it('should return complete analytics breakdown via GET /api/reports/analytics', async () => {
      const res = await request(app)
        .get('/api/reports/analytics?classId=class-ece-c&timeRange=30days')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.periodStats).toBeDefined();
      expect(res.body.data.subjectStats).toBeDefined();
      expect(res.body.data.studentStats).toBeDefined();
      expect(res.body.data.trends).toBeDefined();
      expect(res.body.data.section).toBeDefined();
    });

    it('should return filtered detailed records via GET /api/reports/records', async () => {
      const res = await request(app)
        .get('/api/reports/records?classId=class-ece-c&status=PRESENT')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should export filtered attendance records as CSV with exact 6-column header', async () => {
      const res = await request(app)
        .get('/api/reports/export/csv?classId=class-ece-c&status=PRESENT');

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('text/csv');
      expect(res.header['content-disposition']).toContain('attachment');
      expect(res.text).toContain('Serial No,Name,Register No,Class,First Session Attendance,Second Session Attendance');
    });

    it('should return Class Attendance Heatmap (Student x P1..P8) via GET /api/reports/heatmap', async () => {
      const res = await request(app)
        .get('/api/reports/heatmap?classId=class-ece-c')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.periods.length).toBe(8);
      expect(res.body.data.students.length).toBe(59);
    });

    it('should return Weekly Attendance Report via GET /api/reports/weekly', async () => {
      const res = await request(app)
        .get('/api/reports/weekly?classId=class-ece-c')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.students.length).toBe(59);
    });
  });

  describe('4. Two-Stage Attendance (First Session & Second Session) & Device Binding', () => {
    let p4StudentToken: string;

    it('should bind student device on login and reject login from a different device until reset', async () => {
      const login1 = await request(app)
        .post('/api/auth/login')
        .send({ username: '25EC045', password: 'Demo@123', deviceId: 'ANDROID-DEV-045-A' });

      expect(login1.status).toBe(200);
      expect(login1.body.user.boundDeviceId).toBe('ANDROID-DEV-045-A');
      p4StudentToken = login1.body.token;

      // Attempt login from another device
      const login2 = await request(app)
        .post('/api/auth/login')
        .send({ username: '25EC045', password: 'Demo@123', deviceId: 'ANDROID-DEV-045-B' });

      expect(login2.status).toBe(403);
      expect(login2.body.errorCode).toBe('DEVICE_MISMATCH');

      // Admin resets device binding
      const resetRes = await request(app)
        .post('/api/admin/students/25EC045/reset-device')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resetRes.status).toBe(200);

      // Now login from new device succeeds
      const login3 = await request(app)
        .post('/api/auth/login')
        .send({ username: '25EC045', password: 'Demo@123', deviceId: 'ANDROID-DEV-045-B' });
      expect(login3.status).toBe(200);
      p4StudentToken = login3.body.token;
    });

    it('should verify two-stage biometric attendance (First -> Second -> PRESENT)', async () => {
      // Activate Period 4 First Session window
      await request(app)
        .post('/api/attendance/manual/activate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ classId: 'class-ece-c', periodNumber: 4, durationMinutes: 5, sessionWindow: 'FIRST' });

      // Mark First Session
      const firstRes = await request(app)
        .post('/api/attendance/first-session')
        .set('Authorization', `Bearer ${p4StudentToken}`)
        .send({ period: 4, authenticationMethod: 'BIOMETRIC', deviceId: 'ANDROID-DEV-045-B' });

      expect(firstRes.status).toBe(200);
      expect(firstRes.body.data.firstSession).toBe('VERIFIED');
      expect(firstRes.body.data.secondSession).toBe('NOT_VERIFIED');
      expect(firstRes.body.data.finalStatus).toBe('FIRST_SESSION_VERIFIED');

      // Activate Period 4 Second Session window
      await request(app)
        .post('/api/attendance/manual/activate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ classId: 'class-ece-c', periodNumber: 4, durationMinutes: 5, sessionWindow: 'SECOND' });

      // Mark Second Session -> Final Status transitions to PRESENT!
      const secondRes = await request(app)
        .post('/api/attendance/second-session')
        .set('Authorization', `Bearer ${p4StudentToken}`)
        .send({ period: 4, authenticationMethod: 'BIOMETRIC', deviceId: 'ANDROID-DEV-045-B' });

      expect(secondRes.status).toBe(200);
      expect(secondRes.body.data.firstSession).toBe('VERIFIED');
      expect(secondRes.body.data.secondSession).toBe('VERIFIED');
      expect(secondRes.body.data.finalStatus).toBe('PRESENT');
    });

    it('should require a mandatory reason for manual attendance override and log to audit', async () => {
      // Missing reason should fail with 400
      const failRes = await request(app)
        .post('/api/attendance/manual/mark')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ studentId: '25EC046', periodNumber: 4, status: 'EXCUSED', reason: '' });
      expect(failRes.status).toBe(400);

      // With valid reason should succeed
      const okRes = await request(app)
        .post('/api/attendance/manual/mark')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          studentId: '25EC046',
          periodNumber: 4,
          status: 'EXCUSED',
          reason: 'Representing college in IEEE robotics symposium'
        });

      expect(okRes.status).toBe(200);
      expect(okRes.body.data.finalStatus).toBe('EXCUSED');
    });

    it('should import timetable CSV and return diff preview', async () => {
      const csvText = [
        'day,period,subject_code,teacher_id,room',
        'Monday,1,EC305,TEACHER005,ECE-302',
        'Tuesday,2,EC304,TEACHER004,ECE-302'
      ].join('\n');

      const importRes = await request(app)
        .post('/api/timetable/import')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ classId: 'class-ece-c', csvText, notes: 'CSV Import Test' });

      expect(importRes.status).toBe(200);
      expect(importRes.body.data.valid).toBe(true);
      expect(importRes.body.data.importedCount).toBe(2);
      expect(importRes.body.data.diff).toBeDefined();
    });
  });
});
