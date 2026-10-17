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
  demoMode?: boolean;
  simulationSpeed?: number;
}

export class TimeService {
  private static offsetMs: number = 0;
  private static isSynchronized: boolean = false;
  private static timezone: string = 'Asia/Kolkata';
  private static demoMode: boolean = false;
  private static simulationSpeed: number = 10; // 1 real min = 10 simulated mins
  private static demoAnchorRealMs: number = Date.now();
  private static demoAnchorSimMs: number = Date.now();

  /**
   * Returns current timestamp in ms according to authoritative classroom time
   * (including 10x Demo Mode simulation speed when active).
   */
  static getCurrentTimestamp(): number {
    if (this.demoMode) {
      const elapsedReal = Date.now() - this.demoAnchorRealMs;
      return this.demoAnchorSimMs + elapsedReal * this.simulationSpeed;
    }
    return Date.now() + this.offsetMs;
  }

  /**
   * Returns authoritative classroom time taking any synchronized offset or demo mode into account.
   */
  static getAuthoritativeTime(): AuthoritativeTimeResponse {
    const ts = this.getCurrentTimestamp();
    const now = new Date(ts);
    const date = this.formatDate(now);
    const time = this.formatTime(now);

    return {
      date,
      time,
      timestamp: now.getTime(),
      timezone: this.timezone,
      source: this.demoMode ? 'classroom-demo' : 'classroom',
      isSynchronized: this.isSynchronized,
      demoMode: this.demoMode,
      simulationSpeed: this.demoMode ? this.simulationSpeed : 1
    };
  }

  /**
   * Returns today's date in YYYY-MM-DD according to authoritative classroom time.
   */
  static getTodayDate(): string {
    const now = new Date(this.getCurrentTimestamp());
    return this.formatDate(now);
  }

  /**
   * Returns current time in HH:MM:SS according to authoritative classroom time.
   */
  static getCurrentTime(): string {
    const now = new Date(this.getCurrentTimestamp());
    return this.formatTime(now);
  }

  /**
   * Toggles Demo Mode (1 real min = 10 simulated mins)
   */
  static setDemoMode(params: {
    enabled: boolean;
    speed?: number;
    startTime?: string; // optional HH:MM or HH:MM:SS
    userId?: string;
  }): AuthoritativeTimeResponse {
    const currentSimTs = this.getCurrentTimestamp();
    this.demoMode = Boolean(params.enabled);
    if (params.speed && params.speed >= 1) {
      this.simulationSpeed = params.speed;
    } else {
      this.simulationSpeed = 10;
    }

    this.demoAnchorRealMs = Date.now();
    if (params.startTime) {
      const todayStr = this.formatDate(new Date(currentSimTs));
      const normTime = params.startTime.length === 5 ? `${params.startTime}:00` : params.startTime;
      const parsed = new Date(`${todayStr}T${normTime}`);
      this.demoAnchorSimMs = isNaN(parsed.getTime()) ? currentSimTs : parsed.getTime();
    } else {
      this.demoAnchorSimMs = currentSimTs;
    }

    if (!this.demoMode) {
      this.offsetMs = this.demoAnchorSimMs - Date.now();
    }

    try {
      db.prepare(`
        UPDATE system_settings SET setting_value = ?, updated_at = CURRENT_TIMESTAMP
        WHERE setting_key = 'DEMO_MODE_ENABLED'
      `).run(this.demoMode ? 'true' : 'false');
    } catch (_) {}

    const authTime = this.getAuthoritativeTime();

    AuditService.log({
      userId: params.userId || 'system',
      role: 'ADMIN',
      action: this.demoMode ? 'DEMO_MODE_ENABLED' : 'DEMO_MODE_DISABLED',
      description: `Admin ${this.demoMode ? `enabled Demo Mode (${this.simulationSpeed}x speed)` : 'disabled Demo Mode'} at ${authTime.date} ${authTime.time}`
    });

    broadcastWS('TIME_UPDATED', {
      ...authTime
    });

    return authTime;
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
      const rawTime = params.time || this.getCurrentTime();
      const currentTime = rawTime.length === 5 ? `${rawTime}:00` : rawTime;
      const targetDate = new Date(`${currentDate}T${currentTime}`);
      targetTimeMs = isNaN(targetDate.getTime()) ? Date.now() : targetDate.getTime();
    } else {
      targetTimeMs = Date.now();
    }

    const previousTimeMs = this.getCurrentTimestamp();
    const driftMs = targetTimeMs - previousTimeMs;

    // Apply offset
    this.offsetMs = targetTimeMs - Date.now();
    this.demoAnchorRealMs = Date.now();
    this.demoAnchorSimMs = targetTimeMs;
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
      isSynchronized: true,
      demoMode: this.demoMode,
      simulationSpeed: this.demoMode ? this.simulationSpeed : 1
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
