import request from 'supertest';
import { app } from '../src/index';
import { db } from '../src/database/db';
import { runSeed } from '../src/database/seed';

describe('16-Step End-to-End Demonstration Scenario', () => {
  let studentToken: string;
  let teacherToken: string;
  let tutorToken: string;
  let adminToken: string;
  let currentSessionId: string;

  beforeAll(() => {
    // Reset database to initial seed state
    runSeed();
  });

  // ----------------------------------------------------------------------
  // Phase 1: Student Biometric Attendance & Teacher Real-Time Roster
  // ----------------------------------------------------------------------

  test('Step 1: Student Login (25EC001 / 715526106119)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: '715526106119', password: 'Demo@123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user.role).toBe('STUDENT');
    expect(res.body.user.username).toBe('715526106119');
    expect(res.body.user.name).toBe('Ritika S');
    expect(res.body.token).toBeDefined();
    studentToken = res.body.token;
  });

  test('Step 2: View Current Active Class (Period 2)', async () => {
    const res = await request(app)
      .get('/api/attendance/session/current?classId=class-ece-c&period=2')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const session = res.body.data.session;
    expect(session.period_number).toBe(2);
    expect(session.status).toBe('ACTIVE');
    expect(res.body.data.counts.total).toBe(59);
    expect(res.body.data.counts.present).toBe(42); // Initial seeded count
    currentSessionId = session.id;
  });

  test('Step 3 & 4: Biometric Authentication Prompt & Mark Attendance', async () => {
    // Student passes biometric verification on device, sends confirmation
    const res = await request(app)
      .post('/api/attendance')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ period: 2, authenticationMethod: 'BIOMETRIC' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('PRESENT');
    expect(res.body.data.authenticationMethod).toBe('BIOMETRIC');
    expect(res.body.data.presentCount).toBe(43); // Atomically incremented 42 -> 43!
  });

  test('Step 5: Teacher Real-Time Counter Increment (42 -> 43)', async () => {
    // Authenticate teacher
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'TEACHER001', password: 'Demo@123' });
    teacherToken = loginRes.body.token;

    // Check teacher session stats
    const sessionRes = await request(app)
      .get('/api/attendance/session/current?classId=class-ece-c&period=2')
      .set('Authorization', `Bearer ${teacherToken}`);

    expect(sessionRes.status).toBe(200);
    expect(sessionRes.body.data.counts.present).toBe(43);
    expect(sessionRes.body.data.counts.percentage).toBe(73);
  });

  test('Step 6: Live Student Roster Inspection (715526106119 marked PRESENT)', async () => {
    const reportRes = await request(app)
      .get('/api/reports/daily?classId=class-ece-c')
      .set('Authorization', `Bearer ${teacherToken}`);

    expect(reportRes.status).toBe(200);
    // Directly check DB record for student 715526106119
    const record = db.prepare(`
      SELECT ar.*, s.student_id as roll_number
      FROM attendance_records ar
      JOIN students s ON s.id = ar.student_id
      WHERE s.student_id = '715526106119' AND ar.period = 2
    `).get() as any;

    expect(record).toBeDefined();
    expect(record.status).toBe('PRESENT');
    expect(record.authentication_method).toBe('BIOMETRIC');
  });

  // ----------------------------------------------------------------------
  // Phase 2: Teacher Session Controls (Pause / Resume)
  // ----------------------------------------------------------------------

  test('Step 7: Teacher Pauses the Session & Student Marking Disabled', async () => {
    const pauseRes = await request(app)
      .post('/api/attendance/pause')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ sessionId: currentSessionId });

    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data.session.status).toBe('PAUSED');

    // Attempting to mark attendance when paused must fail
    const anotherStudent = await request(app)
      .post('/api/auth/login')
      .send({ username: '715526106120', password: 'Demo@123' });

    const markRes = await request(app)
      .post('/api/attendance')
      .set('Authorization', `Bearer ${anotherStudent.body.token}`)
      .send({ period: 2, authenticationMethod: 'BIOMETRIC' });

    expect(markRes.status).toBe(400);
    expect(markRes.body.message).toContain('paused');
  });

  test('Step 8: Teacher Resumes the Session', async () => {
    const resumeRes = await request(app)
      .post('/api/attendance/resume')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ sessionId: currentSessionId });

    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.data.session.status).toBe('ACTIVE');
  });

  // ----------------------------------------------------------------------
  // Phase 3: Tutor Timetable Versioning & Immutability
  // ----------------------------------------------------------------------

  test('Step 9: Tutor Login & Timetable Manager Access', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'TUTOR001', password: 'Demo@123' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('TUTOR');
    tutorToken = loginRes.body.token;

    const ttRes = await request(app)
      .get('/api/timetable?classId=class-ece-c')
      .set('Authorization', `Bearer ${tutorToken}`);

    expect(ttRes.status).toBe(200);
    expect(ttRes.body.data.version.version_number).toBe(1);
  });

  test('Step 10: Tutor Edits Draft Timetable', async () => {
    const entries = [
      { day: 'Friday', period_number: 5, subject_id: 'sub-ec306', teacher_id: 't-002', room: 'VLSI-LAB' },
      { day: 'Friday', period_number: 6, subject_id: 'sub-ec306', teacher_id: 't-002', room: 'VLSI-LAB' }
    ];

    const draftRes = await request(app)
      .post('/api/timetable/draft')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ classId: 'class-ece-c', entries, notes: 'Friday VLSI Lab addition' });

    expect(draftRes.status).toBe(200);
    expect(draftRes.body.data.draft.status).toBe('DRAFT');
  });

  test('Step 11: Tutor Publishes Draft (Creating Version 2)', async () => {
    const pubRes = await request(app)
      .post('/api/timetable/publish')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ classId: 'class-ece-c' });

    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.version.version_number).toBe(2);
    expect(pubRes.body.data.version.status).toBe('PUBLISHED');
  });

  test('Step 12: Real-Time Version Update Notification (Active Version is 2)', async () => {
    const ttRes = await request(app)
      .get('/api/timetable?classId=class-ece-c')
      .set('Authorization', `Bearer ${studentToken}`);

    expect(ttRes.status).toBe(200);
    expect(ttRes.body.data.version.version_number).toBe(2);
  });

  test('Step 13: Verify Historical Attendance Immutability (Records retain Version 1)', async () => {
    const pastRecords = db.prepare(`
      SELECT DISTINCT timetable_version_id
      FROM attendance_records
      WHERE date < CURRENT_DATE
    `).all() as any[];

    expect(pastRecords.length).toBeGreaterThan(0);
    // Historical attendance strictly points to original Version 1 id
    expect(pastRecords[0].timetable_version_id).toBe('tv-v1-eccc');
  });

  test('Step 14: Tutor Restores Version 1 as New Version 3', async () => {
    const restoreRes = await request(app)
      .post('/api/timetable/restore/tv-v1-eccc')
      .set('Authorization', `Bearer ${tutorToken}`)
      .send({ classId: 'class-ece-c' });

    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.version.version_number).toBe(3);
    expect(restoreRes.body.data.version.status).toBe('PUBLISHED');

    // Confirm that Version 1 still exists unchanged in the database
    const v1 = db.prepare(`SELECT * FROM timetable_versions WHERE id = 'tv-v1-eccc'`).get() as any;
    expect(v1).toBeDefined();
    expect(v1.version_number).toBe(1);
  });

  // ----------------------------------------------------------------------
  // Phase 4: Hardware Monitoring & Audit Security
  // ----------------------------------------------------------------------

  test('Step 15: Admin Hardware ESP32 Monitor Inspection', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'ADMIN001', password: 'Demo@123' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('ADMIN');
    adminToken = loginRes.body.token;

    // ESP32 Health
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.device).toBe('ESP32');
    expect(healthRes.body.class).toBe('ECE-C');

    // ESP32 Device details from database
    const espDevice = db.prepare(`SELECT * FROM esp32_devices WHERE device_id = 'ESP32-ECEC-01'`).get() as any;
    expect(espDevice).toBeDefined();
    expect(espDevice.ip_address).toBe('192.168.4.1');
    expect(espDevice.status).toBe('ONLINE');
  });

  test('Step 16: Review Audit Trail (All Actions Recorded with IPs & Timestamps)', async () => {
    const auditRes = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(auditRes.status).toBe(200);
    expect(auditRes.body.count).toBeGreaterThan(0);

    const loggedActions = auditRes.body.data.map((l: any) => l.action);
    expect(loggedActions).toContain('LOGIN');
    expect(loggedActions).toContain('ATTENDANCE_MARKED');
    expect(loggedActions).toContain('ATTENDANCE_SESSION_PAUSED');
    expect(loggedActions).toContain('ATTENDANCE_SESSION_RESUMED');
    expect(loggedActions).toContain('TIMETABLE_PUBLISHED');
    expect(loggedActions).toContain('TIMETABLE_RESTORED');

    // Check IP addresses and timestamps are recorded
    const sampleLog = auditRes.body.data[0];
    expect(sampleLog.ip_address).toBeDefined();
    expect(sampleLog.created_at).toBeDefined();
  });
});
