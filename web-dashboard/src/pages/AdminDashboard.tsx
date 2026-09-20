import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { wsClient } from '../services/websocket';
import { ESP32Device, AuditLog, TimetableVersion, TimetableEntry } from '../types';
import {
  Shield, Users, Cpu, Activity, Clock, Settings,
  CheckCircle2, Radio, Search, Filter, RefreshCw, Key,
  Play, Pause, Lock, Download, AlertTriangle, BookOpen,
  Calendar, RotateCcw, Save, Send, Sparkles, XCircle,
  FileSpreadsheet, BarChart3, ChevronRight, Zap
} from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<
    'OVERVIEW' | 'LIVE_ATTENDANCE' | 'MANUAL_OVERRIDE' | 'TIMETABLE' | 'ANALYTICS' | 'REPORTS' | 'DEVICES' | 'AUDIT'
  >('OVERVIEW');

  // Stats & Core state
  const [stats, setStats] = useState<any>(null);
  const [devices, setDevices] = useState<ESP32Device[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [settingsList, setSettingsList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Authoritative Time State
  const [currentTimeStr, setCurrentTimeStr] = useState<string>('--:--:--');
  const [currentDateStr, setCurrentDateStr] = useState<string>('2026-09-20');
  const [syncingTime, setSyncingTime] = useState(false);

  // Live Attendance Session State
  const [sessionData, setSessionData] = useState<any>(null);
  const [liveStats, setLiveStats] = useState<any>(null);
  const [countdown, setCountdown] = useState<number>(0);
  const [liveSearchQuery, setLiveSearchQuery] = useState('');

  // Manual Override Form State
  const [overridePeriod, setOverridePeriod] = useState<number>(2);
  const [overrideDuration, setOverrideDuration] = useState<number>(10);
  const [overrideCustomDuration, setOverrideCustomDuration] = useState<string>('');
  const [overrideReason, setOverrideReason] = useState<string>('Admin manual attendance activation');
  const [overrideLoading, setOverrideLoading] = useState(false);

  // Timetable Editor State
  const [activeTimetable, setActiveTimetable] = useState<any>(null);
  const [draftTimetable, setDraftTimetable] = useState<any>(null);
  const [versions, setVersions] = useState<TimetableVersion[]>([]);
  const [metadata, setMetadata] = useState<any>(null);
  const [gridEntries, setGridEntries] = useState<Record<string, Record<number, any>>>({});
  const [savingTimetable, setSavingTimetable] = useState(false);
  const [timetableMsg, setTimetableMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Analytics State
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [analyticsRange, setAnalyticsRange] = useState<string>('30days');
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // Filtered Reports State
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterPeriod, setFilterPeriod] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterMode, setFilterMode] = useState<string>('');
  const [filterStudentSearch, setFilterStudentSearch] = useState<string>('');
  const [detailedRecords, setDetailedRecords] = useState<any[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);

  // Audit Search
  const [searchAudit, setSearchAudit] = useState('');

  const days: Array<'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday'> = [
    'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'
  ];
  const periodNumbers = [1, 2, 3, 4, 5, 6, 7, 8];

  // =========================================================================
  // Load Initial Data
  // =========================================================================
  const loadData = async () => {
    setLoading(true);
    try {
      const [statsRes, devRes, auditRes, perRes, setRes, timeRes, sessRes] = await Promise.all([
        api.getAdminStats(),
        api.getDevices(),
        api.getAuditLogs(100),
        api.getPeriods(),
        api.getSettings(),
        api.getTime(),
        api.getCurrentSession('class-ece-c', 2)
      ]);

      if (statsRes.success) setStats(statsRes.stats);
      if (devRes.success) setDevices(devRes.data);
      if (auditRes.success) setAuditLogs(auditRes.data);
      if (perRes.success) setPeriods(perRes.data);
      if (setRes.success) setSettingsList(setRes.data);

      if (timeRes.success) {
        setCurrentTimeStr(timeRes.time);
        setCurrentDateStr(timeRes.date);
      }

      if (sessRes.success && sessRes.data) {
        setSessionData(sessRes.data);
        setCountdown(sessRes.data.remainingSeconds || 0);
        if (sessRes.data.session) {
          const statsResLive = await api.getLiveSessionStats(sessRes.data.session.id);
          if (statsResLive.success) setLiveStats(statsResLive.data);
        }
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
    } finally {
      setLoading(false);
    }
  };

  // =========================================================================
  // Load Timetable Data
  // =========================================================================
  const loadTimetableData = async () => {
    try {
      const [ttRes, draftRes, verRes, metaRes] = await Promise.all([
        api.getActiveTimetable('class-ece-c'),
        api.getTimetableDraft('class-ece-c'),
        api.getTimetableVersions('class-ece-c'),
        api.getTimetableMetadata()
      ]);

      if (ttRes.success) setActiveTimetable(ttRes.data);
      if (draftRes.success) setDraftTimetable(draftRes.data);
      if (verRes.success) setVersions(verRes.data);
      if (metaRes.success) setMetadata(metaRes.data);

      const sourceEntries: TimetableEntry[] =
        draftRes.data?.draft ? draftRes.data.entries : ttRes.data?.entries || [];

      const initialGrid: Record<string, Record<number, any>> = {};
      for (const day of days) {
        initialGrid[day] = {};
        for (const p of periodNumbers) {
          const match = sourceEntries.find((e: any) => e.day === day && e.period_number === p);
          if (match) {
            initialGrid[day][p] = {
              subject_id: match.subject_id,
              teacher_id: match.teacher_id,
              room: match.room || 'ECE-302'
            };
          } else {
            initialGrid[day][p] = {
              subject_id: metaRes.data?.subjects[0]?.id || 'sub-ec301',
              teacher_id: metaRes.data?.teachers[0]?.id || 't-001',
              room: 'ECE-302'
            };
          }
        }
      }
      setGridEntries(initialGrid);
    } catch (err: any) {
      console.error('Failed to load timetable data', err);
    }
  };

  // =========================================================================
  // Load Analytics
  // =========================================================================
  const loadAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const res = await api.getAnalytics({ classId: 'class-ece-c', timeRange: analyticsRange });
      if (res.success) {
        setAnalyticsData(res.data);
      }
    } catch (err) {
      console.error('Failed to load analytics', err);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  // =========================================================================
  // Load Filtered Records
  // =========================================================================
  const loadFilteredRecords = async () => {
    setLoadingRecords(true);
    try {
      const res = await api.getFilteredRecords({
        classId: 'class-ece-c',
        date: filterDate || undefined,
        period: filterPeriod ? Number(filterPeriod) : undefined,
        status: filterStatus || undefined,
        mode: filterMode || undefined
      });
      if (res.success) {
        setDetailedRecords(res.data);
      }
    } catch (err) {
      console.error('Failed to load records', err);
    } finally {
      setLoadingRecords(false);
    }
  };

  // =========================================================================
  // Clock Tick & WebSocket Subscriptions
  // =========================================================================
  useEffect(() => {
    loadData();
    wsClient.connect();

    // Local tick every second
    const clockInterval = setInterval(() => {
      setCurrentTimeStr((prev) => {
        if (!prev || !prev.includes(':')) return prev;
        const [h, m, s] = prev.split(':').map(Number);
        let sec = s + 1;
        let min = m;
        let hour = h;
        if (sec >= 60) { sec = 0; min += 1; }
        if (min >= 60) { min = 0; hour += 1; }
        if (hour >= 24) hour = 0;
        return [
          String(hour).padStart(2, '0'),
          String(min).padStart(2, '0'),
          String(sec).padStart(2, '0')
        ].join(':');
      });

      // Countdown ticker for manual session
      setCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);

    // WebSocket listeners
    const unsubAttendance = wsClient.on('ATTENDANCE_MARKED', (payload: any) => {
      setLiveStats((prev: any) => {
        if (!prev) return prev;
        const updatedStudents = prev.students.map((s: any) => {
          if (s.studentId === payload.studentId) {
            return {
              ...s,
              status: 'PRESENT',
              time: new Date(payload.timestamp).toLocaleTimeString(),
              authentication: payload.mode === 'Manual Override' ? 'MANUAL_OVERRIDE' : 'BIOMETRIC'
            };
          }
          return s;
        });

        const present = payload.presentCount !== undefined ? payload.presentCount : prev.present + 1;
        const absent = Math.max(0, prev.total - present);
        const percentage = Math.round((present / prev.total) * 100);

        return { ...prev, present, absent, percentage, students: updatedStudents };
      });
    });

    const unsubSession = wsClient.on('SESSION_STATE_CHANGED', () => {
      api.getCurrentSession('class-ece-c', 2).then((res) => {
        if (res.success && res.data) {
          setSessionData(res.data);
          setCountdown(res.data.remainingSeconds || 0);
          if (res.data.session) {
            api.getLiveSessionStats(res.data.session.id).then((statsRes) => {
              if (statsRes.success) setLiveStats(statsRes.data);
            });
          }
        }
      });
    });

    const unsubTime = wsClient.on('TIME_UPDATED', (payload: any) => {
      if (payload.time) setCurrentTimeStr(payload.time);
      if (payload.date) setCurrentDateStr(payload.date);
    });

    return () => {
      clearInterval(clockInterval);
      unsubAttendance();
      unsubSession();
      unsubTime();
    };
  }, []);

  useEffect(() => {
    if (activeTab === 'TIMETABLE') loadTimetableData();
    if (activeTab === 'ANALYTICS') loadAnalytics();
    if (activeTab === 'REPORTS') loadFilteredRecords();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'ANALYTICS') loadAnalytics();
  }, [analyticsRange]);

  useEffect(() => {
    if (activeTab === 'REPORTS') loadFilteredRecords();
  }, [filterDate, filterPeriod, filterStatus, filterMode]);

  // =========================================================================
  // Time Synchronization Action
  // =========================================================================
  const handleSyncTime = async () => {
    setSyncingTime(true);
    try {
      const now = new Date();
      const dateStr = now.toISOString().split('T')[0];
      const timeStr = now.toTimeString().split(' ')[0];
      const res = await api.syncTime({ date: dateStr, time: timeStr, source: 'classroom-admin-web' });
      if (res.success) {
        setCurrentTimeStr(res.time);
        setCurrentDateStr(res.date);
        alert(`System time synchronized successfully with classroom master: ${res.time}`);
      }
    } catch (err: any) {
      alert(`Time sync error: ${err.message}`);
    } finally {
      setSyncingTime(false);
    }
  };

  // =========================================================================
  // Manual Attendance Activation Handlers
  // =========================================================================
  const handleActivateManual = async () => {
    const finalDuration = overrideCustomDuration ? parseInt(overrideCustomDuration, 10) : overrideDuration;
    if (isNaN(finalDuration) || finalDuration <= 0) {
      alert('Please provide a valid duration in minutes.');
      return;
    }

    setOverrideLoading(true);
    try {
      const res = await api.activateManualSession({
        classId: 'class-ece-c',
        periodNumber: overridePeriod,
        durationMinutes: finalDuration,
        reason: overrideReason
      });
      if (res.success) {
        alert(res.message);
        setSessionData(res.data);
        setCountdown(res.data.remainingSeconds || finalDuration * 60);
        if (res.data.session) {
          const statsRes = await api.getLiveSessionStats(res.data.session.id);
          if (statsRes.success) setLiveStats(statsRes.data);
        }
      }
    } catch (err: any) {
      alert(`Failed to activate manual session: ${err.message}`);
    } finally {
      setOverrideLoading(false);
    }
  };

  const handleExtendManual = async (mins: number) => {
    if (!sessionData?.session?.id) return;
    try {
      const res = await api.extendManualSession(sessionData.session.id, mins);
      if (res.success) {
        setSessionData(res.data);
        setCountdown(res.data.remainingSeconds || countdown + mins * 60);
        alert(res.message);
      }
    } catch (err: any) {
      alert(`Failed to extend session: ${err.message}`);
    }
  };

  const handleCloseManual = async () => {
    if (!sessionData?.session?.id) return;
    if (!confirm('Are you sure you want to close and finalize this attendance session?')) return;
    try {
      const res = await api.closeManualSession(sessionData.session.id);
      if (res.success) {
        setSessionData(res.data);
        setCountdown(0);
        alert(res.message);
      }
    } catch (err: any) {
      alert(`Failed to close session: ${err.message}`);
    }
  };

  // =========================================================================
  // Timetable Actions
  // =========================================================================
  const handleCellChange = (day: string, period: number, field: string, value: string) => {
    setGridEntries((prev) => ({
      ...prev,
      [day]: {
        ...prev[day],
        [period]: {
          ...prev[day]?.[period],
          [field]: value
        }
      }
    }));
  };

  const handleSaveDraft = async () => {
    setSavingTimetable(true);
    setTimetableMsg(null);
    try {
      const flatEntries: any[] = [];
      for (const day of days) {
        for (const p of periodNumbers) {
          const cell = gridEntries[day]?.[p];
          if (cell) {
            flatEntries.push({
              day,
              period_number: p,
              subject_id: cell.subject_id,
              teacher_id: cell.teacher_id,
              room: cell.room || 'ECE-302'
            });
          }
        }
      }
      await api.saveTimetableDraft({ classId: 'class-ece-c', entries: flatEntries });
      setTimetableMsg({ type: 'success', text: 'Timetable draft saved successfully in SQLite!' });
      loadTimetableData();
    } catch (err: any) {
      setTimetableMsg({ type: 'error', text: err.message || 'Failed to save draft' });
    } finally {
      setSavingTimetable(false);
    }
  };

  const handlePublishTimetable = async () => {
    if (!confirm('Publish this timetable? A new immutable version will be created.')) return;
    setSavingTimetable(true);
    setTimetableMsg(null);
    try {
      await handleSaveDraft();
      const res = await api.publishTimetable('class-ece-c');
      if (res.success) {
        setTimetableMsg({
          type: 'success',
          text: `Timetable published as Version ${res.data.version.version_number}! Active immediately.`
        });
        loadTimetableData();
      }
    } catch (err: any) {
      setTimetableMsg({ type: 'error', text: err.message || 'Failed to publish timetable' });
    } finally {
      setSavingTimetable(false);
    }
  };

  const handleRestoreVersion = async (vId: string) => {
    if (!confirm('Restore this timetable version as a NEW active version?')) return;
    setSavingTimetable(true);
    try {
      const res = await api.restoreTimetableVersion(vId, 'class-ece-c');
      if (res.success) {
        setTimetableMsg({
          type: 'success',
          text: `Version restored! Created Version ${res.data.version.version_number}.`
        });
        loadTimetableData();
      }
    } catch (err: any) {
      setTimetableMsg({ type: 'error', text: err.message || 'Failed to restore version' });
    } finally {
      setSavingTimetable(false);
    }
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const filteredLogs = auditLogs.filter(
    (l) =>
      l.action.toLowerCase().includes(searchAudit.toLowerCase()) ||
      l.description.toLowerCase().includes(searchAudit.toLowerCase()) ||
      (l.user_name && l.user_name.toLowerCase().includes(searchAudit.toLowerCase()))
  );

  const filteredDetailedRecords = detailedRecords.filter((r) => {
    if (!filterStudentSearch) return true;
    const q = filterStudentSearch.toLowerCase();
    return (
      (r.student_code && r.student_code.toLowerCase().includes(q)) ||
      (r.student_name && r.student_name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Header Card with Dynamic Clock and System Mode */}
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 text-white">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-black tracking-tight">Smart Attendance Gateway</h1>
            <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/40">
              Super Admin
            </span>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Classroom LAN Node
            </span>
          </div>
          <p className="text-sm text-slate-400">
            Authoritative Time Synchronization • Real-Time Attendance • Dynamic Timetable Engine
          </p>
        </div>

        {/* Dynamic Authoritative Time Display */}
        <div className="flex items-center gap-3 bg-slate-800/80 p-2.5 rounded-xl border border-slate-700">
          <Clock className="w-5 h-5 text-sky-400 animate-pulse" />
          <div className="text-right">
            <div className="text-xl font-mono font-black text-sky-400 tracking-wider">
              {currentTimeStr}
            </div>
            <div className="text-[11px] text-slate-400 font-medium">
              {currentDateStr} • Local RTC
            </div>
          </div>
          <button
            onClick={handleSyncTime}
            disabled={syncingTime}
            className="ml-2 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold transition flex items-center gap-1.5 shadow"
            title="Synchronize system clock with browser local time"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingTime ? 'animate-spin' : ''}`} />
            Sync Time
          </button>
        </div>
      </div>

      {/* Primary Navigation Tabs */}
      <div className="flex flex-wrap items-center bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm text-xs font-bold gap-1">
        {[
          { id: 'OVERVIEW', label: 'Overview' },
          { id: 'LIVE_ATTENDANCE', label: 'Live Attendance' },
          { id: 'MANUAL_OVERRIDE', label: 'Manual Activation' },
          { id: 'TIMETABLE', label: 'Timetable Editor' },
          { id: 'ANALYTICS', label: 'Analytics' },
          { id: 'REPORTS', label: 'Daily Reports & CSV' },
          { id: 'DEVICES', label: `ESP32 Gateways (${devices.length})` },
          { id: 'AUDIT', label: 'Audit Trail' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3.5 py-2.5 rounded-xl transition ${
              activeTab === tab.id
                ? 'bg-purple-900 text-white shadow'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: OVERVIEW */}
      {/* ===================================================================== */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6">
          {/* Active Session Status Banner */}
          {sessionData && (
            <div
              className={`rounded-2xl p-5 border flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm ${
                sessionData.status === 'ACTIVE'
                  ? 'bg-emerald-50 border-emerald-200'
                  : sessionData.status === 'PAUSED'
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`p-3 rounded-xl ${
                    sessionData.status === 'ACTIVE'
                      ? 'bg-emerald-500 text-white'
                      : sessionData.status === 'PAUSED'
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-400 text-white'
                  }`}
                >
                  <Radio className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-white border text-slate-800">
                      Period {sessionData.periodNumber || 2}
                    </span>
                    <span
                      className={`text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md ${
                        sessionData.status === 'ACTIVE'
                          ? 'bg-emerald-200 text-emerald-900'
                          : sessionData.status === 'PAUSED'
                          ? 'bg-amber-200 text-amber-900'
                          : 'bg-slate-200 text-slate-800'
                      }`}
                    >
                      {sessionData.status}
                    </span>
                    {sessionData.isManualOverride && (
                      <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-purple-200 text-purple-900">
                        ⚡ Manual Override
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-1">
                    {sessionData.session?.subject_name || 'Microcontrollers & Embedded Systems'} (
                    {sessionData.session?.teacher_name || 'Prof. S. Meenakshi'})
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4">
                {sessionData.status === 'ACTIVE' && countdown > 0 && (
                  <div className="text-right">
                    <div className="text-xs text-slate-500 font-medium">Auto-Expiry In</div>
                    <div className="text-xl font-mono font-bold text-amber-600">
                      {formatCountdown(countdown)}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => setActiveTab('MANUAL_OVERRIDE')}
                  className="px-4 py-2 bg-purple-900 hover:bg-purple-800 text-white text-xs font-bold rounded-xl shadow transition flex items-center gap-1.5"
                >
                  <Zap className="w-4 h-4" />
                  Manual Controls
                </button>
              </div>
            </div>
          )}

          {/* KPI Cards Grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500 uppercase">Total Students</div>
              <div className="text-2xl font-black text-slate-900 mt-2">{stats?.totalStudents || 58}</div>
              <div className="text-[11px] text-slate-500 mt-1">Class ECE-C</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500 uppercase">Faculty Teachers</div>
              <div className="text-2xl font-black text-slate-900 mt-2">{stats?.totalTeachers || 6}</div>
              <div className="text-[11px] text-slate-500 mt-1">ECE Department</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500 uppercase">Class Tutors</div>
              <div className="text-2xl font-black text-slate-900 mt-2">{stats?.totalTutors || 1}</div>
              <div className="text-[11px] text-slate-500 mt-1">Assigned to ECE-C</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500 uppercase">Active Classes</div>
              <div className="text-2xl font-black text-slate-900 mt-2">{stats?.activeClasses || 1}</div>
              <div className="text-[11px] text-slate-500 mt-1">Semester 5 (ECE-C)</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500 uppercase">ESP32 Gateway</div>
              <div className="text-2xl font-black text-emerald-600 mt-2 flex items-center gap-1.5">
                <span>{devices.length || 1}</span>
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
              </div>
              <div className="text-[11px] text-emerald-700 mt-1">192.168.4.1 (Online)</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500 uppercase">Timetable Version</div>
              <div className="text-2xl font-black text-purple-900 mt-2">v1.0</div>
              <div className="text-[11px] text-purple-700 mt-1">Status: PUBLISHED</div>
            </div>
          </div>

          {/* Quick Actions & Gateway Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Zap className="w-5 h-5 text-purple-600" />
                Quick Attendance Actions
              </h3>
              <p className="text-xs text-slate-500">
                Directly open or control classroom attendance windows with automated auto-expiry timers.
              </p>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  onClick={() => {
                    setOverridePeriod(2);
                    setOverrideDuration(10);
                    setActiveTab('MANUAL_OVERRIDE');
                  }}
                  className="p-3 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl text-left transition"
                >
                  <div className="text-xs font-bold text-purple-900">Period 2 (10 Mins)</div>
                  <div className="text-[11px] text-purple-700 mt-1">Activate Microcontrollers</div>
                </button>

                <button
                  onClick={() => {
                    setOverridePeriod(3);
                    setOverrideDuration(15);
                    setActiveTab('MANUAL_OVERRIDE');
                  }}
                  className="p-3 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl text-left transition"
                >
                  <div className="text-xs font-bold text-sky-900">Period 3 (15 Mins)</div>
                  <div className="text-[11px] text-sky-700 mt-1">Activate VLSI Design</div>
                </button>

                <button
                  onClick={() => setActiveTab('TIMETABLE')}
                  className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition"
                >
                  <div className="text-xs font-bold text-slate-900">Edit Timetable</div>
                  <div className="text-[11px] text-slate-500 mt-1">Weekly visual editor</div>
                </button>

                <a
                  href={api.exportFilteredCsvUrl({ classId: 'class-ece-c' })}
                  download
                  className="p-3 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl text-left transition block"
                >
                  <div className="text-xs font-bold text-emerald-900">Export All CSV</div>
                  <div className="text-[11px] text-emerald-700 mt-1">Download attendance report</div>
                </a>
              </div>
            </div>

            {/* Hardware Status */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Cpu className="w-5 h-5 text-emerald-600" />
                ESP32 Hardware Gateway Node
              </h3>
              <div className="space-y-3 text-xs">
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Access Point SSID:</span>
                  <span className="font-mono font-bold text-slate-900">ESP32-ECEC-GATEWAY</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Gateway IP Address:</span>
                  <span className="font-mono font-bold text-emerald-600">192.168.4.1</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Embedded Admin Portal:</span>
                  <a
                    href="http://192.168.4.1/"
                    target="_blank"
                    rel="noreferrer"
                    className="font-bold text-sky-600 hover:underline"
                  >
                    http://192.168.4.1/
                  </a>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-slate-500">Local Security Status:</span>
                  <span className="font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> ZERO CLOUD • 100% AIR-GAPPED
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: LIVE ATTENDANCE */}
      {/* ===================================================================== */}
      {activeTab === 'LIVE_ATTENDANCE' && (
        <div className="space-y-6">
          {/* Counters Card */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="text-xs font-bold text-slate-500 uppercase">Present Students</div>
              <div className="text-3xl font-black text-emerald-600 mt-2">
                {liveStats?.present ?? 42}
              </div>
              <div className="text-xs text-slate-500 mt-1">Verified check-ins</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="text-xs font-bold text-slate-500 uppercase">Absent Students</div>
              <div className="text-3xl font-black text-rose-600 mt-2">
                {liveStats?.absent ?? 16}
              </div>
              <div className="text-xs text-slate-500 mt-1">Unmarked students</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="text-xs font-bold text-slate-500 uppercase">Class Strength</div>
              <div className="text-3xl font-black text-slate-900 mt-2">58</div>
              <div className="text-xs text-slate-500 mt-1">Total roster count</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="text-xs font-bold text-slate-500 uppercase">Attendance Rate</div>
              <div className="text-3xl font-black text-purple-900 mt-2">
                {liveStats?.percentage ?? 72}%
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full mt-2 overflow-hidden">
                <div
                  className="bg-purple-600 h-full transition-all duration-500"
                  style={{ width: `${liveStats?.percentage ?? 72}%` }}
                ></div>
              </div>
            </div>
          </div>

          {/* Real-time Student Roster Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Live Attendance Roster</h3>
                <p className="text-xs text-slate-500">
                  Instant WebSocket check-in stream. Zero raw biometric storage.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search student..."
                    value={liveSearchQuery}
                    onChange={(e) => setLiveSearchQuery(e.target.value)}
                    className="pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none w-60"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-3 px-4 font-bold">#</th>
                    <th className="py-3 px-4 font-bold">Roll Number</th>
                    <th className="py-3 px-4 font-bold">Student Name</th>
                    <th className="py-3 px-4 font-bold">Status</th>
                    <th className="py-3 px-4 font-bold">Authentication Mode</th>
                    <th className="py-3 px-4 font-bold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {liveStats?.students
                    ?.filter(
                      (s: any) =>
                        s.studentId.toLowerCase().includes(liveSearchQuery.toLowerCase()) ||
                        s.name.toLowerCase().includes(liveSearchQuery.toLowerCase())
                    )
                    .map((s: any, idx: number) => (
                      <tr key={s.id || idx} className="hover:bg-slate-50 transition">
                        <td className="py-3 px-4 text-slate-400 font-mono">{idx + 1}</td>
                        <td className="py-3 px-4 font-bold font-mono text-slate-900">{s.studentId}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">{s.name}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              s.status === 'PRESENT'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[11px] text-slate-700 border border-slate-200">
                            {s.authentication || 'BIOMETRIC'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500 font-mono">
                          {s.time || '--:--:--'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: MANUAL ATTENDANCE OVERRIDE */}
      {/* ===================================================================== */}
      {activeTab === 'MANUAL_OVERRIDE' && (
        <div className="space-y-6">
          {/* Active Override Banner if currently running */}
          {sessionData?.status === 'ACTIVE' && sessionData?.isManualOverride && (
            <div className="bg-purple-50 border-2 border-purple-300 rounded-2xl p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-purple-600 text-white rounded-full text-xs font-black uppercase tracking-wider">
                    Override Active
                  </span>
                  <span className="text-sm font-bold text-purple-900">
                    Period {sessionData.periodNumber}
                  </span>
                </div>
                <div className="text-xs text-purple-700">
                  Reason: {sessionData.session?.reason || 'Administrator manual override'}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-center bg-white px-4 py-2 rounded-xl border border-purple-200 shadow-sm">
                  <div className="text-[11px] text-purple-700 uppercase font-bold">Remaining Time</div>
                  <div className="text-2xl font-mono font-black text-purple-900">
                    {formatCountdown(countdown)}
                  </div>
                </div>

                <button
                  onClick={() => handleExtendManual(5)}
                  className="px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold rounded-xl shadow transition"
                >
                  +5 Mins Extension
                </button>

                <button
                  onClick={handleCloseManual}
                  className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow transition"
                >
                  Close & Finalize
                </button>
              </div>
            </div>
          )}

          {/* Activation Form Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6 max-w-3xl">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Manual Attendance Activation</h3>
              <p className="text-xs text-slate-500 mt-1">
                Trigger a timed attendance window for students outside standard schedule or for special sessions.
              </p>
            </div>

            {/* Period Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Select Period:
              </label>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {periodNumbers.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setOverridePeriod(p)}
                    className={`py-2.5 rounded-xl text-xs font-bold transition border ${
                      overridePeriod === p
                        ? 'bg-purple-900 text-white border-purple-900 shadow'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    P{p}
                  </button>
                ))}
              </div>
            </div>

            {/* Duration Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Enforced Duration (Auto-Expires):
              </label>
              <div className="flex flex-wrap items-center gap-3">
                {[5, 10, 15].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setOverrideDuration(d);
                      setOverrideCustomDuration('');
                    }}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold transition border ${
                      overrideDuration === d && !overrideCustomDuration
                        ? 'bg-purple-900 text-white border-purple-900 shadow'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {d} Minutes
                  </button>
                ))}

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="60"
                    placeholder="Custom mins"
                    value={overrideCustomDuration}
                    onChange={(e) => setOverrideCustomDuration(e.target.value)}
                    className="w-32 px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                  <span className="text-xs text-slate-400">minutes</span>
                </div>
              </div>
            </div>

            {/* Reason */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Reason / Note for Audit Registry:
              </label>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g., Extended Lab Evaluation, Offline Network Recovery Override"
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>

            <div className="pt-2">
              <button
                onClick={handleActivateManual}
                disabled={overrideLoading}
                className="w-full py-3 bg-purple-900 hover:bg-purple-800 text-white font-bold text-xs rounded-xl shadow-lg transition flex items-center justify-center gap-2"
              >
                <Zap className="w-4 h-4" />
                {overrideLoading
                  ? 'Activating...'
                  : `Activate Manual Attendance (Period ${overridePeriod} for ${
                      overrideCustomDuration || overrideDuration
                    } Mins)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: TIMETABLE EDITOR */}
      {/* ===================================================================== */}
      {activeTab === 'TIMETABLE' && (
        <div className="space-y-6">
          {timetableMsg && (
            <div
              className={`p-4 rounded-xl text-xs font-bold border ${
                timetableMsg.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {timetableMsg.text}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Semester 5 Timetable Editor (Class ECE-C)
                </h3>
                <p className="text-xs text-slate-500">
                  Inline editor. Save draft or publish to create an immutable timetable version in SQLite.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleSaveDraft}
                  disabled={savingTimetable}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  Save Draft
                </button>

                <button
                  onClick={handlePublishTimetable}
                  disabled={savingTimetable}
                  className="px-4 py-2 bg-purple-900 hover:bg-purple-800 text-white text-xs font-bold rounded-xl shadow transition flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  Publish Version
                </button>
              </div>
            </div>

            {/* Weekly Grid */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <th className="p-3 font-bold">Day</th>
                    {periodNumbers.map((p) => (
                      <th key={p} className="p-3 font-bold text-center">
                        Period {p}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {days.map((day) => (
                    <tr key={day} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900 whitespace-nowrap">{day}</td>
                      {periodNumbers.map((p) => {
                        const cell = gridEntries[day]?.[p] || {};
                        return (
                          <td key={p} className="p-2 min-w-[140px]">
                            <div className="space-y-1 bg-slate-50 p-2 rounded-lg border border-slate-200">
                              <select
                                value={cell.subject_id || ''}
                                onChange={(e) => handleCellChange(day, p, 'subject_id', e.target.value)}
                                className="w-full text-[11px] font-bold bg-white border border-slate-200 rounded p-1"
                              >
                                {metadata?.subjects?.map((sub: any) => (
                                  <option key={sub.id} value={sub.id}>
                                    {sub.code} ({sub.name})
                                  </option>
                                ))}
                              </select>

                              <select
                                value={cell.teacher_id || ''}
                                onChange={(e) => handleCellChange(day, p, 'teacher_id', e.target.value)}
                                className="w-full text-[10px] bg-white border border-slate-200 rounded p-1 text-slate-600"
                              >
                                {metadata?.teachers?.map((tea: any) => (
                                  <option key={tea.id} value={tea.id}>
                                    {tea.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Timetable Version History */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-purple-600" />
              Immutable Version History
            </h3>
            <div className="divide-y divide-slate-100">
              {versions.map((ver) => (
                <div key={ver.id} className="py-3 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900">
                        Version {ver.version_number}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          ver.status === 'PUBLISHED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ver.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {ver.notes || 'Routine revision'} • Published:{' '}
                      {ver.published_at ? new Date(ver.published_at).toLocaleString() : 'Draft'}
                    </div>
                  </div>

                  {ver.status === 'ARCHIVED' && (
                    <button
                      onClick={() => handleRestoreVersion(ver.id)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-lg transition flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: ANALYTICS */}
      {/* ===================================================================== */}
      {activeTab === 'ANALYTICS' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
            <div>
              <h3 className="text-base font-bold text-slate-900">Classroom Attendance Analytics</h3>
              <p className="text-xs text-slate-500">Period, subject, and student attendance distribution</p>
            </div>
            <select
              value={analyticsRange}
              onChange={(e) => setAnalyticsRange(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold focus:ring-2 focus:ring-purple-500 outline-none"
            >
              <option value="7days">Last 7 Days</option>
              <option value="30days">Last 30 Days</option>
              <option value="semester">Whole Semester</option>
            </select>
          </div>

          {/* Period Distribution */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h4 className="text-sm font-bold text-slate-900">Attendance by Period</h4>
              <div className="space-y-3">
                {analyticsData?.periodStats?.map((p: any) => {
                  const pct = Math.round(p.attendance_rate || 0);
                  return (
                    <div key={p.period} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span>Period {p.period}</span>
                        <span className="text-slate-600">{pct}%</span>
                      </div>
                      <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-500 ${
                            pct >= 75 ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        ></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Subject Breakdown */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h4 className="text-sm font-bold text-slate-900">Subject Breakdown</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500 font-bold">
                      <th className="pb-2">Subject</th>
                      <th className="pb-2">Present</th>
                      <th className="pb-2">Total</th>
                      <th className="pb-2">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {analyticsData?.subjectStats?.map((s: any) => (
                      <tr key={s.subject_id} className="hover:bg-slate-50">
                        <td className="py-2.5 font-bold text-slate-800">
                          {s.subject_code} - {s.subject_name}
                        </td>
                        <td className="py-2.5 text-emerald-600 font-bold">{s.present_count}</td>
                        <td className="py-2.5 text-slate-500">{s.total_records}</td>
                        <td className="py-2.5 font-bold text-purple-900">
                          {Math.round(s.attendance_rate || 0)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Low Attendance Warning Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h4 className="text-sm font-bold text-rose-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              Students With Low Attendance (&lt; 75% Threshold)
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 font-bold">
                    <th className="pb-2">Roll Number</th>
                    <th className="pb-2">Student Name</th>
                    <th className="pb-2">Attended</th>
                    <th className="pb-2">Total</th>
                    <th className="pb-2">Attendance Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analyticsData?.studentStats
                    ?.filter((s: any) => (s.attendance_rate || 0) < 75)
                    .map((s: any) => (
                      <tr key={s.student_id}>
                        <td className="py-2.5 font-mono font-bold text-slate-900">{s.student_id}</td>
                        <td className="py-2.5 font-semibold text-slate-800">{s.name}</td>
                        <td className="py-2.5 text-emerald-600 font-bold">{s.present_count}</td>
                        <td className="py-2.5 text-slate-500">{s.total_sessions}</td>
                        <td className="py-2.5 font-black text-rose-600">
                          {Math.round(s.attendance_rate || 0)}%
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: REPORTS & CSV EXPORT */}
      {/* ===================================================================== */}
      {activeTab === 'REPORTS' && (
        <div className="space-y-6">
          {/* Multi-Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Multi-Filter Attendance Report</h3>
                <p className="text-xs text-slate-500">Query detailed records with instant CSV export</p>
              </div>

              <a
                href={api.exportFilteredCsvUrl({
                  classId: 'class-ece-c',
                  date: filterDate || undefined,
                  period: filterPeriod || undefined,
                  status: filterStatus || undefined,
                  mode: filterMode || undefined
                })}
                download
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow transition flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Export Filtered CSV
              </a>
            </div>

            {/* Filter Inputs Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Date:</label>
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Period:</label>
                <select
                  value={filterPeriod}
                  onChange={(e) => setFilterPeriod(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
                >
                  <option value="">All Periods</option>
                  {periodNumbers.map((p) => (
                    <option key={p} value={p}>
                      Period {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Status:</label>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
                >
                  <option value="">All Statuses</option>
                  <option value="PRESENT">PRESENT</option>
                  <option value="ABSENT">ABSENT</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Mode:</label>
                <select
                  value={filterMode}
                  onChange={(e) => setFilterMode(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
                >
                  <option value="">All Modes</option>
                  <option value="REGULAR">Regular Scheduled</option>
                  <option value="MANUAL_OVERRIDE">Manual Override</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Student:</label>
                <input
                  type="text"
                  placeholder="Roll or Name..."
                  value={filterStudentSearch}
                  onChange={(e) => setFilterStudentSearch(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Records Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-3 px-4 font-bold">Date</th>
                  <th className="py-3 px-4 font-bold">Period</th>
                  <th className="py-3 px-4 font-bold">Student ID</th>
                  <th className="py-3 px-4 font-bold">Student Name</th>
                  <th className="py-3 px-4 font-bold">Subject</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold">Method</th>
                  <th className="py-3 px-4 font-bold">Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDetailedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400">
                      No records matched the selected filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredDetailedRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-slate-600">{r.date}</td>
                      <td className="py-3 px-4 font-bold">Period {r.period}</td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{r.student_code}</td>
                      <td className="py-3 px-4 font-semibold text-slate-800">{r.student_name}</td>
                      <td className="py-3 px-4 text-slate-600">{r.subject_name || r.subject_code}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            r.status === 'PRESENT'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {r.authentication_method}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-700">
                          {r.attendance_mode || 'REGULAR'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: ESP32 DEVICES */}
      {/* ===================================================================== */}
      {activeTab === 'DEVICES' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="w-5 h-5 text-emerald-600" />
              Connected ESP32 Gateway Hardware Devices
            </h3>
            <div className="divide-y divide-slate-100">
              {devices.map((d) => (
                <div key={d.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-black text-slate-900">{d.device_name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        {d.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono">
                      ID: {d.device_id} • IP: <span className="text-emerald-700 font-bold">{d.ip_address}</span> • MAC: {d.mac_address}
                    </div>
                  </div>

                  <div className="text-right text-xs">
                    <div className="text-slate-500">Firmware: v{d.firmware_version}</div>
                    <div className="text-slate-400 text-[11px] mt-0.5">
                      Last Heartbeat: {new Date(d.last_heartbeat).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 8: AUDIT TRAIL */}
      {/* ===================================================================== */}
      {activeTab === 'AUDIT' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Security Audit Trail</h3>
                <p className="text-xs text-slate-500">Tamper-evident system actions and overrides log</p>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search audit logs..."
                  value={searchAudit}
                  onChange={(e) => setSearchAudit(e.target.value)}
                  className="pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none w-64"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-3 px-4 font-bold">Action</th>
                    <th className="py-3 px-4 font-bold">User / Role</th>
                    <th className="py-3 px-4 font-bold">Description</th>
                    <th className="py-3 px-4 font-bold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-bold font-mono text-purple-900">{log.action}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-800">{log.user_name || 'System'}</span>
                        <span className="ml-1.5 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                          {log.role}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{log.description}</td>
                      <td className="py-3 px-4 font-mono text-slate-400">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
