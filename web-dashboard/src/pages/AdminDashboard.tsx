import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { wsClient } from '../services/websocket';
import { ESP32Device, AuditLog, TimetableVersion, TimetableEntry } from '../types';
import {
  Users, Cpu, Clock, CheckCircle2, Radio, Search, RefreshCw, Key,
  Download, AlertTriangle, Calendar, RotateCcw, Save, Send,
  Zap, UserPlus, Monitor, Upload, GitCompare, Edit3, Smartphone, Trash2, FastForward,
  Activity, Wifi, ShieldCheck, Sparkles, Layers
} from 'lucide-react';
import { Card3D } from '../components/Card3D';
import { Hologram3D } from '../components/Hologram3D';
import { GlassSurface } from '../components/GlassSurface';

export const AdminDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<
    'OVERVIEW' | 'STUDENTS' | 'LIVE_ATTENDANCE' | 'MANUAL_OVERRIDE' | 'TIMETABLE' | 'ANALYTICS' | 'REPORTS' | 'DEVICES' | 'AUDIT'
  >('OVERVIEW');

  // Synchronize activeTab with URL pathname
  useEffect(() => {
    const path = location.pathname.toLowerCase();
    if (path.includes('/admin/devices')) {
      setActiveTab('DEVICES');
    } else if (path.includes('/admin/audit')) {
      setActiveTab('AUDIT');
    } else if (path.includes('/admin/students')) {
      setActiveTab('STUDENTS');
    } else if (path.includes('/admin/live')) {
      setActiveTab('LIVE_ATTENDANCE');
    } else if (path.includes('/admin/timetable')) {
      setActiveTab('TIMETABLE');
    } else if (path.includes('/admin/analytics')) {
      setActiveTab('ANALYTICS');
    } else if (path.includes('/admin/reports')) {
      setActiveTab('REPORTS');
    } else if (path.includes('/admin/override')) {
      setActiveTab('MANUAL_OVERRIDE');
    } else if (path === '/admin' || path === '/admin/') {
      setActiveTab('OVERVIEW');
    }
  }, [location.pathname]);

  const handleTabChange = (tabId: typeof activeTab) => {
    setActiveTab(tabId);
    const routeMap: Record<typeof activeTab, string> = {
      OVERVIEW: '/admin',
      STUDENTS: '/admin/students',
      LIVE_ATTENDANCE: '/admin/live',
      MANUAL_OVERRIDE: '/admin/override',
      TIMETABLE: '/admin/timetable',
      ANALYTICS: '/admin/analytics',
      REPORTS: '/admin/reports',
      DEVICES: '/admin/devices',
      AUDIT: '/admin/audit'
    };
    if (routeMap[tabId] && location.pathname !== routeMap[tabId]) {
      navigate(routeMap[tabId]);
    }
  };

  // Core State
  const [stats, setStats] = useState<any>(null);
  const [devices, setDevices] = useState<ESP32Device[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Classroom Projector Mode & Demo Speed
  const [projectorMode, setProjectorMode] = useState(false);
  const [timeSpeed, setTimeSpeed] = useState<number>(1);

  // Authoritative Time State
  const [currentTimeStr, setCurrentTimeStr] = useState<string>('--:--:--');
  const [currentDateStr, setCurrentDateStr] = useState<string>('2026-09-20');
  const [syncingTime, setSyncingTime] = useState(false);

  // Live Attendance Session State
  const [sessionData, setSessionData] = useState<any>(null);
  // Ref to always have latest sessionData in WS handlers without stale closure
  const sessionDataRef = useRef<any>(null);
  const [liveStats, setLiveStats] = useState<any>(null);
  const [countdown, setCountdown] = useState<number>(0);
  const [liveSearchQuery, setLiveSearchQuery] = useState('');

  // Student Management State
  const [studentsList, setStudentsList] = useState<any[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any | null>(null);
  const [studentForm, setStudentForm] = useState({
    serialNumber: '',
    name: '',
    registerNumber: '',
    className: 'ECE-C',
    password: '',
    status: 'ACTIVE'
  });

  // Manual Attendance Override Modal (Per Student with Mandatory Reason)
  const [manualModalStudent, setManualModalStudent] = useState<any | null>(null);
  const [viewingDeviceStudent, setViewingDeviceStudent] = useState<any | null>(null);
  const [manualStatus, setManualStatus] = useState<'PRESENT' | 'ABSENT' | 'EXCUSED'>('PRESENT');
  const [manualFirstSession, setManualFirstSession] = useState<'VERIFIED' | 'NOT_VERIFIED'>('VERIFIED');
  const [manualSecondSession, setManualSecondSession] = useState<'VERIFIED' | 'NOT_VERIFIED'>('VERIFIED');
  const [manualReason, setManualReason] = useState<string>('');

  // Temporary Session Activation Form State
  const [overridePeriod, setOverridePeriod] = useState<number>(2);
  const [overrideWindow, setOverrideWindow] = useState<'FIRST' | 'SECOND' | 'BOTH'>('FIRST');
  const [overrideDuration, setOverrideDuration] = useState<number>(5);
  const [overrideCustomDuration, setOverrideCustomDuration] = useState<string>('');
  const [overrideReason, setOverrideReason] = useState<string>('Admin temporary session window activation');
  const [overrideLoading, setOverrideLoading] = useState(false);

  // Timetable Editor, Import & Diff State
  const [activeTimetable, setActiveTimetable] = useState<any>(null);
  const [draftTimetable, setDraftTimetable] = useState<any>(null);
  const [versions, setVersions] = useState<TimetableVersion[]>([]);
  const [metadata, setMetadata] = useState<any>(null);
  const [gridEntries, setGridEntries] = useState<Record<string, Record<number, any>>>({});
  const [savingTimetable, setSavingTimetable] = useState(false);
  const [timetableMsg, setTimetableMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importContent, setImportContent] = useState<string>('');
  const [importPreview, setImportPreview] = useState<any | null>(null);
  const [diffResult, setDiffResult] = useState<any | null>(null);

  // Analytics & Heatmap State
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [heatmapData, setHeatmapData] = useState<any>(null);
  const [weeklyReport, setWeeklyReport] = useState<any>(null);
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

  // ESP32 Gateway Live Health State
  const [gatewayHealth, setGatewayHealth] = useState<any>(null);
  const [gatewayPeriod, setGatewayPeriod] = useState<any>(null);
  const [gatewayLoadingHealth, setGatewayLoadingHealth] = useState(false);
  const [gatewayLastRefresh, setGatewayLastRefresh] = useState<string>('');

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
      const results = await Promise.allSettled([
        api.getAdminStats(),
        api.getDevices(),
        api.getAuditLogs(100),
        api.getPeriods(),
        api.getTime(),
        api.getCurrentSession('class-ece-c', 2),
        api.getStudents('class-ece-c')
      ]);

      const [statsRes, devRes, auditRes, perRes, timeRes, sessRes, stuRes] = results;

      if (statsRes.status === 'fulfilled' && statsRes.value?.success) setStats(statsRes.value.stats);
      if (devRes.status === 'fulfilled' && devRes.value?.success) setDevices(devRes.value.data);
      if (auditRes.status === 'fulfilled' && auditRes.value?.success) setAuditLogs(auditRes.value.data);
      if (perRes.status === 'fulfilled' && perRes.value?.success) setPeriods(perRes.value.data);
      if (stuRes.status === 'fulfilled' && stuRes.value?.success) {
        setStudentsList(stuRes.value.data || stuRes.value.students || []);
      }

      if (timeRes.status === 'fulfilled' && timeRes.value?.success) {
        setCurrentTimeStr(timeRes.value.time);
        setCurrentDateStr(timeRes.value.date);
        if (timeRes.value.speedMultiplier) setTimeSpeed(timeRes.value.speedMultiplier);
      }

      if (sessRes.status === 'fulfilled' && sessRes.value?.success && sessRes.value.data) {
        const sData = sessRes.value.data;
        setSessionData(sData);
        sessionDataRef.current = sData;
        setCountdown(sData.remainingSeconds || 0);
        if (sData.session) {
          try {
            const statsResLive = await api.getLiveSessionStats(sData.session.id);
            if (statsResLive?.success) setLiveStats(statsResLive.data);
          } catch (liveErr) {
            console.warn('Failed to load live session stats:', liveErr);
          }
        } else if (sData.counts) {
          setLiveStats(sData.counts);
        }
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadStudents = async () => {
    try {
      const res = await api.getStudents('class-ece-c');
      if (res.success) setStudentsList(res.data || res.students || []);
    } catch (err) {
      console.error('Failed to load students:', err);
    }
  };

  const loadGatewayHealth = async () => {
    setGatewayLoadingHealth(true);
    try {
      const [healthRes, periodRes] = await Promise.all([
        api.getEsp32Health(),
        api.getEsp32CurrentPeriod()
      ]);
      setGatewayHealth(healthRes);
      if (periodRes.success) setGatewayPeriod(periodRes);
      setGatewayLastRefresh(new Date().toLocaleTimeString());
    } catch (err) {
      console.error('Failed to fetch gateway health:', err);
    } finally {
      setGatewayLoadingHealth(false);
    }
  };

  // =========================================================================
  // Load Timetable Data & Diff
  // =========================================================================
  const loadTimetableData = async () => {
    try {
      const [ttRes, draftRes, verRes, metaRes, diffRes, perRes] = await Promise.all([
        api.getActiveTimetable('class-ece-c'),
        api.getTimetableDraft('class-ece-c'),
        api.getTimetableVersions('class-ece-c'),
        api.getTimetableMetadata(),
        api.getTimetableDiff('class-ece-c'),
        api.getPeriods()
      ]);

      if (ttRes.success) setActiveTimetable(ttRes.data);
      if (draftRes.success) setDraftTimetable(draftRes.data);
      if (verRes.success) setVersions(verRes.data);
      if (metaRes.success) setMetadata(metaRes.data);
      if (diffRes.success) setDiffResult(diffRes.data);
      if (perRes.success) setPeriods(perRes.data);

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
  // Load Analytics, Heatmap & Weekly Report
  // =========================================================================
  const loadAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const [res, hmRes, wkRes] = await Promise.all([
        api.getAnalytics({ classId: 'class-ece-c', timeRange: analyticsRange }),
        api.getHeatmap('class-ece-c', filterDate || undefined),
        api.getWeeklyReport('class-ece-c')
      ]);
      if (res.success) setAnalyticsData(res.data);
      if (hmRes.success) setHeatmapData(hmRes.data);
      if (wkRes.success) setWeeklyReport(wkRes.data);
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

    const clockInterval = setInterval(() => {
      setCurrentTimeStr((prev) => {
        if (!prev || !prev.includes(':')) return prev;
        const [h, m, s] = prev.split(':').map(Number);
        let sec = s + timeSpeed;
        let min = m + Math.floor(sec / 60);
        sec = sec % 60;
        let hour = (h + Math.floor(min / 60)) % 24;
        min = min % 60;
        return [
          String(hour).padStart(2, '0'),
          String(min).padStart(2, '0'),
          String(sec).padStart(2, '0')
        ].join(':');
      });

      setCountdown((c) => (c > 0 ? Math.max(0, c - 1) : 0));
    }, 1000);

    const unsubAttendance = wsClient.on('ATTENDANCE_MARKED', () => {
      // Use ref instead of closure to always read the latest sessionData
      const currentSessionId = sessionDataRef.current?.session?.id;
      if (currentSessionId) {
        api.getLiveSessionStats(currentSessionId).then((statsRes) => {
          if (statsRes.success) setLiveStats(statsRes.data);
        });
      } else {
        loadData();
      }
    });

    const unsubSession = wsClient.on('SESSION_STATE_CHANGED', () => {
      api.getCurrentSession('class-ece-c', 2).then((res) => {
        if (res.success && res.data) {
          setSessionData(res.data);
          sessionDataRef.current = res.data;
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
  }, [timeSpeed]);

  useEffect(() => {
    if (activeTab === 'STUDENTS') loadStudents();
    if (activeTab === 'LIVE_ATTENDANCE') {
      const sid = sessionDataRef.current?.session?.id;
      if (sid) {
        api.getLiveSessionStats(sid).then((res) => {
          if (res?.success) setLiveStats(res.data);
        }).catch(err => console.warn('Failed to load live session stats:', err));
      } else {
        api.getCurrentSession('class-ece-c', 2).then((res) => {
          if (res?.success && res.data?.session?.id) {
            setSessionData(res.data);
            sessionDataRef.current = res.data;
            api.getLiveSessionStats(res.data.session.id).then((lRes) => {
              if (lRes?.success) setLiveStats(lRes.data);
            });
          }
        });
      }
    }
    if (activeTab === 'TIMETABLE') loadTimetableData();
    if (activeTab === 'ANALYTICS') loadAnalytics();
    if (activeTab === 'REPORTS') loadFilteredRecords();
    if (activeTab === 'DEVICES') loadGatewayHealth();
  }, [activeTab]);

  // Auto-refresh live attendance every 5 seconds while LIVE_ATTENDANCE tab is open
  useEffect(() => {
    if (activeTab !== 'LIVE_ATTENDANCE') return;
    const interval = setInterval(() => {
      const sid = sessionDataRef.current?.session?.id;
      if (sid) {
        api.getLiveSessionStats(sid).then((res) => {
          if (res?.success) setLiveStats(res.data);
        }).catch(() => {});
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [activeTab]);

  // Auto-refresh gateway health every 15 seconds while DEVICES tab is open
  useEffect(() => {
    if (activeTab !== 'DEVICES') return;
    const interval = setInterval(() => loadGatewayHealth(), 15000);
    return () => clearInterval(interval);
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'ANALYTICS') loadAnalytics();
  }, [analyticsRange, filterDate]);

  useEffect(() => {
    if (activeTab === 'REPORTS') loadFilteredRecords();
  }, [filterDate, filterPeriod, filterStatus, filterMode]);

  // =========================================================================
  // Time Synchronization & Demo Speed Actions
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
      }
    } catch (err: any) {
      alert(`Time sync error: ${err.message}`);
    } finally {
      setSyncingTime(false);
    }
  };

  const handleToggleSpeed = async () => {
    const nextSpeed = timeSpeed === 1 ? 10 : 1;
    try {
      await api.setTimeSpeed(nextSpeed);
      setTimeSpeed(nextSpeed);
    } catch (err: any) {
      alert(`Failed to change simulation speed: ${err.message}`);
    }
  };

  // =========================================================================
  // Student CRUD, Password Reset & Device Binding Reset
  // =========================================================================
  const handleOpenCreateStudent = () => {
    setEditingStudent(null);
    setStudentForm({
      serialNumber: String(studentsList.length + 1),
      name: '',
      registerNumber: `25EC${String(studentsList.length + 1).padStart(3, '0')}`,
      className: 'ECE-C',
      password: 'Demo@123',
      status: 'ACTIVE'
    });
    setShowStudentModal(true);
  };

  const handleOpenEditStudent = (stu: any) => {
    setEditingStudent(stu);
    setStudentForm({
      serialNumber: String(stu.serialNumber || stu.roll_number || ''),
      name: stu.name || '',
      registerNumber: stu.registerNumber || stu.student_id || '',
      className: stu.className || stu.class_name || 'ECE-C',
      password: '',
      status: stu.accountStatus || (stu.is_active === 0 ? 'DISABLED' : 'ACTIVE')
    });
    setShowStudentModal(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingStudent) {
        await api.updateStudent(editingStudent.student_id || editingStudent.id, {
          serialNumber: Number(studentForm.serialNumber),
          name: studentForm.name,
          registerNumber: studentForm.registerNumber,
          status: studentForm.status,
          ...(studentForm.password ? { password: studentForm.password } : {})
        });
      } else {
        await api.createStudent({
          serialNumber: Number(studentForm.serialNumber),
          name: studentForm.name,
          registerNumber: studentForm.registerNumber,
          classId: 'class-ece-c',
          password: studentForm.password || 'Demo@123',
          status: studentForm.status
        });
      }
      setShowStudentModal(false);
      await loadStudents();
      const auditRes = await api.getAuditLogs(100);
      if (auditRes.success) setAuditLogs(auditRes.data);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleResetPassword = async (stu: any) => {
    const newPass = prompt(`Enter new password for ${stu.student_id || stu.registerNumber} (${stu.name}):`, 'Demo@123');
    if (!newPass) return;
    try {
      await api.resetStudentPassword(stu.student_id || stu.id, newPass);
      alert(`Password reset for ${stu.name}.`);
      const auditRes = await api.getAuditLogs(100);
      if (auditRes.success) setAuditLogs(auditRes.data);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleResetDevice = async (stu: any) => {
    const regNo = stu.registerNumber || stu.student_id || stu.id;
    const reason = prompt(
      `Revoke cryptographic device binding for ${stu.name} (${regNo}) so they can register a new phone?\n\nOptional reason:`,
      'Student changed or reset phone'
    );
    if (reason === null) return;
    try {
      await api.revokeStudentDevice(regNo, reason || 'Admin revoked device binding');
      await loadStudents();
      const auditRes = await api.getAuditLogs(100);
      if (auditRes.success) setAuditLogs(auditRes.data);
      if (viewingDeviceStudent && (viewingDeviceStudent.registerNumber || viewingDeviceStudent.student_id) === regNo) {
        setViewingDeviceStudent(null);
      }
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleDeleteStudent = async (stu: any) => {
    if (!confirm(`Deactivate student ${stu.name} (${stu.student_id})?`)) return;
    try {
      await api.deleteStudent(stu.student_id || stu.id);
      await loadStudents();
    } catch (err: any) {
      alert(err.message);
    }
  };

  // =========================================================================
  // Manual Student Attendance Override (with Mandatory Reason)
  // =========================================================================
  const handleSaveManualStudentAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualModalStudent) return;
    if (manualReason.trim().length < 3) {
      alert('A mandatory audit reason (at least 3 characters) is required.');
      return;
    }
    try {
      await api.manualStudentAttendance({
        studentId: manualModalStudent.studentId || manualModalStudent.student_id,
        classId: 'class-ece-c',
        period: sessionData?.periodNumber || 2,
        status: manualStatus,
        firstSession: manualFirstSession,
        secondSession: manualSecondSession,
        reason: manualReason.trim()
      });
      setManualModalStudent(null);
      setManualReason('');
      await loadData();
    } catch (err: any) {
      alert(err.message);
    }
  };

  // =========================================================================
  // Temporary Session Window Activation Handlers
  // =========================================================================
  const handleActivateManual = async () => {
    const finalDuration = overrideCustomDuration ? parseInt(overrideCustomDuration, 10) : overrideDuration;
    if (isNaN(finalDuration) || finalDuration <= 0) {
      alert('Please provide a valid duration in minutes.');
      return;
    }

    const tStart = performance.now();
    setOverrideLoading(true);
    try {
      const res = await api.activateManualSession({
        classId: 'class-ece-c',
        periodNumber: overridePeriod,
        durationMinutes: finalDuration,
        window: overrideWindow,
        reason: overrideReason
      });
      const elapsed = Math.round(performance.now() - tStart);
      console.log(`[PERF] Admin manual session activation: ${elapsed}ms`);
      if (res.success) {
        // Immediately apply authoritative session data without waiting for auxiliary stats
        setSessionData(res.data);
        setCountdown(res.data.remainingSeconds || finalDuration * 60);

        // Fetch live stats in background non-blockingly
        if (res.data.session?.id) {
          api.getLiveSessionStats(res.data.session.id)
            .then(statsRes => {
              if (statsRes.success) setLiveStats(statsRes.data);
            })
            .catch(err => console.warn('Background stats fetch error:', err));
        }
      }
    } catch (err: any) {
      alert(`Failed to activate session window: ${err.message}`);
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
      }
    } catch (err: any) {
      alert(`Failed to extend session: ${err.message}`);
    }
  };

  const handleCloseManual = async () => {
    if (!sessionData?.session?.id) return;
    if (!confirm('Close and finalize this attendance session?')) return;
    try {
      const res = await api.closeManualSession(sessionData.session.id);
      if (res.success) {
        setSessionData(res.data);
        setCountdown(0);
      }
    } catch (err: any) {
      alert(`Failed to close session: ${err.message}`);
    }
  };

  // =========================================================================
  // Timetable Editor & Import Actions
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

  // Internal helper: saves draft entries without touching savingTimetable flag
  const saveDraftEntries = async () => {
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
  };

  const handleSaveDraft = async () => {
    setSavingTimetable(true);
    setTimetableMsg(null);
    try {
      await saveDraftEntries();
      setTimetableMsg({ type: 'success', text: 'Timetable draft saved! Review Version Diff below before publishing.' });
      await loadTimetableData();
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
      // Use internal helper so it doesn't reset savingTimetable in its own finally
      await saveDraftEntries();
      const res = await api.publishTimetable('class-ece-c');
      if (res.success) {
        setTimetableMsg({
          type: 'success',
          text: `Timetable published as Version ${res.data.version.version_number}! Active immediately.`
        });
        await loadTimetableData();
      }
    } catch (err: any) {
      setTimetableMsg({ type: 'error', text: err.message || 'Failed to publish timetable' });
    } finally {
      setSavingTimetable(false);
    }
  };

  const handleValidateImport = async (autoSaveDraft = false, autoPublish = false) => {
    if (!importContent.trim()) {
      alert('Paste CSV or JSON timetable content first.');
      return;
    }
    try {
      const res = await api.importTimetable({
        classId: 'class-ece-c',
        format: importFormat,
        content: importContent,
        autoSaveDraft,
        autoPublish
      });
      setImportPreview(res.data);
      if (autoSaveDraft || autoPublish) {
        setTimetableMsg({ type: 'success', text: res.message });
        await loadTimetableData();
      }
    } catch (err: any) {
      alert(`Import validation failed: ${err.message}`);
    }
  };

  const handleUpdatePeriodTiming = async (p: any, start_time: string, end_time: string) => {
    try {
      await api.updatePeriod(p.id, { name: p.name, start_time, end_time, is_break: p.is_break });
      await loadTimetableData();
    } catch (err: any) {
      alert(err.message);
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
    const studentCode = r.student_code || r.student_id || '';
    return (
      studentCode.toLowerCase().includes(q) ||
      (r.student_name && r.student_name.toLowerCase().includes(q))
    );
  });

  // =========================================================================
  // CLASSROOM PROJECTOR MODE (Full-Screen High-Contrast Live Display)
  // =========================================================================
  if (projectorMode) {
    return (
      <div className="min-h-screen bg-slate-950 text-white p-8 flex flex-col justify-between relative overflow-hidden select-none">
        {/* Ambient 3D Neon Glow Backdrops */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-purple-600/20 rounded-full blur-3xl pointer-events-none animate-pulse-glow" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-sky-600/20 rounded-full blur-3xl pointer-events-none animate-pulse-glow" />

        {/* Top Floating Glass Header */}
        <div className="relative z-10 flex items-center justify-between border border-slate-800/80 glass-panel-dark px-8 py-6 rounded-3xl shadow-3d-dark">
          <div>
            <div className="flex items-center gap-3">
              <span className="px-4 py-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-black text-sm uppercase tracking-widest shadow-sm flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                Classroom Projector Mode • ECE-C
              </span>
              <span className="px-4 py-1.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/40 font-bold text-sm">
                Window: {sessionData?.activeWindow || sessionData?.session?.active_window || 'BOTH'}
              </span>
            </div>
            <h1 className="text-5xl font-black mt-4 tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-sky-200">
              Period {sessionData?.periodNumber || 2}: {sessionData?.session?.subject_name || 'Electronic Circuits'}
            </h1>
            <p className="text-xl text-slate-400 mt-2 font-medium">
              {sessionData?.session?.teacher_name || 'Prof. S. Meenakshi'} • Connect Wi-Fi:{' '}
              <span className="font-mono text-emerald-400 font-bold">SMART-ATTENDANCE</span>
            </p>
          </div>

          <div className="text-right space-y-3">
            <div className="text-6xl font-mono font-black text-sky-400 tracking-wider drop-shadow-[0_0_20px_rgba(56,189,248,0.5)]">
              {currentTimeStr}
            </div>
            {countdown > 0 && (
              <div className="text-2xl font-mono font-bold text-amber-400 flex items-center justify-end gap-2">
                <Clock className="w-6 h-6 animate-spin-slow text-amber-400" />
                Window Closes In: {formatCountdown(countdown)}
              </div>
            )}
            <button
              onClick={() => setProjectorMode(false)}
              className="btn-3d px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-bold border border-slate-700 shadow-lg text-slate-200"
            >
              Exit Projector View
            </button>
          </div>
        </div>

        {/* 3D KPI Pods Grid */}
        <div className="relative z-10 grid grid-cols-3 gap-8 my-8 perspective-1000">
          <Card3D maxTilt={10} glareOpacity={0.25} className="h-full">
            <div className="h-full bg-gradient-to-br from-emerald-950/80 via-slate-900/90 to-slate-950 border-2 border-emerald-500/50 rounded-3xl p-8 text-center shadow-2xl relative overflow-hidden flex flex-col justify-center">
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
              <div className="text-lg font-black text-emerald-300 uppercase tracking-widest flex items-center justify-center gap-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 animate-pulse" />
                Present
              </div>
              <div className="text-8xl font-black text-emerald-400 mt-4 tracking-tighter drop-shadow-[0_10px_25px_rgba(16,185,129,0.35)]">
                {liveStats?.present ?? 0}
              </div>
            </div>
          </Card3D>

          <Card3D maxTilt={10} glareOpacity={0.25} className="h-full">
            <div className="h-full bg-gradient-to-br from-rose-950/80 via-slate-900/90 to-slate-950 border-2 border-rose-500/50 rounded-3xl p-8 text-center shadow-2xl relative overflow-hidden flex flex-col justify-center">
              <div className="absolute top-0 right-0 w-32 h-32 bg-rose-500/10 rounded-full blur-2xl pointer-events-none" />
              <div className="text-lg font-black text-rose-300 uppercase tracking-widest flex items-center justify-center gap-2">
                <AlertTriangle className="w-6 h-6 text-rose-400" />
                Pending / Absent
              </div>
              <div className="text-8xl font-black text-rose-400 mt-4 tracking-tighter drop-shadow-[0_10px_25px_rgba(244,63,94,0.35)]">
                {liveStats?.absent ?? 0}
              </div>
            </div>
          </Card3D>

          <Card3D maxTilt={10} glareOpacity={0.25} className="h-full">
            <div className="h-full bg-gradient-to-br from-sky-950/80 via-slate-900/90 to-slate-950 border-2 border-sky-500/50 rounded-3xl p-8 text-center shadow-2xl relative overflow-hidden flex flex-col justify-center">
              <div className="absolute top-0 right-0 w-32 h-32 bg-sky-500/10 rounded-full blur-2xl pointer-events-none" />
              <div className="text-lg font-black text-sky-300 uppercase tracking-widest flex items-center justify-center gap-2">
                <Activity className="w-6 h-6 text-sky-400 animate-pulse" />
                Attendance Rate
              </div>
              <div className="text-8xl font-black text-sky-400 mt-4 tracking-tighter drop-shadow-[0_10px_25px_rgba(14,165,233,0.35)]">
                {liveStats?.percentage ?? 0}%
              </div>
            </div>
          </Card3D>
        </div>

        {/* 3D Student Grid Display */}
        <div className="relative z-10 bg-slate-900/90 border border-slate-800/90 rounded-3xl p-6 shadow-3d-dark backdrop-blur-xl">
          <div className="text-sm font-black text-slate-300 uppercase tracking-wider mb-4 flex items-center justify-between">
            <span>Live Two-Stage Student Verification Grid (58 Students)</span>
            <span className="text-xs font-mono text-emerald-400 font-normal">● Live WebSocket Streaming</span>
          </div>
          <div className="grid grid-cols-6 sm:grid-cols-10 gap-2.5">
            {(liveStats?.students || []).map((s: any) => (
              <div
                key={s.studentId}
                className={`p-2.5 rounded-xl text-center font-mono text-xs font-bold border transition-all duration-300 hover:scale-105 shadow-sm ${
                  s.status === 'PRESENT'
                    ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
                    : 'bg-slate-800/80 border-slate-700/80 text-slate-400'
                }`}
              >
                {s.studentId}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Header Card with Clean Hardware Status, Dynamic Clock & Controls */}
      <GlassSurface variant="panel" blur="lg" className="p-6 sm:p-7 text-white border border-white/10 shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div className="hidden sm:flex flex-shrink-0">
              <Hologram3D size={52} />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  <span className="text-xs font-bold uppercase tracking-wider">Admin Control Center</span>
                </div>
                <span className="flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  100% Offline Classroom Gateway
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Smart Attendance Management Console
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 max-w-2xl font-normal leading-relaxed">
                Two-Stage Attendance Verification • Android Keystore ECDSA P-256 • Immutable Timetable Versions
              </p>
            </div>
          </div>

          {/* Authoritative Time & Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 bg-white/5 backdrop-blur-md p-3 rounded-2xl border border-white/10 shadow-lg flex-shrink-0">
            <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
              <Clock className="w-5 h-5" />
            </div>
            <div className="text-right pr-2">
              <div className="text-2xl font-mono font-bold text-sky-300 tracking-wider">
                {currentTimeStr}
              </div>
              <div className="text-[11px] text-slate-400 font-medium">
                {currentDateStr} • {timeSpeed > 1 ? `DEMO ${timeSpeed}x SPEED` : 'Classroom RTC'}
              </div>
            </div>
            <button
              onClick={handleSyncTime}
              disabled={syncingTime}
              className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold transition flex items-center gap-1.5 shadow-md border border-sky-400/30 text-white"
              title="Synchronize system clock with browser local time"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingTime ? 'animate-spin' : ''}`} />
              Sync Time
            </button>
            <button
              onClick={handleToggleSpeed}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 border ${
                timeSpeed > 1
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
              }`}
              title="Toggle 10x Demo Time Simulation Speed"
            >
              <FastForward className="w-3.5 h-3.5" />
              {timeSpeed > 1 ? '10x Speed ON' : '1x Speed'}
            </button>
            <button
              onClick={() => setProjectorMode(true)}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold transition flex items-center gap-1.5 shadow-md border border-indigo-400/30 text-white"
              title="Open Full-Screen Classroom Projector View"
            >
              <Monitor className="w-3.5 h-3.5 text-indigo-200" />
              Projector
            </button>
          </div>
        </div>
      </GlassSurface>

      {/* Primary Navigation Tabs */}
      <GlassSurface variant="subtle" blur="md" className="p-1.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
        {[
          { id: 'OVERVIEW', label: 'Overview' },
          { id: 'STUDENTS', label: loading ? 'Students (…)' : `Students (${studentsList.length})` },
          { id: 'LIVE_ATTENDANCE', label: 'Two-Stage Live Attendance' },
          { id: 'MANUAL_OVERRIDE', label: 'Temp Session Window' },
          { id: 'TIMETABLE', label: 'Timetable & Import' },
          { id: 'ANALYTICS', label: 'Heatmap & Shortage' },
          { id: 'REPORTS', label: 'Reports & 6-Col CSV' },
          { id: 'DEVICES', label: loading ? 'ESP32 Health (…)' : `ESP32 Health (${devices.length})` },
          { id: 'AUDIT', label: 'Audit Logs' }
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id as any)}
              className={`px-3.5 py-2 rounded-xl font-semibold transition-all ${
                isActive
                  ? 'bg-sky-500/25 text-sky-200 border border-sky-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </GlassSurface>

      {/* ===================================================================== */}
      {/* TAB 1: OVERVIEW */}
      {/* ===================================================================== */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-6 animate-tab-enter">
          {sessionData && (
            <div
              className={`rounded-3xl p-6 border flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-3d relative overflow-hidden transition-all ${
                sessionData.status === 'ACTIVE'
                  ? 'bg-gradient-to-r from-emerald-50/90 via-teal-50/70 to-emerald-100/80 border-emerald-300'
                  : sessionData.status === 'PAUSED'
                  ? 'bg-gradient-to-r from-amber-50/90 via-orange-50/70 to-amber-100/80 border-amber-300'
                  : 'bg-gradient-to-r from-slate-50 via-slate-100 to-slate-200 border-slate-300'
              }`}
            >
              <div className="flex items-center gap-4 relative z-10">
                <div
                  className={`p-3.5 rounded-2xl shadow-md ${
                    sessionData.status === 'ACTIVE'
                      ? 'bg-emerald-600 text-white shadow-emerald-600/30 animate-pulse-glow'
                      : sessionData.status === 'PAUSED'
                      ? 'bg-amber-500 text-white shadow-amber-500/30'
                      : 'bg-slate-500 text-white'
                  }`}
                >
                  <Radio className="w-6 h-6 animate-pulse" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-lg bg-white/90 shadow-sm border border-slate-200 text-slate-800">
                      Period {sessionData.periodNumber || 2}
                    </span>
                    <span
                      className={`text-xs font-black uppercase tracking-wider px-3 py-1 rounded-lg shadow-sm ${
                        sessionData.status === 'ACTIVE'
                          ? 'bg-emerald-200 text-emerald-950 border border-emerald-300'
                          : sessionData.status === 'PAUSED'
                          ? 'bg-amber-200 text-amber-950 border border-amber-300'
                          : 'bg-slate-200 text-slate-800'
                      }`}
                    >
                      {sessionData.status}
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-lg bg-sky-100/90 text-sky-900 border border-sky-200 shadow-sm">
                      Window: {sessionData.activeWindow || sessionData.session?.active_window || 'BOTH'}
                    </span>
                  </div>
                  <div className="text-base font-bold text-slate-900 mt-1.5 flex items-center gap-2">
                    <span>{sessionData.session?.subject_name || 'Digital Logic Design'}</span>
                    <span className="text-slate-500 font-medium text-xs">
                      ({sessionData.session?.teacher_name || 'Prof. S. Meenakshi'})
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 relative z-10">
                {sessionData.status === 'ACTIVE' && countdown > 0 && (
                  <div className="text-right bg-white/80 backdrop-blur-sm px-4 py-2 rounded-2xl border border-emerald-200 shadow-sm">
                    <div className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">Window Expires In</div>
                    <div className="text-2xl font-mono font-black text-amber-600 drop-shadow-sm">
                      {formatCountdown(countdown)}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => handleTabChange('MANUAL_OVERRIDE')}
                  className="btn-3d px-4 py-2.5 bg-gradient-to-b from-purple-800 to-purple-950 hover:from-purple-700 hover:to-purple-900 text-white text-xs font-bold rounded-xl shadow-lg shadow-purple-950/30 flex items-center gap-1.5 border-t border-purple-400/40"
                >
                  <Zap className="w-4 h-4 text-purple-300" />
                  Activate Session Window
                </button>
              </div>
            </div>
          )}

          {/* KPI Cards Grid with Interactive 3D Perspective Tilt & Continuous Levitation */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 perspective-1000">
            {/* Card 1: Total Students */}
            <Card3D maxTilt={12} floatClass="float-card-1" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-4 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-xl group-hover:bg-purple-500/10 transition-colors pointer-events-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Students</span>
                  <div className="p-2 rounded-xl bg-purple-50 text-purple-700 border border-purple-100 group-hover:scale-110 group-hover:rotate-6 transition-transform">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="my-2">
                  <div className="text-3xl font-black text-slate-900 tracking-tight">
                    {studentsList.length || stats?.totalStudents || 58}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-medium">Class ECE-C</div>
                </div>
                <div className="h-1.5 w-full bg-purple-100 rounded-full overflow-hidden">
                  <div className="h-full bg-purple-600 rounded-full w-full" />
                </div>
              </div>
            </Card3D>

            {/* Card 2: Active Accounts */}
            <Card3D maxTilt={12} floatClass="float-card-2" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-4 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl group-hover:bg-emerald-500/10 transition-colors pointer-events-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Active Accounts</span>
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 group-hover:scale-110 group-hover:rotate-6 transition-transform">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                </div>
                <div className="my-2">
                  <div className="text-3xl font-black text-emerald-600 tracking-tight">
                    {studentsList.filter((s) => s.is_active !== 0 && s.accountStatus !== 'DISABLED').length || 58}
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-1 font-medium">Biometric Enabled</div>
                </div>
                <div className="h-1.5 w-full bg-emerald-100 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full w-full animate-pulse" />
                </div>
              </div>
            </Card3D>

            {/* Card 3: Present Now */}
            <Card3D maxTilt={12} floatClass="float-card-3" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-4 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-sky-500/5 rounded-full blur-xl group-hover:bg-sky-500/10 transition-colors pointer-events-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Present Now</span>
                  <div className="p-2 rounded-xl bg-sky-50 text-sky-700 border border-sky-100 group-hover:scale-110 group-hover:rotate-6 transition-transform">
                    <Activity className="w-4 h-4" />
                  </div>
                </div>
                <div className="my-2">
                  <div className="text-3xl font-black text-sky-600 tracking-tight">
                    {liveStats?.present ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-medium">Current Period</div>
                </div>
                <div className="h-1.5 w-full bg-sky-100 rounded-full overflow-hidden">
                  <div className="h-full bg-sky-500 rounded-full transition-all duration-500" style={{ width: `${liveStats?.percentage ?? 0}%` }} />
                </div>
              </div>
            </Card3D>

            {/* Card 4: Faculty Teachers */}
            <Card3D maxTilt={12} floatClass="float-card-4" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-4 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-500/5 rounded-full blur-xl group-hover:bg-indigo-500/10 transition-colors pointer-events-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Faculty Teachers</span>
                  <div className="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-100 group-hover:scale-110 group-hover:rotate-6 transition-transform">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="my-2">
                  <div className="text-3xl font-black text-slate-900 tracking-tight">
                    {stats?.totalTeachers || 6}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-medium">ECE Department</div>
                </div>
                <div className="h-1.5 w-full bg-indigo-100 rounded-full overflow-hidden">
                  <div className="h-full bg-indigo-500 rounded-full w-full" />
                </div>
              </div>
            </Card3D>

            {/* Card 5: ESP32 Gateway */}
            <Card3D maxTilt={12} floatClass="float-card-5" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-4 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl group-hover:bg-emerald-500/10 transition-colors pointer-events-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">ESP32 Gateway</span>
                  <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 group-hover:scale-110 group-hover:rotate-6 transition-transform">
                    <Cpu className="w-4 h-4" />
                  </div>
                </div>
                <div className="my-2">
                  <div className="text-3xl font-black text-emerald-600 tracking-tight flex items-center gap-2">
                    <span>{devices.length || 1}</span>
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-1 font-medium">{gatewayHealth?.ipAddress || 'attendance.ecec'} (Online)</div>
                </div>
                <div className="h-1.5 w-full bg-emerald-100 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full w-full" />
                </div>
              </div>
            </Card3D>

            {/* Card 6: Timetable Version */}
            <Card3D maxTilt={12} floatClass="float-card-6" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-4 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-xl group-hover:bg-purple-500/10 transition-colors pointer-events-none" />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Timetable Version</span>
                  <div className="p-2 rounded-xl bg-purple-50 text-purple-700 border border-purple-100 group-hover:scale-110 group-hover:rotate-6 transition-transform">
                    <Layers className="w-4 h-4" />
                  </div>
                </div>
                <div className="my-2">
                  <div className="text-3xl font-black text-purple-900 tracking-tight">
                    v{activeTimetable?.version?.version_number || 1}.0
                  </div>
                  <div className="text-[11px] text-purple-700 mt-1 font-medium">Status: PUBLISHED</div>
                </div>
                <div className="h-1.5 w-full bg-purple-100 rounded-full overflow-hidden">
                  <div className="h-full bg-purple-600 rounded-full w-full" />
                </div>
              </div>
            </Card3D>
          </div>

          {/* Quick Actions & 3D Interactive Gateway Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 perspective-1000">
            {/* Quick Actions Card with Tactile 3D Buttons */}
            <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-3d space-y-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <div className="p-2 rounded-xl bg-purple-100 text-purple-700">
                  <Zap className="w-4 h-4" />
                </div>
                <span>Quick Classroom Controls</span>
              </h3>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  onClick={() => {
                    setOverridePeriod(2);
                    setOverrideWindow('FIRST');
                    setOverrideDuration(5);
                    handleTabChange('MANUAL_OVERRIDE');
                  }}
                  className="btn-3d p-3.5 bg-gradient-to-br from-purple-50 to-purple-100/60 hover:from-purple-100 hover:to-purple-200/80 border border-purple-200/80 rounded-2xl text-left transition shadow-sm group"
                >
                  <div className="text-xs font-bold text-purple-900 group-hover:text-purple-950">Open 1st Session (5m)</div>
                  <div className="text-[11px] text-purple-700 mt-1">First 5 mins check-in window</div>
                </button>

                <button
                  onClick={() => {
                    setOverridePeriod(2);
                    setOverrideWindow('SECOND');
                    setOverrideDuration(5);
                    handleTabChange('MANUAL_OVERRIDE');
                  }}
                  className="btn-3d p-3.5 bg-gradient-to-br from-sky-50 to-sky-100/60 hover:from-sky-100 hover:to-sky-200/80 border border-sky-200/80 rounded-2xl text-left transition shadow-sm group"
                >
                  <div className="text-xs font-bold text-sky-900 group-hover:text-sky-950">Open 2nd Session (5m)</div>
                  <div className="text-[11px] text-sky-700 mt-1">Last 5 mins check-in window</div>
                </button>

                <button
                  onClick={() => handleTabChange('STUDENTS')}
                  className="btn-3d p-3.5 bg-gradient-to-br from-slate-50 to-slate-100/60 hover:from-slate-100 hover:to-slate-200/80 border border-slate-200/80 rounded-2xl text-left transition shadow-sm group"
                >
                  <div className="text-xs font-bold text-slate-900 group-hover:text-slate-950">Manage Students</div>
                  <div className="text-[11px] text-slate-500 mt-1">CRUD, Passwords, Device Binding</div>
                </button>

                <a
                  href={api.exportFilteredCsvUrl({ classId: 'class-ece-c' })}
                  download
                  className="btn-3d p-3.5 bg-gradient-to-br from-emerald-50 to-emerald-100/60 hover:from-emerald-100 hover:to-emerald-200/80 border border-emerald-200/80 rounded-2xl text-left transition shadow-sm block group"
                >
                  <div className="text-xs font-bold text-emerald-900 group-hover:text-emerald-950">Export 6-Column CSV</div>
                  <div className="text-[11px] text-emerald-700 mt-1">Serial, Name, RegNo, Class, S1, S2</div>
                </a>
              </div>
            </div>

            {/* Futuristic 3D ESP32 Gateway Node Card with Live Radar Visualizer */}
            <Card3D maxTilt={8} glareOpacity={0.2}>
              <div className="h-full bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 border border-slate-800 text-white rounded-3xl p-6 shadow-3d-dark relative overflow-hidden space-y-4 flex flex-col justify-between">
                <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      <Cpu className="w-5 h-5 animate-pulse" />
                    </div>
                    <span>ESP32 Hardware Gateway Node</span>
                  </h3>
                  <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1.5 shadow-sm">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping"></span>
                    ACTIVE AP
                  </span>
                </div>

                {/* Interactive 3D Radar Visualizer & Hardware Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-1">
                  {/* Radar Graphic */}
                  <div className="relative w-36 h-36 mx-auto rounded-full border-2 border-emerald-500/30 flex items-center justify-center bg-slate-950/80 shadow-inner overflow-hidden">
                    {/* Concentric Grid Rings */}
                    <div className="absolute w-24 h-24 rounded-full border border-emerald-500/20" />
                    <div className="absolute w-12 h-12 rounded-full border border-emerald-500/20" />
                    {/* Crosshairs */}
                    <div className="absolute inset-0 border-t border-b border-emerald-500/10 top-1/2 -translate-y-1/2 w-full h-0" />
                    <div className="absolute inset-0 border-l border-r border-emerald-500/10 left-1/2 -translate-x-1/2 h-full w-0" />
                    {/* Rotating Radar Scanner Sweep */}
                    <div className="absolute inset-0 rounded-full radar-scanner pointer-events-none">
                      <div className="w-1/2 h-1/2 bg-gradient-to-br from-emerald-400/40 to-transparent origin-bottom-right" />
                    </div>
                    {/* Central Pulsing Node */}
                    <div className="relative z-10 w-4 h-4 rounded-full bg-emerald-400 shadow-glow-emerald animate-pulse flex items-center justify-center">
                      <Wifi className="w-2.5 h-2.5 text-slate-950" />
                    </div>
                    {/* Expanding Wi-Fi Wave */}
                    <div className="absolute w-20 h-20 rounded-full border border-emerald-400/40 wifi-wave-pulse pointer-events-none" />
                  </div>

                  {/* Hardware Telemetry Specs */}
                  <div className="space-y-2 text-xs font-medium">
                    <div className="flex justify-between py-1 border-b border-slate-800">
                      <span className="text-slate-400">Network Hostname:</span>
                      <span className="font-mono font-bold text-emerald-300">attendance.ecec</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800">
                      <span className="text-slate-400">Gateway IP:</span>
                      <span className="font-mono font-bold text-sky-400">{gatewayHealth?.ipAddress || 'attendance.ecec'}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800">
                      <span className="text-slate-400">Biometric Engine:</span>
                      <span className="font-bold text-purple-300">Android Biometric</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-400">LAN Dependency:</span>
                      <span className="font-bold text-emerald-400">ZERO CLOUD • OFFLINE</span>
                    </div>
                  </div>
                </div>
              </div>
            </Card3D>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: STUDENT ACCOUNT & CRYPTOGRAPHIC DEVICE MANAGEMENT */}
      {/* ===================================================================== */}
      {activeTab === 'STUDENTS' && (
        <div className="space-y-6 animate-tab-enter">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Student Accounts & Cryptographic Device Management
                </h3>
                <p className="text-xs text-slate-500">
                  Manage students, inspect hardware Keystore public-key bindings (EC P-256), and revoke bound devices when a student changes phones.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search name, Reg No, or device..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    className="pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none w-60"
                  />
                </div>
                <button
                  onClick={handleOpenCreateStudent}
                  className="px-4 py-2 bg-purple-900 hover:bg-purple-800 text-white text-xs font-bold rounded-xl shadow flex items-center gap-1.5"
                >
                  <UserPlus className="w-4 h-4" />
                  Add Student
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-3 px-3 font-bold">S.No</th>
                    <th className="py-3 px-3 font-bold">Student Name</th>
                    <th className="py-3 px-3 font-bold">Register Number</th>
                    <th className="py-3 px-3 font-bold">Device Status</th>
                    <th className="py-3 px-3 font-bold">Registration Date</th>
                    <th className="py-3 px-3 font-bold">Last Seen</th>
                    <th className="py-3 px-3 font-bold">Key Security / App</th>
                    <th className="py-3 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentsList
                    .filter((s) => {
                      if (!studentSearch) return true;
                      const q = studentSearch.toLowerCase();
                      return (
                        (s.student_id || s.registerNumber || '').toLowerCase().includes(q) ||
                        (s.name || '').toLowerCase().includes(q) ||
                        (s.deviceStatus || '').toLowerCase().includes(q) ||
                        (s.deviceModel || '').toLowerCase().includes(q)
                      );
                    })
                    .map((s, idx) => {
                      const regNo = s.registerNumber || s.student_id;
                      const devStatus = s.deviceStatus || (s.boundDeviceId || s.bound_device_id ? 'ACTIVE' : 'NOT_REGISTERED');
                      const regDate = s.registeredAt
                        ? new Date(s.registeredAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
                        : '—';
                      const lastSeen = s.lastSeenAt
                        ? new Date(s.lastSeenAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
                        : '—';
                      const secLevel = s.keySecurityLevel || (devStatus === 'ACTIVE' ? 'TEE' : '—');
                      const appVer = s.appVersion ? `v${s.appVersion}` : '—';
                      return (
                        <tr key={s.id || regNo} className="hover:bg-slate-50">
                          <td className="py-3 px-3 font-mono font-bold text-slate-600">
                            {s.serialNumber || s.roll_number || idx + 1}
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-800">{s.name}</td>
                          <td className="py-3 px-3 font-mono font-bold text-slate-900">{regNo}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                devStatus === 'ACTIVE'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : devStatus === 'REVOKED'
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {devStatus}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">{regDate}</td>
                          <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">{lastSeen}</td>
                          <td className="py-3 px-3 text-slate-700">
                            <span className="font-bold text-purple-900">{secLevel}</span>
                            {appVer !== '—' && <span className="text-slate-400 ml-1">({appVer})</span>}
                          </td>
                          <td className="py-3 px-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              onClick={() => setViewingDeviceStudent(s)}
                              className="px-2.5 py-1 rounded bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-[11px] border border-sky-200 inline-flex items-center gap-1"
                              title="View Cryptographic Device Binding Details"
                            >
                              <Smartphone className="w-3 h-3" />
                              VIEW
                            </button>
                            <button
                              onClick={() => handleResetDevice(s)}
                              className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold text-[11px] border border-rose-200 inline-flex items-center gap-1"
                              title="Revoke Bound Device Key"
                            >
                              <RotateCcw className="w-3 h-3" />
                              REVOKE DEVICE
                            </button>
                            <button
                              onClick={() => handleOpenEditStudent(s)}
                              className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] inline-flex items-center gap-1"
                              title="Edit Student"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            <button
                              onClick={() => handleResetPassword(s)}
                              className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-[11px] border border-amber-200 inline-flex items-center gap-1"
                              title="Reset Student Password"
                            >
                              <Key className="w-3 h-3" />
                              Password
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: TWO-STAGE LIVE ATTENDANCE & MANUAL STUDENT OVERRIDE */}
      {/* ===================================================================== */}
      {activeTab === 'LIVE_ATTENDANCE' && (
        <div className="space-y-6 animate-tab-enter">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 perspective-1000">
            <Card3D maxTilt={12} floatClass="float-card-1" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                  <span>Present Students</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-3xl font-black text-emerald-600 mt-2">{liveStats?.present ?? 0}</div>
                <div className="text-xs text-slate-500 mt-1">Verified check-ins</div>
              </div>
            </Card3D>

            <Card3D maxTilt={12} floatClass="float-card-2" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                  <span>Pending / Absent</span>
                  <AlertTriangle className="w-4 h-4 text-rose-500" />
                </div>
                <div className="text-3xl font-black text-rose-600 mt-2">{liveStats?.absent ?? 0}</div>
                <div className="text-xs text-slate-500 mt-1">Unmarked students</div>
              </div>
            </Card3D>

            <Card3D maxTilt={12} floatClass="float-card-3" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                  <span>Active Session Window</span>
                  <Radio className="w-4 h-4 text-sky-500 animate-pulse" />
                </div>
                <div className="text-2xl font-black text-sky-700 mt-2">
                  {sessionData?.activeWindow || sessionData?.session?.active_window || 'BOTH'}
                </div>
                <div className="text-xs text-slate-500 mt-1">Period {sessionData?.periodNumber || 2}</div>
              </div>
            </Card3D>

            <Card3D maxTilt={12} floatClass="float-card-4" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                  <span>Attendance Rate</span>
                  <Activity className="w-4 h-4 text-purple-600" />
                </div>
                <div className="text-3xl font-black text-purple-900 mt-2">{liveStats?.percentage ?? 0}%</div>
                <div className="w-full bg-purple-100 h-2 rounded-full mt-2 overflow-hidden">
                  <div
                    className="bg-purple-600 h-full transition-all duration-500"
                    style={{ width: `${liveStats?.percentage ?? 0}%` }}
                  ></div>
                </div>
              </div>
            </Card3D>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Two-Stage Live Attendance Roster (First Session & Second Session)
                </h3>
                <p className="text-xs text-slate-500">
                  Both 1st Session (first 5m) and 2nd Session (last 5m) are tracked. Click "Manual Override" to modify with a mandatory audit reason.
                </p>
              </div>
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

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-3 px-3 font-bold">Serial No</th>
                    <th className="py-3 px-3 font-bold">Register No</th>
                    <th className="py-3 px-3 font-bold">Student Name</th>
                    <th className="py-3 px-3 font-bold">1st Session (Start 5m)</th>
                    <th className="py-3 px-3 font-bold">2nd Session (End 5m)</th>
                    <th className="py-3 px-3 font-bold">Final Status</th>
                    <th className="py-3 px-3 font-bold">Timestamp</th>
                    <th className="py-3 px-3 font-bold text-right">Manual Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    // Determine student source: liveStats.students or fallback to studentsList
                    let rosterStudents = liveStats?.students;
                    if (!rosterStudents || rosterStudents.length === 0) {
                      if (studentsList && studentsList.length > 0) {
                        rosterStudents = studentsList.map((stu: any, idx: number) => ({
                          id: stu.id,
                          studentId: stu.student_id || stu.studentId || stu.register_number,
                          rollNumber: stu.roll_number || stu.rollNumber || (idx + 1),
                          name: stu.name,
                          status: 'NOT_MARKED',
                          firstSession: 'NOT_VERIFIED',
                          secondSession: 'NOT_VERIFIED',
                          finalStatus: 'NOT_MARKED',
                          time: null
                        }));
                      }
                    }

                    if (loading && (!rosterStudents || rosterStudents.length === 0)) {
                      return (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-sm text-slate-500">
                            <div className="flex items-center justify-center gap-2">
                              <RefreshCw className="w-4 h-4 animate-spin text-purple-600" />
                              <span>Loading class roster...</span>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    if (!rosterStudents || rosterStudents.length === 0) {
                      return (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                            No students found for this class.
                          </td>
                        </tr>
                      );
                    }

                    const filtered = rosterStudents.filter(
                      (s: any) =>
                        (s.studentId && s.studentId.toLowerCase().includes(liveSearchQuery.toLowerCase())) ||
                        (s.name && s.name.toLowerCase().includes(liveSearchQuery.toLowerCase()))
                    );

                    if (filtered.length === 0) {
                      return (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                            No students match "{liveSearchQuery}".
                          </td>
                        </tr>
                      );
                    }

                    return filtered.map((s: any, idx: number) => {
                      const s1 = s.firstSession || (s.status === 'PRESENT' ? 'VERIFIED' : 'NOT_VERIFIED');
                      const s2 = s.secondSession || (s.status === 'PRESENT' ? 'VERIFIED' : 'NOT_VERIFIED');
                      const finalStat = s.finalStatus || s.status || 'NOT_MARKED';
                      return (
                        <tr key={s.id || idx} className="hover:bg-slate-50 transition">
                          <td className="py-3 px-3 text-slate-500 font-mono">{s.rollNumber || idx + 1}</td>
                          <td className="py-3 px-3 font-bold font-mono text-slate-900">{s.studentId}</td>
                          <td className="py-3 px-3 font-semibold text-slate-800">{s.name}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                s1 === 'VERIFIED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {s1 === 'VERIFIED' ? 'PRESENT' : 'ABSENT'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                s2 === 'VERIFIED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {s2 === 'VERIFIED' ? 'PRESENT' : 'ABSENT'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                                finalStat === 'PRESENT'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : finalStat.includes('VERIFIED') || finalStat === 'INCOMPLETE'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {finalStat}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-500 font-mono">{s.time || '--:--:--'}</td>
                          <td className="py-3 px-3 text-right">
                            <button
                              onClick={() => {
                                setManualModalStudent(s);
                                setManualStatus(s.status === 'PRESENT' ? 'ABSENT' : 'PRESENT');
                                setManualFirstSession(s.status === 'PRESENT' ? 'NOT_VERIFIED' : 'VERIFIED');
                                setManualSecondSession(s.status === 'PRESENT' ? 'NOT_VERIFIED' : 'VERIFIED');
                                setManualReason('');
                              }}
                              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 rounded-lg font-bold text-[11px]"
                            >
                              Manual Override
                            </button>
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: TEMPORARY SESSION WINDOW ACTIVATION */}
      {/* ===================================================================== */}
      {activeTab === 'MANUAL_OVERRIDE' && (
        <div className="space-y-6 animate-tab-enter">
          {sessionData?.status === 'ACTIVE' && (
            <div className="bg-purple-50 border-2 border-purple-300 rounded-2xl p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 bg-purple-600 text-white rounded-full text-xs font-black uppercase tracking-wider">
                    Session Active ({sessionData.activeWindow || sessionData.session?.active_window || 'BOTH'})
                  </span>
                  <span className="text-sm font-bold text-purple-900">
                    Period {sessionData.periodNumber}
                  </span>
                </div>
                <div className="text-xs text-purple-700">
                  Reason: {sessionData.session?.reason || 'Administrator temporary session activation'}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-center bg-white px-4 py-2 rounded-xl border border-purple-200 shadow-sm">
                  <div className="text-[11px] text-purple-700 uppercase font-bold">Auto-Expires In</div>
                  <div className="text-2xl font-mono font-black text-purple-900">
                    {formatCountdown(countdown)}
                  </div>
                </div>

                <button
                  onClick={() => handleExtendManual(5)}
                  className="px-4 py-2.5 bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold rounded-xl shadow transition"
                >
                  +5 Mins
                </button>

                <button
                  onClick={handleCloseManual}
                  className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow transition"
                >
                  Deactivate Now
                </button>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6 max-w-3xl">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Temporary Attendance Session Activation
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Open a timed attendance window for First Session (first 5 mins), Second Session (last 5 mins), or Both. Automatically expires when the timer finishes.
              </p>
            </div>

            {/* Period Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                1. Select Period (P1–P8):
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

            {/* Session Window Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                2. Select Session Window:
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { id: 'FIRST', label: 'First Session (Start 5m)', desc: 'Verifies 1st session attendance' },
                  { id: 'SECOND', label: 'Second Session (End 5m)', desc: 'Verifies 2nd session attendance' },
                  { id: 'BOTH', label: 'Both Windows', desc: 'Allows full period verification' }
                ].map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setOverrideWindow(w.id as any)}
                    className={`p-3 rounded-xl text-left border transition ${
                      overrideWindow === w.id
                        ? 'bg-purple-900 text-white border-purple-900 shadow'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-bold">{w.label}</div>
                    <div className={`text-[10px] mt-0.5 ${overrideWindow === w.id ? 'text-purple-200' : 'text-slate-500'}`}>
                      {w.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Duration Selector */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                3. Window Duration (Default 5 Minutes):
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
                4. Audit Reason:
              </label>
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-purple-500 outline-none"
              />
            </div>

            <button
              onClick={handleActivateManual}
              disabled={overrideLoading}
              className="w-full py-3 bg-purple-900 hover:bg-purple-800 text-white font-bold text-xs rounded-xl shadow-lg transition flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4" />
              {overrideLoading
                ? 'Activating...'
                : `Activate ${overrideWindow} Session Window (Period ${overridePeriod} • ${
                    overrideCustomDuration || overrideDuration
                  } Mins)`}
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: TIMETABLE EDITOR, PERIOD TIMINGS, CSV/JSON IMPORT & DIFF */}
      {/* ===================================================================== */}
      {activeTab === 'TIMETABLE' && (
        <div className="space-y-6 animate-tab-enter">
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

          {/* Period & Break Timings Configuration */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Period & Break Timings (Dynamic Period Engine)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {periods.map((p) => (
                <div
                  key={p.id}
                  className={`p-3 rounded-xl border text-xs ${
                    p.is_break ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="font-bold text-slate-900">{p.name}</div>
                  <div className="flex items-center gap-1 mt-2">
                    <input
                      type="text"
                      defaultValue={p.start_time}
                      onBlur={(e) => handleUpdatePeriodTiming(p, e.target.value, p.end_time)}
                      className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded font-mono text-[11px]"
                    />
                    <span>-</span>
                    <input
                      type="text"
                      defaultValue={p.end_time}
                      onBlur={(e) => handleUpdatePeriodTiming(p, p.start_time, e.target.value)}
                      className="w-16 px-1.5 py-1 bg-white border border-slate-300 rounded font-mono text-[11px]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* CSV / JSON Timetable Import Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-purple-600" />
                  Import Timetable (CSV / JSON)
                </h3>
                <p className="text-xs text-slate-500">
                  Validate, preview, save as draft, or publish directly.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={importFormat}
                  onChange={(e) => setImportFormat(e.target.value as any)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold"
                >
                  <option value="csv">CSV Format (Day,Period,SubjectCode,TeacherId,Room)</option>
                  <option value="json">JSON Array Format</option>
                </select>
                <button
                  onClick={() =>
                    setImportContent(
                      'Day,Period,SubjectCode,TeacherId,Room\nMonday,1,EC301,t-001,ECE-302\nMonday,2,EC302,t-002,ECE-302'
                    )
                  }
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-bold text-slate-700"
                >
                  Load Sample CSV
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={importContent}
              onChange={(e) => setImportContent(e.target.value)}
              placeholder="Paste CSV (Day,Period,SubjectCode,TeacherId,Room) or JSON array here..."
              className="w-full p-3 border border-slate-200 rounded-xl font-mono text-xs focus:ring-2 focus:ring-purple-500 outline-none"
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => handleValidateImport(false, false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl"
              >
                1. Validate & Preview ({importPreview?.validCount || 0})
              </button>
              <button
                onClick={() => handleValidateImport(true, false)}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl"
              >
                2. Save Imported Draft
              </button>
              <button
                onClick={() => handleValidateImport(true, true)}
                className="px-4 py-2 bg-purple-900 hover:bg-purple-800 text-white text-xs font-bold rounded-xl"
              >
                3. Import & Publish Version
              </button>
            </div>
          </div>

          {/* Weekly Grid Editor */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Semester 5 Timetable Grid Editor (Class ECE-C)
                </h3>
                <p className="text-xs text-slate-500">
                  Historical attendance records remain permanently bound to their original Timetable Version ID.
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
                  Publish New Version
                </button>
              </div>
            </div>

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

          {/* Timetable Diff Preview (OLD vs NEW) */}
          {diffResult && diffResult.changes && diffResult.changes.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-amber-900 flex items-center gap-2">
                <GitCompare className="w-4 h-4 text-amber-700" />
                Timetable Version Diff Preview ({diffResult.totalChanges} Modified Slot(s): OLD vs NEW)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                {diffResult.changes.map((c: any, i: number) => (
                  <div key={i} className="bg-white p-3 rounded-xl border border-amber-200 flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      {c.day} • P{c.periodNumber}
                    </span>
                    <span className="font-mono text-[11px]">
                      <span className="text-rose-600 line-through mr-2">{c.old?.subjectCode || 'None'}</span>
                      <span>→</span>
                      <span className="text-emerald-700 font-bold ml-2">{c.new?.subjectCode || 'None'}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Timetable Version History */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-purple-600" />
              Immutable Timetable Version History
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
      {/* TAB 6: ANALYTICS, CLASS HEATMAP & 75% SHORTAGE CALCULATOR */}
      {/* ===================================================================== */}
      {activeTab === 'ANALYTICS' && (
        <div className="space-y-6 animate-tab-enter">
          {/* Class Attendance Heatmap (Student x P1..P8) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Class Attendance Heatmap (Students × Periods P1–P8)
                </h3>
                <p className="text-xs text-slate-500">
                  Green = Present (Both Sessions Verified), Amber = Incomplete (1 Session), Red = Absent, Gray = Not Held
                </p>
              </div>
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-bold"
              />
            </div>

            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-slate-100 text-slate-700">
                  <tr>
                    <th className="p-2 font-bold">Reg No</th>
                    <th className="p-2 font-bold">Student Name</th>
                    {periodNumbers.map((p) => (
                      <th key={p} className="p-2 font-bold text-center">
                        P{p}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(heatmapData?.matrix || []).map((row: any) => (
                    <tr key={row.registerNumber} className="hover:bg-slate-50">
                      <td className="p-2 font-mono font-bold text-slate-900">{row.registerNumber}</td>
                      <td className="p-2 font-medium text-slate-800">{row.name}</td>
                      {(row.periods || []).map((cell: any) => (
                        <td key={cell.period} className="p-1.5 text-center">
                          <span
                            className={`inline-block w-16 py-1 rounded text-[10px] font-bold ${
                              cell.state === 'PRESENT'
                                ? 'bg-emerald-500 text-white'
                                : cell.state === 'INCOMPLETE'
                                ? 'bg-amber-400 text-slate-950'
                                : cell.state === 'ABSENT'
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            {cell.state === 'NOT_HELD' ? '—' : cell.state.slice(0, 4)}
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 75% Attendance Shortage Calculator Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h4 className="text-base font-bold text-rose-700 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600" />
              75% Attendance Shortage Calculator & Standing Report
            </h4>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Register No</th>
                    <th className="py-2.5 px-3">Student Name</th>
                    <th className="py-2.5 px-3">Attended / Total</th>
                    <th className="py-2.5 px-3">Current %</th>
                    <th className="py-2.5 px-3">Classes Needed for 75%</th>
                    <th className="py-2.5 px-3">Safe Buffer Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(analyticsData?.studentStats || []).map((s: any) => {
                    const pct = Math.round(s.percentage ?? s.attendance_rate ?? 0);
                    return (
                      <tr key={s.studentId || s.student_id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                          {s.studentId || s.student_id}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{s.name}</td>
                        <td className="py-2.5 px-3 font-mono">
                          {s.present ?? s.present_count ?? 0} / {s.totalClasses ?? s.total_sessions ?? 0}
                        </td>
                        <td className={`py-2.5 px-3 font-black ${pct < 75 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {pct}%
                        </td>
                        <td className="py-2.5 px-3">
                          {(s.classesNeededFor75 || 0) > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                              Attend next {s.classesNeededFor75} class(es)
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-semibold">Eligible (≥75%)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {s.safeMarginClasses ?? 0} class(es)
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: REPORTS & EXACT 6-COLUMN CSV EXPORT */}
      {/* ===================================================================== */}
      {activeTab === 'REPORTS' && (
        <div className="space-y-6 animate-tab-enter">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Attendance Reports & Exact 6-Column CSV Export
                </h3>
                <p className="text-xs text-slate-500">
                  CSV Format: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">Serial No,Name,Register No,Class,First Session Attendance,Second Session Attendance</code>
                </p>
              </div>

              <a
                href={api.exportFilteredCsvUrl({
                  classId: 'class-ece-c',
                  date: filterDate || undefined,
                  period: filterPeriod || undefined,
                  status: filterStatus || undefined
                })}
                download
                className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow transition flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Download 6-Column CSV
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Date:</label>
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Period:</label>
                <select
                  value={filterPeriod}
                  onChange={(e) => setFilterPeriod(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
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
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="PRESENT">PRESENT</option>
                  <option value="ABSENT">ABSENT</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">Student:</label>
                <input
                  type="text"
                  placeholder="Register No or Name..."
                  value={filterStudentSearch}
                  onChange={(e) => setFilterStudentSearch(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-3 px-3 font-bold">Serial No</th>
                  <th className="py-3 px-3 font-bold">Name</th>
                  <th className="py-3 px-3 font-bold">Register No</th>
                  <th className="py-3 px-3 font-bold">Class</th>
                  <th className="py-3 px-3 font-bold">First Session Attendance</th>
                  <th className="py-3 px-3 font-bold">Second Session Attendance</th>
                  <th className="py-3 px-3 font-bold">Final Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingRecords ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-4 h-4 border-2 border-purple-400 border-t-transparent rounded-full animate-spin" />
                        Loading records…
                      </div>
                    </td>
                  </tr>
                ) : filteredDetailedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-400">
                      No attendance records found. Try adjusting the filters above.
                    </td>
                  </tr>
                ) : (
                  filteredDetailedRecords.map((r, idx) => (
                    <tr key={r.id || r.record_id || idx} className="hover:bg-slate-50">
                      <td className="py-3 px-3 font-mono text-slate-600">{r.roll_number || idx + 1}</td>
                      <td className="py-3 px-3 font-semibold text-slate-800">{r.student_name}</td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">{r.student_code || r.student_id}</td>
                      <td className="py-3 px-3 text-slate-600">{r.class_name || 'ECE-C'}</td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            r.first_session === 'VERIFIED' || r.status === 'PRESENT'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {r.first_session === 'VERIFIED' || r.status === 'PRESENT' ? 'PRESENT' : 'ABSENT'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            r.second_session === 'VERIFIED' || r.status === 'PRESENT'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {r.second_session === 'VERIFIED' || r.status === 'PRESENT' ? 'PRESENT' : 'ABSENT'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-bold">{r.final_status || r.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 8: ESP32 GATEWAY HEALTH & TELEMETRY */}
      {/* ===================================================================== */}
      {activeTab === 'DEVICES' && (
        <div className="space-y-6 animate-tab-enter">

          {/* Header bar with refresh control */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <Cpu className="w-5 h-5 text-emerald-600" />
                ESP32 Classroom Gateway — Live Telemetry
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-refreshes every 15 s • Last fetched:{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {gatewayLastRefresh || '—'}
                </span>
              </p>
            </div>
            <button
              onClick={loadGatewayHealth}
              disabled={gatewayLoadingHealth}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 transition shadow disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gatewayLoadingHealth ? 'animate-spin' : ''}`} />
              {gatewayLoadingHealth ? 'Refreshing…' : 'Refresh Now'}
            </button>
          </div>

          {/* Live Telemetry KPI Cards with 3D Float */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 perspective-1000">
            <Card3D maxTilt={12} floatClass="float-card-1" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Gateway Status</div>
                <div className="mt-2 flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full flex-shrink-0 ${gatewayHealth?.status === 'ok' ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                  <span className="text-lg font-black text-emerald-700">
                    {gatewayHealth ? (gatewayHealth.status === 'ok' ? 'ONLINE' : 'ERROR') : '—'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1 font-mono">
                  {gatewayHealth?.ipAddress || 'attendance.ecec'}
                </div>
              </div>
            </Card3D>

            <Card3D maxTilt={12} floatClass="float-card-2" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Uptime</div>
                <div className="text-2xl font-black text-sky-700 mt-2">
                  {gatewayHealth
                    ? (() => {
                        const s = gatewayHealth.uptimeSeconds || 0;
                        const h = Math.floor(s / 3600);
                        const m = Math.floor((s % 3600) / 60);
                        return h > 0 ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
                      })()
                    : '—'}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {gatewayHealth?.uptimeSeconds ? `${gatewayHealth.uptimeSeconds}s total` : 'Server runtime'}
                </div>
              </div>
            </Card3D>

            <Card3D maxTilt={12} floatClass="float-card-3" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Free Memory</div>
                <div className="text-2xl font-black text-purple-700 mt-2">
                  {gatewayHealth?.freeMemoryBytes
                    ? `${Math.round(gatewayHealth.freeMemoryBytes / 1024 / 1024)} MB`
                    : '—'}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {gatewayHealth?.totalMemoryBytes
                    ? `of ${Math.round(gatewayHealth.totalMemoryBytes / 1024 / 1024)} MB total`
                    : 'RAM available'}
                </div>
                {gatewayHealth?.freeMemoryBytes && gatewayHealth?.totalMemoryBytes && (
                  <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div
                      className="bg-purple-500 h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.round(
                          ((gatewayHealth.totalMemoryBytes - gatewayHealth.freeMemoryBytes) /
                            gatewayHealth.totalMemoryBytes) * 100
                        )}%`
                      }}
                    />
                  </div>
                )}
              </div>
            </Card3D>

            <Card3D maxTilt={12} floatClass="float-card-4" glareOpacity={0.25} className="h-full">
              <div className="h-full bg-white border border-slate-200/90 rounded-2xl p-5 shadow-3d hover:shadow-3d-hover transition-all flex flex-col justify-between">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Records Today</div>
                <div className="text-2xl font-black text-amber-600 mt-2">
                  {gatewayHealth?.storageRecordsCount ?? '—'}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  of {gatewayHealth?.totalStudents ?? '—'} students
                </div>
              </div>
            </Card3D>
          </div>

          {/* Current Period Live View */}
          {gatewayPeriod && (
            <div className="bg-gradient-to-br from-emerald-50 to-sky-50 border border-emerald-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-emerald-700 uppercase tracking-wider mb-1 flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Gateway Current Period (Live)
                  </div>
                  <h3 className="text-xl font-black text-slate-900">
                    Period {gatewayPeriod.period} — {gatewayPeriod.subjectName || 'No Class'}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    {gatewayPeriod.teacherName && <span className="font-semibold">{gatewayPeriod.teacherName}</span>}
                    {gatewayPeriod.subjectCode && <span className="text-slate-500"> • {gatewayPeriod.subjectCode}</span>}
                    {gatewayPeriod.room && <span className="text-slate-500"> • Room {gatewayPeriod.room}</span>}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-center bg-white px-4 py-2 rounded-xl border border-emerald-200 shadow-sm min-w-[90px]">
                    <div className="text-[10px] text-slate-500 uppercase font-bold">Time</div>
                    <div className="text-sm font-mono font-black text-slate-900 mt-0.5">
                      {gatewayPeriod.startTime} – {gatewayPeriod.endTime}
                    </div>
                  </div>
                  <div className="text-center bg-white px-4 py-2 rounded-xl border border-sky-200 shadow-sm min-w-[90px]">
                    <div className="text-[10px] text-slate-500 uppercase font-bold">Window</div>
                    <div className="text-sm font-black text-sky-700 mt-0.5">
                      {gatewayPeriod.activeWindow || 'FIRST'}
                    </div>
                  </div>
                  <div className="text-center bg-white px-4 py-2 rounded-xl border border-purple-200 shadow-sm min-w-[90px]">
                    <div className="text-[10px] text-slate-500 uppercase font-bold">Session</div>
                    <div className={`text-sm font-black mt-0.5 ${
                      gatewayPeriod.sessionStatus === 'ACTIVE' ? 'text-emerald-600' : 'text-slate-500'
                    }`}>
                      {gatewayPeriod.sessionStatus || 'NONE'}
                    </div>
                  </div>
                  {(gatewayPeriod.remainingSeconds || 0) > 0 && (
                    <div className="text-center bg-amber-50 px-4 py-2 rounded-xl border border-amber-200 shadow-sm min-w-[90px]">
                      <div className="text-[10px] text-amber-700 uppercase font-bold">Window Closes</div>
                      <div className="text-sm font-mono font-black text-amber-700 mt-0.5">
                        {`${String(Math.floor(gatewayPeriod.remainingSeconds / 60)).padStart(2, '0')}:${String(gatewayPeriod.remainingSeconds % 60).padStart(2, '0')}`}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {gatewayPeriod.nextPeriod && (
                <div className="mt-4 pt-4 border-t border-emerald-200 text-xs text-slate-500 flex items-center gap-2">
                  <span className="font-bold text-slate-700">Next:</span>
                  Period {gatewayPeriod.nextPeriod.periodNumber} —{' '}
                  {gatewayPeriod.nextPeriod.subjectName || gatewayPeriod.nextPeriod.name} at{' '}
                  <span className="font-mono font-semibold text-slate-700">{gatewayPeriod.nextPeriod.startTime}</span>
                </div>
              )}
            </div>
          )}

          {/* Device Registry Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-600" />
              Registered Gateway Nodes
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-3 px-3 font-bold">Device Name</th>
                    <th className="py-3 px-3 font-bold">Device ID</th>
                    <th className="py-3 px-3 font-bold">IP Address</th>
                    <th className="py-3 px-3 font-bold">MAC Address</th>
                    <th className="py-3 px-3 font-bold">Firmware</th>
                    <th className="py-3 px-3 font-bold">Status</th>
                    <th className="py-3 px-3 font-bold">Last Heartbeat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {devices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No devices registered.
                      </td>
                    </tr>
                  ) : (
                    devices.map((d) => {
                      const heartbeatAge = d.last_heartbeat
                        ? Math.floor((Date.now() - new Date(d.last_heartbeat).getTime()) / 1000)
                        : null;
                      const isStale = heartbeatAge !== null && heartbeatAge > 120;
                      return (
                        <tr key={d.id} className="hover:bg-slate-50 transition">
                          <td className="py-3 px-3 font-black text-slate-900">{d.device_name}</td>
                          <td className="py-3 px-3 font-mono text-slate-600">{d.device_id}</td>
                          <td className="py-3 px-3 font-mono font-bold text-emerald-700">{d.ip_address}</td>
                          <td className="py-3 px-3 font-mono text-slate-500">{d.mac_address}</td>
                          <td className="py-3 px-3 font-mono text-slate-600">v{d.firmware_version}</td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 w-fit ${
                              d.status === 'ONLINE' && !isStale
                                ? 'bg-emerald-100 text-emerald-800'
                                : isStale
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${
                                d.status === 'ONLINE' && !isStale
                                  ? 'bg-emerald-500 animate-pulse'
                                  : isStale ? 'bg-amber-500' : 'bg-slate-400'
                              }`} />
                              {isStale ? 'STALE' : d.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-500">
                            {d.last_heartbeat ? new Date(d.last_heartbeat).toLocaleTimeString() : '—'}
                            {heartbeatAge !== null && (
                              <span className={`ml-1.5 text-[10px] ${isStale ? 'text-amber-600 font-bold' : 'text-slate-400'}`}>
                                ({heartbeatAge < 60 ? `${heartbeatAge}s ago` : `${Math.floor(heartbeatAge / 60)}m ago`})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Network Config & System Specs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Radio className="w-4 h-4 text-sky-600" />
                Classroom LAN Configuration
              </h3>
              <div className="space-y-0 text-xs divide-y divide-slate-100">
                {[
                  { label: 'Network Hostname', value: 'attendance.ecec', mono: true },
                  { label: 'Gateway IP Address', value: gatewayHealth?.ipAddress || 'attendance.ecec', mono: true, cls: 'text-emerald-700' },
                  { label: 'Network Mode', value: gatewayHealth?.network === 'local' ? 'Local Wi-Fi Network (Offline)' : (gatewayHealth?.network || 'LOCAL') },
                  { label: 'Class', value: gatewayHealth?.class || 'ECE-C' },
                  { label: 'Authoritative Date', value: gatewayHealth?.date || currentDateStr, mono: true },
                  { label: 'Authoritative Time', value: gatewayHealth?.time || currentTimeStr, mono: true, cls: 'text-sky-700' },
                ].map(({ label, value, mono, cls }) => (
                  <div key={label} className="flex justify-between items-center py-2">
                    <span className="text-slate-500">{label}</span>
                    <span className={`font-bold ${mono ? 'font-mono' : ''} ${cls || 'text-slate-900'}`}>{value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-purple-600" />
                Gateway System Specifications
              </h3>
              <div className="space-y-0 text-xs divide-y divide-slate-100">
                {[
                  { label: 'Device Type', value: gatewayHealth?.device || 'ESP32' },
                  { label: 'Total RAM', value: gatewayHealth?.totalMemoryBytes ? `${Math.round(gatewayHealth.totalMemoryBytes / 1024 / 1024)} MB` : '—', mono: true },
                  { label: 'Free RAM', value: gatewayHealth?.freeMemoryBytes ? `${Math.round(gatewayHealth.freeMemoryBytes / 1024 / 1024)} MB` : '—', mono: true },
                  { label: 'Demo / Simulation Mode', value: gatewayHealth?.demoMode ? `YES — ${gatewayHealth.simulationSpeed || 1}× Speed` : 'No (Real-Time)', cls: gatewayHealth?.demoMode ? 'text-amber-700' : undefined },
                  { label: 'Records (Today)', value: String(gatewayHealth?.storageRecordsCount ?? '—'), mono: true },
                  { label: 'Total Students', value: String(gatewayHealth?.totalStudents ?? '—'), mono: true },
                ].map(({ label, value, mono, cls }) => (
                  <div key={label} className="flex justify-between items-center py-2">
                    <span className="text-slate-500">{label}</span>
                    <span className={`font-bold ${mono ? 'font-mono' : ''} ${cls || 'text-slate-900'}`}>{value}</span>
                  </div>
                ))}
              </div>
              {gatewayHealth?.freeMemoryBytes && gatewayHealth?.totalMemoryBytes && (
                <div className="pt-1">
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1.5">
                    <span>Memory Usage</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {Math.round(((gatewayHealth.totalMemoryBytes - gatewayHealth.freeMemoryBytes) / gatewayHealth.totalMemoryBytes) * 100)}% used
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500 bg-gradient-to-r from-purple-500 to-sky-500"
                      style={{ width: `${Math.round(((gatewayHealth.totalMemoryBytes - gatewayHealth.freeMemoryBytes) / gatewayHealth.totalMemoryBytes) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Today's Attendance Coverage */}
          {gatewayHealth && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Today's Attendance Coverage
              </h3>
              <div className="grid grid-cols-3 gap-6 text-center mb-4">
                <div>
                  <div className="text-3xl font-black text-emerald-600">{gatewayHealth.storageRecordsCount ?? 0}</div>
                  <div className="text-xs text-slate-500 mt-1">Records Stored</div>
                </div>
                <div>
                  <div className="text-3xl font-black text-slate-900">{gatewayHealth.totalStudents ?? 58}</div>
                  <div className="text-xs text-slate-500 mt-1">Total Students</div>
                </div>
                <div>
                  <div className={`text-3xl font-black ${
                    ((gatewayHealth.storageRecordsCount ?? 0) / (gatewayHealth.totalStudents ?? 58)) >= 0.75
                      ? 'text-emerald-600' : 'text-amber-600'
                  }`}>
                    {`${Math.min(100, Math.round(((gatewayHealth.storageRecordsCount ?? 0) / (gatewayHealth.totalStudents ?? 58)) * 100))}%`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">Coverage Rate</div>
                </div>
              </div>
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    ((gatewayHealth.storageRecordsCount ?? 0) / (gatewayHealth.totalStudents ?? 58)) >= 0.75
                      ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.round(((gatewayHealth.storageRecordsCount ?? 0) / (gatewayHealth.totalStudents ?? 58)) * 100))}%` }}
                />
              </div>
            </div>
          )}

        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 9: DETAILED SECURITY AUDIT TRAIL */}
      {/* ===================================================================== */}
      {activeTab === 'AUDIT' && (
        <div className="space-y-6 animate-tab-enter">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Security Audit Trail</h3>
                <p className="text-xs text-slate-500">
                  Logs all manual attendance changes, password resets, timetable publishes, and session activations with previous/new values and reasons.
                </p>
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
                    <th className="py-3 px-3 font-bold">Action</th>
                    <th className="py-3 px-3 font-bold">User / Role</th>
                    <th className="py-3 px-3 font-bold">Target</th>
                    <th className="py-3 px-3 font-bold">Description & Reason</th>
                    <th className="py-3 px-3 font-bold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredLogs.map((log: any) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3 font-bold font-mono text-purple-900">{log.action}</td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-800">{log.user_name || 'System'}</span>
                        <span className="ml-1.5 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                          {log.role}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">{log.target_id || '—'}</td>
                      <td className="py-3 px-3 text-slate-600">
                        <div>{log.description}</div>
                        {log.reason && (
                          <div className="text-[11px] text-purple-700 font-semibold mt-0.5">
                            Reason: {log.reason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-400">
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

      {/* ===================================================================== */}
      {/* MODAL 1: CREATE / EDIT STUDENT */}
      {/* ===================================================================== */}
      {showStudentModal && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-md flex items-center justify-center z-50 p-4 transition-all">
          <div className="bg-white rounded-3xl border border-slate-200/90 p-7 max-w-md w-full space-y-5 shadow-3d-hover transform transition-all">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="p-2.5 rounded-xl bg-purple-100 text-purple-800">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  {editingStudent ? `Edit Student (${editingStudent.student_id})` : 'Create Student Account'}
                </h3>
                <p className="text-xs text-slate-500">Biometric & hardware credential registration</p>
              </div>
            </div>

            <form onSubmit={handleSaveStudent} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Serial Number:</label>
                <input
                  type="number"
                  required
                  value={studentForm.serialNumber}
                  onChange={(e) => setStudentForm({ ...studentForm, serialNumber: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Register Number:</label>
                <input
                  type="text"
                  required
                  value={studentForm.registerNumber}
                  onChange={(e) => setStudentForm({ ...studentForm, registerNumber: e.target.value.toUpperCase() })}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl font-mono focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Student Full Name:</label>
                <input
                  type="text"
                  required
                  value={studentForm.name}
                  onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {editingStudent ? 'New Password (leave blank to keep unchanged):' : 'Initial Password:'}
                </label>
                <input
                  type="password"
                  value={studentForm.password}
                  onChange={(e) => setStudentForm({ ...studentForm, password: e.target.value })}
                  placeholder={editingStudent ? 'Leave blank to keep current' : 'Demo@123'}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Account Status:</label>
                <select
                  value={studentForm.status}
                  onChange={(e) => setStudentForm({ ...studentForm, status: e.target.value })}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl font-bold focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="DISABLED">DISABLED</option>
                </select>
              </div>
              <div className="flex justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="btn-3d px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-3d px-5 py-2.5 rounded-xl bg-gradient-to-b from-purple-800 to-purple-950 text-white font-bold shadow-md shadow-purple-950/20"
                >
                  Save Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: MANUAL STUDENT ATTENDANCE OVERRIDE (MANDATORY AUDIT REASON) */}
      {/* ===================================================================== */}
      {manualModalStudent && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-md flex items-center justify-center z-50 p-4 transition-all">
          <div className="bg-white rounded-3xl border border-slate-200/90 p-7 max-w-md w-full space-y-4 shadow-3d-hover transform transition-all">
            <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <Zap className="w-5 h-5 text-purple-700" />
              Manual Attendance Override ({manualModalStudent.studentId})
            </h3>
            <p className="text-xs text-slate-500">
              Student: <b>{manualModalStudent.name}</b> • All manual overrides are permanently logged in the Audit Trail.
            </p>
            <form onSubmit={handleSaveManualStudentAttendance} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Final Attendance Status:</label>
                <select
                  value={manualStatus}
                  onChange={(e) => {
                    const val = e.target.value as any;
                    setManualStatus(val);
                    if (val === 'PRESENT' || val === 'EXCUSED') {
                      setManualFirstSession('VERIFIED');
                      setManualSecondSession('VERIFIED');
                    } else {
                      setManualFirstSession('NOT_VERIFIED');
                      setManualSecondSession('NOT_VERIFIED');
                    }
                  }}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl font-bold focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition"
                >
                  <option value="PRESENT">PRESENT</option>
                  <option value="ABSENT">ABSENT</option>
                  <option value="EXCUSED">EXCUSED (Medical / On-Duty)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">1st Session:</label>
                  <select
                    value={manualFirstSession}
                    onChange={(e) => setManualFirstSession(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition font-semibold"
                  >
                    <option value="VERIFIED">PRESENT (Verified)</option>
                    <option value="NOT_VERIFIED">ABSENT</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">2nd Session:</label>
                  <select
                    value={manualSecondSession}
                    onChange={(e) => setManualSecondSession(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition font-semibold"
                  >
                    <option value="VERIFIED">PRESENT (Verified)</option>
                    <option value="NOT_VERIFIED">ABSENT</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Mandatory Reason for Manual Modification:
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder="e.g., Sensor unavailable on phone, verified in person by faculty"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setManualModalStudent(null)}
                  className="btn-3d px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-3d px-5 py-2.5 rounded-xl bg-gradient-to-b from-purple-800 to-purple-950 text-white font-bold shadow-md shadow-purple-950/20"
                >
                  Confirm & Log Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: CRYPTOGRAPHIC DEVICE BINDING INSPECTOR */}
      {/* ===================================================================== */}
      {viewingDeviceStudent && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-md flex items-center justify-center z-50 p-4 transition-all">
          <div className="bg-white rounded-3xl border border-slate-200/90 p-7 max-w-lg w-full space-y-4 shadow-3d-hover transform transition-all">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-purple-800" />
                  Cryptographic Device Binding Details
                </h3>
                <p className="text-xs text-slate-500">
                  {viewingDeviceStudent.name} ({viewingDeviceStudent.registerNumber || viewingDeviceStudent.student_id})
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  (viewingDeviceStudent.deviceStatus || 'NOT_REGISTERED') === 'ACTIVE'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : viewingDeviceStudent.deviceStatus === 'REVOKED'
                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {viewingDeviceStudent.deviceStatus || 'NOT_REGISTERED'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Device Binding ID:</span>
                <span className="font-mono font-bold text-slate-900">
                  {viewingDeviceStudent.deviceBindingId || viewingDeviceStudent.boundDeviceId || 'Not Bound'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Installation ID:</span>
                <span className="font-mono font-semibold text-slate-800">
                  {viewingDeviceStudent.deviceInstallationId || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Key Algorithm & Curve:</span>
                <span className="font-mono font-bold text-purple-900">
                  {viewingDeviceStudent.keyAlgorithm || 'SHA256withECDSA'} ({viewingDeviceStudent.keyCurve || 'secp256r1'})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hardware Security Level:</span>
                <span className="font-bold text-emerald-700">
                  {viewingDeviceStudent.keySecurityLevel || 'KEYSTORE / TEE'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Device Model:</span>
                <span className="font-semibold text-slate-800">
                  {viewingDeviceStudent.deviceModel || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Android / App Version:</span>
                <span className="font-semibold text-slate-800">
                  {viewingDeviceStudent.androidVersion || '—'} • v{viewingDeviceStudent.appVersion || '2.0.0'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Registration Date:</span>
                <span className="font-mono text-slate-700">
                  {viewingDeviceStudent.registeredAt || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Last Seen:</span>
                <span className="font-mono text-slate-700">
                  {viewingDeviceStudent.lastSeenAt || '—'}
                </span>
              </div>
              {viewingDeviceStudent.revokedAt && (
                <div className="flex justify-between text-rose-700 pt-1 border-t border-slate-200">
                  <span>Revoked At / Reason:</span>
                  <span className="font-semibold">
                    {viewingDeviceStudent.revokedAt} ({viewingDeviceStudent.revokedReason || 'Admin Revoked'})
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setViewingDeviceStudent(null)}
                className="btn-3d px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleResetDevice(viewingDeviceStudent)}
                className="btn-3d px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-rose-950/20"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Revoke Device Binding
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
