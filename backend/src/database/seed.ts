import bcrypt from 'bcryptjs';
import { db, initDatabase } from './db';
import crypto from 'crypto';
import { getTodayDateString } from '../utils/date';
const uuidv4 = () => crypto.randomUUID();

export function runSeed() {
  console.log('Seeding Smart Attendance System database...');
  initDatabase();

  const passwordHash = bcrypt.hashSync('Demo@123', 10);

  const insertUser = db.prepare(`
    INSERT OR REPLACE INTO users (id, username, password_hash, role, name, email, is_active)
    VALUES (@id, @username, @password_hash, @role, @name, @email, @is_active)
  `);

  const insertStudent = db.prepare(`
    INSERT OR REPLACE INTO students (id, user_id, student_id, class_id, roll_number, biometric_enabled)
    VALUES (@id, @user_id, @student_id, @class_id, @roll_number, @biometric_enabled)
  `);

  const insertTeacher = db.prepare(`
    INSERT OR REPLACE INTO teachers (id, user_id, teacher_id, department, designation)
    VALUES (@id, @user_id, @teacher_id, @department, @designation)
  `);

  const insertTutor = db.prepare(`
    INSERT OR REPLACE INTO tutors (id, user_id, tutor_id, class_id)
    VALUES (@id, @user_id, @tutor_id, @class_id)
  `);

  const insertAdmin = db.prepare(`
    INSERT OR REPLACE INTO admins (id, user_id, admin_id)
    VALUES (@id, @user_id, @admin_id)
  `);

  const insertClass = db.prepare(`
    INSERT OR REPLACE INTO classes (id, name, section, department, semester, academic_year)
    VALUES (@id, @name, @section, @department, @semester, @academic_year)
  `);

  const insertSubject = db.prepare(`
    INSERT OR REPLACE INTO subjects (id, code, name, department, semester, credits)
    VALUES (@id, @code, @name, @department, @semester, @credits)
  `);

  const insertPeriod = db.prepare(`
    INSERT OR REPLACE INTO period_definitions (id, period_number, name, start_time, end_time, is_break, is_lunch)
    VALUES (@id, @period_number, @name, @start_time, @end_time, @is_break, @is_lunch)
  `);

  const insertDevice = db.prepare(`
    INSERT OR REPLACE INTO esp32_devices (id, device_name, device_id, ip_address, mac_address, firmware_version, classroom, status, last_heartbeat, last_sync)
    VALUES (@id, @device_name, @device_id, @ip_address, @mac_address, @firmware_version, @classroom, @status, @last_heartbeat, @last_sync)
  `);

  const insertSetting = db.prepare(`
    INSERT OR REPLACE INTO system_settings (id, setting_key, setting_value, description)
    VALUES (@id, @setting_key, @setting_value, @description)
  `);

  const seedTransaction = db.transaction(() => {
    // Clean all tables in reverse dependency order for idempotent re-seeding
    db.prepare('DELETE FROM attendance_challenges').run();
    db.prepare('DELETE FROM device_bindings').run();
    db.prepare('DELETE FROM attendance_records').run();
    db.prepare('DELETE FROM attendance_sessions').run();
    db.prepare('DELETE FROM timetable_entries').run();
    db.prepare('DELETE FROM timetable_versions').run();
    db.prepare('DELETE FROM students').run();
    db.prepare('DELETE FROM teachers').run();
    db.prepare('DELETE FROM tutors').run();
    db.prepare('DELETE FROM admins').run();
    db.prepare('DELETE FROM classes').run();
    db.prepare('DELETE FROM subjects').run();
    db.prepare('DELETE FROM period_definitions').run();
    db.prepare('DELETE FROM users').run();
    db.prepare('DELETE FROM esp32_devices').run();
    db.prepare('DELETE FROM system_settings').run();
    db.prepare('DELETE FROM audit_logs').run();

    // 1. Class ECE-C
    const classId = 'class-ece-c';
    insertClass.run({
      id: classId,
      name: 'ECE-C',
      section: 'C',
      department: 'Electronics and Communication Engineering',
      semester: 5,
      academic_year: '2026-2027'
    });

    // 2. Periods (Configurable, with morning break and lunch)
    const periods = [
      { id: 'p1', period_number: 1, name: 'Period 1', start_time: '08:30', end_time: '09:20', is_break: 0, is_lunch: 0 },
      { id: 'p2', period_number: 2, name: 'Period 2', start_time: '09:20', end_time: '10:10', is_break: 0, is_lunch: 0 },
      { id: 'p3', period_number: 3, name: 'Period 3', start_time: '10:10', end_time: '11:00', is_break: 0, is_lunch: 0 },
      { id: 'pb1', period_number: 91, name: 'Morning Break', start_time: '11:00', end_time: '11:15', is_break: 1, is_lunch: 0 },
      { id: 'p4', period_number: 4, name: 'Period 4', start_time: '11:15', end_time: '12:05', is_break: 0, is_lunch: 0 },
      { id: 'p5', period_number: 5, name: 'Period 5', start_time: '12:05', end_time: '12:55', is_break: 0, is_lunch: 0 },
      { id: 'pl', period_number: 92, name: 'Lunch Break', start_time: '12:55', end_time: '14:00', is_break: 0, is_lunch: 1 },
      { id: 'p6', period_number: 6, name: 'Period 6', start_time: '14:00', end_time: '14:50', is_break: 0, is_lunch: 0 },
      { id: 'p7', period_number: 7, name: 'Period 7', start_time: '14:50', end_time: '15:40', is_break: 0, is_lunch: 0 },
      { id: 'pb2', period_number: 93, name: 'Evening Break', start_time: '15:40', end_time: '15:55', is_break: 1, is_lunch: 0 },
      { id: 'p8', period_number: 8, name: 'Period 8', start_time: '15:55', end_time: '16:45', is_break: 0, is_lunch: 0 },
    ];
    for (const p of periods) {
      insertPeriod.run(p);
    }

    // 3. Subjects
    const subjects = [
      { id: 'sub-ec301', code: 'EC301', name: 'Digital Signal Processing', department: 'ECE', semester: 5, credits: 4 },
      { id: 'sub-ec302', code: 'EC302', name: 'Microcontrollers & Embedded Systems', department: 'ECE', semester: 5, credits: 4 },
      { id: 'sub-ec303', code: 'EC303', name: 'VLSI Design', department: 'ECE', semester: 5, credits: 4 },
      { id: 'sub-ec304', code: 'EC304', name: 'Electromagnetic Fields & Waves', department: 'ECE', semester: 5, credits: 3 },
      { id: 'sub-ec305', code: 'EC305', name: 'Communication Networks', department: 'ECE', semester: 5, credits: 4 },
      { id: 'sub-ec306', code: 'EC306', name: 'Control Engineering', department: 'ECE', semester: 5, credits: 3 },
    ];
    for (const s of subjects) {
      insertSubject.run(s);
    }

    // 4. Admin Account (ADMIN001 / Demo@123)
    const adminUserId = 'usr-admin-001';
    insertUser.run({
      id: adminUserId,
      username: 'ADMIN001',
      password_hash: passwordHash,
      role: 'ADMIN',
      name: 'System Administrator',
      email: 'admin@college.edu',
      is_active: 1
    });
    insertAdmin.run({
      id: 'adm-001',
      user_id: adminUserId,
      admin_id: 'ADMIN001'
    });

    // 5. Tutor Account (TUTOR001 / Demo@123)
    const tutorUserId = 'usr-tutor-001';
    insertUser.run({
      id: tutorUserId,
      username: 'TUTOR001',
      password_hash: passwordHash,
      role: 'TUTOR',
      name: 'Dr. K. S. Ramanujam',
      email: 'ramanujam.tutor@college.edu',
      is_active: 1
    });
    insertTutor.run({
      id: 'tut-001',
      user_id: tutorUserId,
      tutor_id: 'TUTOR001',
      class_id: classId
    });

    // 6. Teachers (TEACHER001 demo + faculty)
    const teachers = [
      { id: 't-001', uid: 'usr-tea-001', tid: 'TEACHER001', name: 'Prof. S. Meenakshi', email: 'meenakshi@college.edu', dept: 'ECE', desig: 'Associate Professor' },
      { id: 't-002', uid: 'usr-tea-002', tid: 'TEACHER002', name: 'Prof. V. Karthik', email: 'karthik@college.edu', dept: 'ECE', desig: 'Assistant Professor' },
      { id: 't-003', uid: 'usr-tea-003', tid: 'TEACHER003', name: 'Dr. Ananya Sen', email: 'ananya.sen@college.edu', dept: 'ECE', desig: 'Professor' },
      { id: 't-004', uid: 'usr-tea-004', tid: 'TEACHER004', name: 'Prof. Rajesh Gupta', email: 'rajesh.gupta@college.edu', dept: 'ECE', desig: 'Assistant Professor' },
      { id: 't-005', uid: 'usr-tea-005', tid: 'TEACHER005', name: 'Dr. Sunita Rao', email: 'sunita.rao@college.edu', dept: 'ECE', desig: 'Associate Professor' },
      { id: 't-006', uid: 'usr-tea-006', tid: 'TEACHER006', name: 'Prof. P. Venkatesh', email: 'venkatesh@college.edu', dept: 'ECE', desig: 'Assistant Professor' },
    ];
    for (const t of teachers) {
      insertUser.run({
        id: t.uid,
        username: t.tid,
        password_hash: passwordHash,
        role: 'TEACHER',
        name: t.name,
        email: t.email,
        is_active: 1
      });
      insertTeacher.run({
        id: t.id,
        user_id: t.uid,
        teacher_id: t.tid,
        department: t.dept,
        designation: t.desig
      });
    }

    // 7. 59 Students (715526106119 to 715526106177 / 25EC001 to 25EC059)
    const studentNames = [
      'Ritika S', 'Rohan Kumar K V', 'Rohith Kumar Kannan', 'RUBASRI R', 'Rumaana M',
      'Sam Dhinakaran K', 'Samritha B', 'SANJAY J', 'Sanjay Pranav N R', 'Sanjaykarthikeya S',
      'Sanjaysrinivas K', 'SANJIT KARTHIKEYA C', 'Santhosh V S', 'Sarathi V', 'Sarvesh R N',
      'SASHVANTH R L', 'SASMITHA V', 'Selvaragavan S', 'SHAASHINEE S', 'Sharujan V',
      'Shashank P', 'Shreya Vijai', 'Siddharth S', 'Sivaranjani U', 'Someswar R',
      'SREEMITHA V U', 'SRI HARI D', 'SRINITHISH D', 'SRIDANYA P', 'SRISTHIKA L',
      'Sujan P', 'Sukhesh M', 'Suriya V S', 'Suruthika R', 'Susinilavan R',
      'Swetha K', 'Swetha T G R', 'Tarun S S', 'Thamarai Selvan I', 'Tharun Kumar P',
      'Tharun Sivakumar Mohanasundari', 'Tharunadhithya V', 'Thivyavarshini c', 'Trisha K', 'VARSHANA SREE G',
      'VEDHA VIKASHINI D', 'Vetrivel T', 'VIGNESH ATHITHYAN M', 'Vignesh Saravanan Kalaimani', 'Vijayanishanth D',
      'Vikas karthik S', 'VIKASH P P', 'Vinoth Balaji Sasikumar', 'Vishnucharan P', 'Vivin M',
      'Vivin T', 'YADHUNANDHAN C A M', 'Yashwanth Karthikeyan', 'YOGAMALENI R'
    ];

    const studentMap: Array<{ id: string; student_id: string; name: string }> = [];

    for (let i = 1; i <= 59; i++) {
      const codeNum = i.toString().padStart(3, '0');
      const regNo = `715526106${(118 + i).toString().padStart(3, '0')}`;
      const studentCode = regNo;
      const aliasCode = `25EC${codeNum}`;
      const name = studentNames[i - 1] || `ECE Student ${i}`;
      const email = `${aliasCode.toLowerCase()}@college.edu`;
      const uid = `usr-stu-${codeNum}`;
      const sid = `stu-${codeNum}`;

      insertUser.run({
        id: uid,
        username: studentCode,
        password_hash: passwordHash,
        role: 'STUDENT',
        name,
        email,
        is_active: 1
      });

      insertStudent.run({
        id: sid,
        user_id: uid,
        student_id: studentCode,
        class_id: classId,
        roll_number: i,
        biometric_enabled: 1
      });

      studentMap.push({ id: sid, student_id: studentCode, name });
    }

    // 8. Timetable Version 1 (PUBLISHED)
    const tv1Id = 'tv-v1-eccc';
    db.prepare(`
      INSERT OR REPLACE INTO timetable_versions (id, class_id, version_number, status, created_by, published_at, notes)
      VALUES (?, ?, ?, ?, ?, datetime('now', '-7 days'), ?)
    `).run(tv1Id, classId, 1, 'PUBLISHED', tutorUserId, 'Initial Semester 5 Timetable');

    const insertEntry = db.prepare(`
      INSERT OR REPLACE INTO timetable_entries (id, timetable_version_id, day, period_number, subject_id, teacher_id, class_id, room, status)
      VALUES (@id, @timetable_version_id, @day, @period_number, @subject_id, @teacher_id, @class_id, @room, 'ACTIVE')
    `);

    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    const sampleSchedule = [
      { period: 1, sub: 'sub-ec301', tea: 't-001', room: 'ECE-302' }, // DSP
      { period: 2, sub: 'sub-ec302', tea: 't-002', room: 'ECE-302' }, // Microcontrollers
      { period: 3, sub: 'sub-ec303', tea: 't-003', room: 'ECE-302' }, // VLSI
      { period: 4, sub: 'sub-ec304', tea: 't-004', room: 'ECE-302' }, // EM Fields
      { period: 5, sub: 'sub-ec305', tea: 't-005', room: 'ECE-302' }, // Networks
      { period: 6, sub: 'sub-ec306', tea: 't-006', room: 'ECE-302' }, // Control
      { period: 7, sub: 'sub-ec301', tea: 't-001', room: 'ECE-302' }, // DSP Lab/Rev
      { period: 8, sub: 'sub-ec302', tea: 't-002', room: 'ECE-302' }, // Embedded Lab
    ];

    for (const day of days) {
      for (const item of sampleSchedule) {
        insertEntry.run({
          id: `te-${day.toLowerCase()}-p${item.period}-v1`,
          timetable_version_id: tv1Id,
          day,
          period_number: item.period,
          subject_id: item.sub,
          teacher_id: item.tea,
          class_id: classId,
          room: item.room
        });
      }
    }

    // 9. ESP32 Gateway Device
    insertDevice.run({
      id: 'esp32-01',
      device_name: 'ESP32 Classroom Gateway',
      device_id: 'ESP32-ECEC-01',
      ip_address: '192.168.4.1',
      mac_address: '24:0A:C4:B8:12:F0',
      firmware_version: '1.2.0',
      classroom: 'ECE-C',
      status: 'ONLINE',
      last_heartbeat: new Date().toISOString(),
      last_sync: new Date().toISOString()
    });

    // 10. System Settings
    insertSetting.run({
      id: 'set-01',
      setting_key: 'CLASSROOM_WIFI_SSID',
      setting_value: 'ECE_CLASSROOM_WIFI',
      description: 'Primary classroom local WiFi router SSID'
    });
    insertSetting.run({
      id: 'set-02',
      setting_key: 'ATTENDANCE_WINDOW_MINUTES',
      setting_value: '5',
      description: 'Allowed 5-minute window for first/second session attendance marking'
    });
    insertSetting.run({
      id: 'set-03',
      setting_key: 'COLLEGE_NAME',
      setting_value: 'National Institute of Engineering and Technology',
      description: 'Institution banner header'
    });
    insertSetting.run({
      id: 'set-04',
      setting_key: 'MIN_ATTENDANCE_THRESHOLD',
      setting_value: '75',
      description: 'Minimum required attendance percentage threshold'
    });
    insertSetting.run({
      id: 'set-05',
      setting_key: 'DEMO_MODE_ENABLED',
      setting_value: 'false',
      description: 'Accelerated simulation mode (1 real min = 10 simulated mins)'
    });

    // 11. Today's ACTIVE Attendance Session
    // Class: ECE-C, Period: 2, Subject: EC302 Microcontrollers, Teacher: TEACHER001/t-001
    const today = getTodayDateString();
    const sessionId = `session-today-${classId}-p2`;

    db.prepare(`
      INSERT OR REPLACE INTO attendance_sessions (id, class_id, subject_id, teacher_id, date, period_number, timetable_version_id, status, started_at, active_window)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', datetime('now', '-10 minutes'), 'BOTH')
    `).run(sessionId, classId, 'sub-ec301', 't-001', today, 2, tv1Id);

    // 12. Seed Live Attendance: 42 Students Marked PRESENT!
    // Students 25EC002 to 25EC043 are marked present (42 students).
    // Student 25EC001 is NOT yet marked (so demo student 25EC001 can mark attendance -> Present increments 42 to 43!)
    const insertRecord = db.prepare(`
      INSERT OR REPLACE INTO attendance_records (
        id, student_id, class_id, subject_id, teacher_id, date, period, timestamp,
        status, authentication_method, first_session, second_session,
        timestamp_first, timestamp_second, final_status,
        timetable_version_id, attendance_session_id
      )
      VALUES (
        @id, @student_id, @class_id, @subject_id, @teacher_id, @date, @period, @timestamp,
        @status, @authentication_method, @first_session, @second_session,
        @timestamp_first, @timestamp_second, @final_status,
        @timetable_version_id, @attendance_session_id
      )
    `);

    for (let i = 2; i <= 43; i++) {
      const stu = studentMap[i - 1];
      const ts = new Date(Date.now() - (44 - i) * 12000).toISOString();
      insertRecord.run({
        id: `att-today-p2-${stu.student_id}`,
        student_id: stu.id,
        class_id: classId,
        subject_id: 'sub-ec301',
        teacher_id: 't-001',
        date: today,
        period: 2,
        timestamp: ts,
        status: 'PRESENT',
        authentication_method: 'BIOMETRIC',
        first_session: 'VERIFIED',
        second_session: 'VERIFIED',
        timestamp_first: ts,
        timestamp_second: ts,
        final_status: 'PRESENT',
        timetable_version_id: tv1Id,
        attendance_session_id: sessionId
      });
    }

    // 13. Historical Attendance for past 3 days so reports & analytics have realistic percentages
    const pastDays = [1, 2, 3];
    for (const daysAgo of pastDays) {
      const pastDateObj = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
      const pastDate = pastDateObj.toISOString().split('T')[0];
      const pastSessionId = `session-past-${pastDate}-p1`;

      db.prepare(`
        INSERT OR REPLACE INTO attendance_sessions (id, class_id, subject_id, teacher_id, date, period_number, timetable_version_id, status, started_at, closed_at, active_window)
        VALUES (?, ?, ?, ?, ?, 1, ?, 'CLOSED', datetime('now', '-${daysAgo} days'), datetime('now', '-${daysAgo} days', '+50 minutes'), 'BOTH')
      `).run(pastSessionId, classId, 'sub-ec301', 't-001', pastDate, tv1Id);

      for (let i = 1; i <= 58; i++) {
        const stu = studentMap[i - 1];
        // 90% attendance rate for realism (absent if roll % 9 === 0)
        const isPresent = i % 9 !== 0;
        const ts1 = new Date(pastDateObj.getTime() + 1000 * 60 * 2).toISOString();
        const ts2 = new Date(pastDateObj.getTime() + 1000 * 60 * 46).toISOString();
        insertRecord.run({
          id: `att-${pastDate}-p1-${stu.student_id}`,
          student_id: stu.id,
          class_id: classId,
          subject_id: 'sub-ec301',
          teacher_id: 't-001',
          date: pastDate,
          period: 1,
          timestamp: ts2,
          status: isPresent ? 'PRESENT' : 'ABSENT',
          authentication_method: 'BIOMETRIC',
          first_session: isPresent ? 'VERIFIED' : 'NOT_VERIFIED',
          second_session: isPresent ? 'VERIFIED' : 'NOT_VERIFIED',
          timestamp_first: isPresent ? ts1 : null,
          timestamp_second: isPresent ? ts2 : null,
          final_status: isPresent ? 'PRESENT' : 'ABSENT',
          timetable_version_id: tv1Id,
          attendance_session_id: pastSessionId
        });
      }
    }

    // 14. Audit Log initial entry
    db.prepare(`
      INSERT INTO audit_logs (id, user_id, role, action, description, ip_address, device_info)
      VALUES (?, ?, 'SYSTEM', 'SYSTEM_INITIALIZATION', 'Database seeded with 59 students and initial timetable version 1', '127.0.0.1', 'Local Server')
    `).run(uuidv4(), adminUserId);
  });

  seedTransaction();
  console.log('Database seeded successfully with 59 students, demo accounts, timetable v1, and active session!');
}

// If executed directly
if (require.main === module) {
  runSeed();
}
