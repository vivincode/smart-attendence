import { db } from '../database/db';

export function getTodayDateString(): string {
  // Returns YYYY-MM-DD in local time
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentTimeString(): string {
  // Returns HH:MM (24-hour)
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getCurrentDayOfWeek(): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayIndex = new Date().getDay();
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

export function getAllPeriods(): PeriodDefinition[] {
  return db.prepare('SELECT * FROM period_definitions ORDER BY period_number ASC').all() as PeriodDefinition[];
}

export function getCurrentPeriod(): PeriodDefinition | null {
  const periods = getAllPeriods();
  const currentTime = getCurrentTimeString();

  // Find period that spans current time
  for (const p of periods) {
    if (currentTime >= p.start_time && currentTime <= p.end_time) {
      return p;
    }
  }

  // Fallback for demo: default to Period 2 if outside normal hours so demo flows seamlessly
  const period2 = periods.find(p => p.period_number === 2);
  return period2 || periods[0] || null;
}
