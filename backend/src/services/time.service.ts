import { db } from '../database/db';
import { broadcastWS } from '../websocket/ws.server';
import { AuditService } from './audit.service';
import crypto from 'crypto';

const uuidv4 = () => crypto.randomUUID();

export interface AuthoritativeTimeResponse {
  date: string;
  time: string;
  timestamp: number;
  timezone: string;
  source: string;
  isSynchronized: boolean;
}

export class TimeService {
  private static offsetMs: number = 0;
  private static isSynchronized: boolean = false;
  private static timezone: string = 'Asia/Kolkata';

  /**
   * Returns authoritative classroom time taking any synchronized offset into account.
   */
  static getAuthoritativeTime(): AuthoritativeTimeResponse {
    const now = new Date(Date.now() + this.offsetMs);
    const date = this.formatDate(now);
    const time = this.formatTime(now);

    return {
      date,
      time,
      timestamp: now.getTime(),
      timezone: this.timezone,
      source: 'classroom',
      isSynchronized: this.isSynchronized
    };
  }

  /**
   * Returns today's date in YYYY-MM-DD according to authoritative classroom time.
   */
  static getTodayDate(): string {
    const now = new Date(Date.now() + this.offsetMs);
    return this.formatDate(now);
  }

  /**
   * Returns current time in HH:MM:SS according to authoritative classroom time.
   */
  static getCurrentTime(): string {
    const now = new Date(Date.now() + this.offsetMs);
    return this.formatTime(now);
  }

  /**
   * Returns current timestamp in ms according to authoritative classroom time.
   */
  static getCurrentTimestamp(): number {
    return Date.now() + this.offsetMs;
  }

  /**
   * Synchronizes authoritative classroom time from Admin, Mobile, or ESP32.
   */
  static syncTime(params: {
    date?: string;
    time?: string;
    timestamp?: number;
    source?: string;
    userId?: string;
  }): AuthoritativeTimeResponse {
    let targetTimeMs: number;

    if (params.timestamp && typeof params.timestamp === 'number') {
      targetTimeMs = params.timestamp;
    } else if (params.date || params.time) {
      const currentDate = params.date || this.getTodayDate();
      const currentTime = params.time || this.getCurrentTime();
      const targetDate = new Date(`${currentDate}T${currentTime}`);
      targetTimeMs = isNaN(targetDate.getTime()) ? Date.now() : targetDate.getTime();
    } else {
      targetTimeMs = Date.now();
    }

    const previousTimeMs = Date.now() + this.offsetMs;
    const driftMs = targetTimeMs - previousTimeMs;

    // Apply offset
    this.offsetMs = targetTimeMs - Date.now();
    this.isSynchronized = true;

    const authTime = this.getAuthoritativeTime();

    // Persist to sync history
    try {
      db.prepare(`
        INSERT INTO system_time_sync (id, source, synchronized_at, classroom_timestamp, drift_ms, is_authoritative)
        VALUES (?, ?, datetime('now'), ?, ?, 1)
      `).run(uuidv4(), params.source || 'classroom', authTime.timestamp, driftMs);

      // Audit log
      AuditService.log({
        userId: params.userId || 'system',
        role: 'ADMIN',
        action: 'TIME_SYNCHRONIZED',
        description: `Authoritative classroom time synchronized to ${authTime.date} ${authTime.time} (Drift: ${driftMs}ms, Source: ${params.source || 'classroom'})`
      });
    } catch (err) {
      console.error('Failed to log time sync in db:', err);
    }

    // Broadcast live WebSocket event to connected mobile devices and web admin portals!
    broadcastWS('TIME_UPDATED', {
      date: authTime.date,
      time: authTime.time,
      timestamp: authTime.timestamp,
      timezone: this.timezone,
      source: authTime.source,
      isSynchronized: true
    });

    return authTime;
  }

  private static formatDate(d: Date): string {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private static formatTime(d: Date): string {
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  }
}
