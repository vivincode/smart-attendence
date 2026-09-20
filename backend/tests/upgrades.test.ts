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
          authenticationMethod: 'FACE_VERIFICATION'
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('PRESENT');
      expect(res.body.data.mode).toBe('Manual Override');
      expect(res.body.data.authenticationMethod).toBe('FACE_VERIFICATION');
    });

    it('should reject duplicate attendance marking for student in same session', async () => {
      const res = await request(app)
        .post('/api/attendance')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          period: 3,
          authenticationMethod: 'FACE_VERIFICATION'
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

    it('should export filtered attendance records as CSV with attachment header', async () => {
      const res = await request(app)
        .get('/api/reports/export/csv?classId=class-ece-c&status=PRESENT');

      expect(res.status).toBe(200);
      expect(res.header['content-type']).toContain('text/csv');
      expect(res.header['content-disposition']).toContain('attachment');
      expect(res.text).toContain('Date,Period,Student ID,Name');
    });
  });
});
