import { db } from '../database/db';
import { TimeService } from '../services/time.service';

export function getTodayDateString(): string {
  // Returns YYYY-MM-DD in authoritative classroom time
  return TimeService.getTodayDate();
}

export function getCurrentTimeString(): string {
  // Returns HH:MM (24-hour) in authoritative classroom time
  const now = new Date(TimeService.getCurrentTimestamp());
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getCurrentDayOfWeek(): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayIndex = new Date(TimeService.getCurrentTimestamp()).getDay();
  return days[dayIndex];
}

export interface PeriodDefinition {
  id: string;
  period_number: number;
  name: string;
  start_time: string;
  end_time: string;
  is_break: number;
  is_lunch: number;
}

export function timeToMinutes(hhmm: string): number {
  const parts = (hhmm || '00:00').split(':').map(Number);
  return (parts[0] || 0) * 60 + (parts[1] || 0);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function getAllPeriods(): PeriodDefinition[] {
  return db.prepare('SELECT * FROM period_definitions ORDER BY start_time ASC').all() as PeriodDefinition[];
}

export function getCurrentPeriod(): PeriodDefinition | null {
  const periods = getAllPeriods();
  const currentTime = getCurrentTimeString();

  // 1. Find period that spans current time
  for (const p of periods) {
    if (currentTime >= p.start_time && currentTime <= p.end_time) {
      return p;
    }
  }

  // 2. Check if there is an active session today in the DB (e.g. admin temporary activation or active period)
  const today = getTodayDateString();
  const activeSession = db.prepare(`
    SELECT period_number FROM attendance_sessions
    WHERE date = ? AND status = 'ACTIVE'
    ORDER BY started_at DESC LIMIT 1
  `).get(today) as any;

  if (activeSession) {
    const activeP = periods.find(p => p.period_number === activeSession.period_number);
    if (activeP) return activeP;
  }

  // 3. Find next upcoming period today
  const nextP = periods.find(p => p.start_time > currentTime && p.is_break === 0 && p.is_lunch === 0);
  if (nextP) return nextP;

  const period2 = periods.find(p => p.period_number === 2);
  return period2 || periods[0] || null;
}

export function computeDynamicPeriodContext(classId = 'class-ece-c') {
  const periods = getAllPeriods();
  const currentTime = getCurrentTimeString();
  const currentMins = timeToMinutes(currentTime);
  const today = getTodayDateString();
  const dayOfWeek = getCurrentDayOfWeek();
  const effectiveDay = ['Saturday', 'Sunday'].includes(dayOfWeek) ? 'Monday' : dayOfWeek;

  // Find exact period matching current time
  let matchedPeriod: PeriodDefinition | null = null;
  for (const p of periods) {
    const startM = timeToMinutes(p.start_time);
    const endM = timeToMinutes(p.end_time);
    if (currentMins >= startM && currentMins <= endM) {
      matchedPeriod = p;
      break;
    }
  }

  // Check if there is an active manual override session
  const activeOverrideSession = db.prepare(`
    SELECT * FROM attendance_sessions
    WHERE class_id = ? AND date = ? AND status = 'ACTIVE'
    ORDER BY is_manual_override DESC, started_at DESC LIMIT 1
  `).get(classId, today) as any;

  if (!matchedPeriod && activeOverrideSession) {
    matchedPeriod = periods.find(p => p.period_number === activeOverrideSession.period_number) || null;
  }

  const period = matchedPeriod || getCurrentPeriod();
  const nextPeriod = periods.find(p => timeToMinutes(p.start_time) > (period ? timeToMinutes(period.start_time) : currentMins) && p.is_break === 0 && p.is_lunch === 0) || null;

  const windowSetting = db.prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'ATTENDANCE_WINDOW_MINUTES'").get() as any;
  const windowMinutes = Math.min(10, Math.max(1, parseInt(windowSetting?.setting_value || '5', 10) || 5));

  let firstWindowStart = period?.start_time || '09:20';
  let firstWindowEnd = period ? minutesToTime(timeToMinutes(period.start_time) + windowMinutes) : '09:25';
  let secondWindowStart = period ? minutesToTime(timeToMinutes(period.end_time) - windowMinutes) : '10:05';
  let secondWindowEnd = period?.end_time || '10:10';

  let activeWindow: 'FIRST' | 'SECOND' | 'CLOSED' | 'BREAK' | 'LUNCH' = 'CLOSED';
  if (period?.is_break) {
    activeWindow = 'BREAK';
  } else if (period?.is_lunch) {
    activeWindow = 'LUNCH';
  } else if (period) {
    const startM = timeToMinutes(period.start_time);
    const endM = timeToMinutes(period.end_time);
    if (currentMins >= startM && currentMins <= startM + windowMinutes) {
      activeWindow = 'FIRST';
    } else if (currentMins >= endM - windowMinutes && currentMins <= endM) {
      activeWindow = 'SECOND';
    }
  }

  // Lookup scheduled subject & teacher from published timetable
  let scheduled: any = null;
  if (period && !period.is_break && !period.is_lunch) {
    scheduled = db.prepare(`
      SELECT te.*, s.name as subject_name, s.code as subject_code,
             u.name as teacher_name, t.teacher_id as teacher_code, t.id as teacher_row_id
      FROM timetable_entries te
      JOIN timetable_versions tv ON te.timetable_version_id = tv.id
      JOIN subjects s ON te.subject_id = s.id
      JOIN teachers t ON te.teacher_id = t.id
      JOIN users u ON t.user_id = u.id
      WHERE te.class_id = ? AND te.period_number = ? AND te.day = ? AND tv.status = 'PUBLISHED'
      LIMIT 1
    `).get(classId, period.period_number, effectiveDay) as any;

    if (!scheduled) {
      scheduled = db.prepare(`
        SELECT te.*, s.name as subject_name, s.code as subject_code,
               u.name as teacher_name, t.teacher_id as teacher_code, t.id as teacher_row_id
        FROM timetable_entries te
        JOIN timetable_versions tv ON te.timetable_version_id = tv.id
        JOIN subjects s ON te.subject_id = s.id
        JOIN teachers t ON te.teacher_id = t.id
        JOIN users u ON t.user_id = u.id
        WHERE te.class_id = ? AND te.period_number = ? AND tv.status = 'PUBLISHED'
        LIMIT 1
      `).get(classId, period.period_number) as any;
    }
  }

  let nextScheduled: any = null;
  if (nextPeriod) {
    nextScheduled = db.prepare(`
      SELECT te.*, s.name as subject_name, s.code as subject_code, u.name as teacher_name
      FROM timetable_entries te
      JOIN timetable_versions tv ON te.timetable_version_id = tv.id
      JOIN subjects s ON te.subject_id = s.id
      JOIN teachers t ON te.teacher_id = t.id
      JOIN users u ON t.user_id = u.id
      WHERE te.class_id = ? AND te.period_number = ? AND te.day = ? AND tv.status = 'PUBLISHED'
      LIMIT 1
    `).get(classId, nextPeriod.period_number, effectiveDay) as any;
  }

  return {
    period,
    nextPeriod,
    scheduled,
    nextScheduled,
    windowMinutes,
    firstWindow: `${firstWindowStart} - ${firstWindowEnd}`,
    secondWindow: `${secondWindowStart} - ${secondWindowEnd}`,
    activeWindow,
    dayOfWeek: effectiveDay
  };
}
