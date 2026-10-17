import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { wsClient } from '../services/websocket';
import { SessionLiveStats, SessionState } from '../types';
import { GlassSurface } from '../components/GlassSurface';
import {
  Play, Pause, PlayCircle, Lock, Users, CheckCircle2, XCircle,
  Clock, Download, Search, RefreshCw, AlertCircle
} from 'lucide-react';

export const TeacherDashboard: React.FC = () => {
  const [sessionData, setSessionData] = useState<any>(null);
  const [liveStats, setLiveStats] = useState<SessionLiveStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PRESENT' | 'ABSENT' | 'NOT_MARKED'>('ALL');
  const [lastEventMsg, setLastEventMsg] = useState<string | null>(null);

  const fetchSessionData = async () => {
    try {
      const res = await api.getCurrentSession('class-ece-c');
      if (res.success && res.data) {
        setSessionData(res.data);
        if (res.data.session) {
          const statsRes = await api.getLiveSessionStats(res.data.session.id);
          if (statsRes.success) {
            setLiveStats(statsRes.data);
          }
        } else if (res.data.counts) {
          setLiveStats(res.data.counts);
        } else {
          // Fallback to direct student roster
          const stuRes = await api.getStudents('class-ece-c');
          if (stuRes.success && stuRes.data) {
            setLiveStats({
              sessionId: 'none',
              sessionStatus: 'NOT_STARTED',
              total: stuRes.data.length,
              present: 0,
              absent: 0,
              notMarked: stuRes.data.length,
              percentage: 0,
              students: stuRes.data.map((s: any, idx: number) => ({
                id: s.id,
                studentId: s.student_id || s.register_number,
                rollNumber: s.roll_number || idx + 1,
                name: s.name,
                status: 'NOT_MARKED' as const,
                time: null,
                authentication: null
              }))
            });
          }
        }
      }
    } catch (err: any) {
      console.error('Failed to fetch session data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessionData();

    // Connect WebSocket
    wsClient.connect();

    // Listen for live student attendance mark
    const unsubAttendance = wsClient.on('ATTENDANCE_MARKED', (payload: any) => {
      setLastEventMsg(`Live: ${payload.studentId} (${payload.studentName}) marked present`);
      setLiveStats((prev) => {
        if (!prev) return prev;
        const updatedStudents = prev.students.map((s) => {
          if (s.studentId === payload.studentId) {
            return {
              ...s,
              status: 'PRESENT' as const,
              time: new Date(payload.timestamp).toLocaleTimeString(),
              authentication: 'BIOMETRIC'
            };
          }
          return s;
        });

        const present = payload.presentCount !== undefined ? payload.presentCount : prev.present + 1;
        const absent = payload.absentCount !== undefined ? payload.absentCount : Math.max(0, prev.total - present);
        const percentage = Math.round((present / prev.total) * 100);

        return {
          ...prev,
          present,
          absent,
          percentage,
          students: updatedStudents
        };
      });

      setTimeout(() => setLastEventMsg(null), 4000);
    });

    // Listen for session state change with debouncing to prevent fetch storms
    let debounceTimer: any = null;
    const unsubSession = wsClient.on('SESSION_STATE_CHANGED', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchSessionData();
      }, 350);
    });

    const pollInterval = setInterval(fetchSessionData, 8000);

    return () => {
      unsubAttendance();
      unsubSession();
      clearTimeout(debounceTimer);
      clearInterval(pollInterval);
    };
  }, []);

  const handleStart = async () => {
    setActionLoading(true);
    setErrorMsg(null);
    const t0 = performance.now();
    try {
      const scheduled = sessionData?.scheduled;
      const periodNumber = sessionData?.periodNumber || scheduled?.period_number || 2;
      const subjectId = scheduled?.subject_id || undefined;
      const teacherId = scheduled?.teacher_id || scheduled?.teacher_row_id || undefined;

      const res = await api.startSession({
        classId: 'class-ece-c',
        periodNumber,
        subjectId,
        teacherId,
        activeWindow: 'BOTH'
      });

      console.log(`[PERF] Start session completed in ${(performance.now() - t0).toFixed(2)}ms`);

      if (res?.data) {
        // Immediately apply authoritative session data
        setSessionData(res.data);
        if (res.data.session?.id) {
          // Fetch live stats non-blockingly in background
          api.getLiveSessionStats(res.data.session.id)
            .then(statsRes => {
              if (statsRes?.success) setLiveStats(statsRes.data);
            })
            .catch(() => {});
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to start session');
    } finally {
      setActionLoading(false);
    }
  };

  const handlePause = async () => {
    if (!sessionData?.session?.id) return;
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.pauseSession(sessionData.session.id);
      if (res?.data) {
        setSessionData(res.data);
      } else {
        await fetchSessionData();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to pause session');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResume = async () => {
    if (!sessionData?.session?.id) return;
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.resumeSession(sessionData.session.id);
      if (res?.data) {
        setSessionData(res.data);
      } else {
        await fetchSessionData();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to resume session');
    } finally {
      setActionLoading(false);
    }
  };

  const handleClose = async () => {
    if (!sessionData?.session?.id) return;
    if (!confirm('Are you sure you want to CLOSE this session? Unmarked students will be recorded as Absent.')) {
      return;
    }
    setActionLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.closeSession(sessionData.session.id);
      if (res?.data) {
        setSessionData(res.data);
      } else {
        await fetchSessionData();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to close session');
    } finally {
      setActionLoading(false);
    }
  };

  const sessionStatus: SessionState = sessionData?.session?.status || 'NOT_STARTED';

  const filteredStudents = liveStats?.students.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.studentId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.rollNumber.toString().includes(searchQuery);

    if (!matchesSearch) return false;

    if (statusFilter === 'PRESENT') return s.status === 'PRESENT';
    if (statusFilter === 'ABSENT') return s.status === 'ABSENT';
    if (statusFilter === 'NOT_MARKED') return s.status === 'NOT_MARKED';
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Toast Alert */}
      {lastEventMsg && (
        <div className="p-3 bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 rounded-xl backdrop-blur-md shadow-lg flex items-center justify-between text-sm font-semibold transition-all">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400" />
            <span>{lastEventMsg}</span>
          </div>
          <span className="text-xs bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded uppercase tracking-wider font-mono">
            WebSocket Live
          </span>
        </div>
      )}

      {/* Error Alert */}
      {errorMsg && (
        <div className="p-3 bg-rose-500/20 border border-rose-500/40 text-rose-200 rounded-xl backdrop-blur-md shadow-lg flex items-center justify-between text-sm font-semibold transition-all">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={() => setErrorMsg(null)}
            className="text-xs bg-rose-500/30 text-rose-300 hover:bg-rose-500/40 px-2 py-0.5 rounded uppercase tracking-wider font-semibold transition"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Class & Period Header Card */}
      <GlassSurface variant="panel" blur="lg" className="p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Classroom Attendance Control
              </h1>
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-500/30">
                {sessionData?.session?.class_name || 'Class ECE-C'}
              </span>
            </div>
            <p className="text-sm text-slate-400 mt-1">
              {sessionData?.session ? (
                <>
                  Period {sessionData.periodNumber || sessionData.session.period || 1} • {sessionData.session.subject_name || 'Current Session'} {sessionData.session.room ? `• Room ${sessionData.session.room}` : ''}
                </>
              ) : (
                'No session actively running • Ready to start scheduled period'
              )}
            </p>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
              <span className="text-xs font-semibold text-slate-400 uppercase">Status:</span>
              {actionLoading && sessionStatus === 'NOT_STARTED' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/30">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  STARTING...
                </span>
              ) : (
                <>
                  {sessionStatus === 'ACTIVE' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300 bg-emerald-500/20 px-2.5 py-1 rounded-lg border border-emerald-500/30">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      ACTIVE (RECORDING)
                    </span>
                  )}
                  {sessionStatus === 'PAUSED' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/30">
                      <Pause className="w-3.5 h-3.5" />
                      PAUSED
                    </span>
                  )}
                  {sessionStatus === 'CLOSED' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 bg-white/10 px-2.5 py-1 rounded-lg border border-white/15">
                      <Lock className="w-3.5 h-3.5" />
                      CLOSED
                    </span>
                  )}
                  {sessionStatus === 'NOT_STARTED' && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 bg-white/5 px-2.5 py-1 rounded-lg border border-white/10">
                      NOT STARTED
                    </span>
                  )}
                </>
              )}
            </div>

            {sessionStatus === 'NOT_STARTED' && (
              <button
                onClick={handleStart}
                disabled={actionLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-lg shadow-emerald-950/40 border border-emerald-400/30 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {actionLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Starting session…
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" /> Start Attendance
                  </>
                )}
              </button>
            )}

            {sessionStatus === 'ACTIVE' && (
              <>
                <button
                  onClick={handlePause}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm shadow-lg shadow-amber-950/40 border border-amber-400/30 transition disabled:opacity-50"
                >
                  <Pause className="w-4 h-4" /> Pause
                </button>
                <button
                  onClick={handleClose}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm shadow-lg shadow-rose-950/40 border border-rose-400/30 transition disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" /> Finalize & Close
                </button>
              </>
            )}

            {sessionStatus === 'PAUSED' && (
              <>
                <button
                  onClick={handleResume}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm shadow-lg shadow-sky-950/40 border border-sky-400/30 transition disabled:opacity-50"
                >
                  <PlayCircle className="w-4 h-4" /> Resume
                </button>
                <button
                  onClick={handleClose}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm shadow-lg shadow-rose-950/40 border border-rose-400/30 transition disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" /> Finalize & Close
                </button>
              </>
            )}

            <button
              onClick={fetchSessionData}
              title="Refresh"
              className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </GlassSurface>

      {/* Real Live Attendance Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <GlassSurface variant="card" className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Total Class Strength
              </p>
              <p className="text-3xl font-bold text-white mt-1">
                {liveStats?.total || 59}
              </p>
            </div>
            <div className="h-12 w-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Users className="w-6 h-6" />
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-3">Registered students in ECE-C</p>
        </GlassSurface>

        <GlassSurface variant="card" className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Present Verified
              </p>
              <p className="text-3xl font-bold text-emerald-400 mt-1">
                {liveStats?.present || 0}
              </p>
            </div>
            <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
            <span>Verified Attendance</span>
            <span className="font-semibold text-emerald-400">
              {liveStats?.percentage || 0}%
            </span>
          </div>
        </GlassSurface>

        <GlassSurface variant="card" className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Unmarked / Absent
              </p>
              <p className="text-3xl font-bold text-rose-400 mt-1">
                {liveStats?.absent || (liveStats?.total || 59)}
              </p>
            </div>
            <div className="h-12 w-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <XCircle className="w-6 h-6" />
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-3">Pending biometric check-in</p>
        </GlassSurface>

        <GlassSurface variant="card" className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Active Window
              </p>
              <p className="text-base font-bold text-sky-300 mt-1">
                {sessionData?.session?.active_window || 'BOTH SESSIONS'}
              </p>
            </div>
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Clock className="w-6 h-6" />
            </div>
          </div>
          <p className="text-xs text-slate-400 mt-3">First (0-10m) & Second (40-50m)</p>
        </GlassSurface>
      </div>

      {/* Student Roster Table Card */}
      <GlassSurface variant="panel" blur="lg" className="overflow-hidden">
        {/* Table Search & Filter Bar */}
        <div className="p-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-white tracking-tight">
              Class Roster & Real-Time Check-In
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/5 border border-white/10 text-slate-300">
              {filteredStudents?.length || 0} students
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search student or roll #..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-1.5 rounded-xl glass-input text-xs text-white placeholder-slate-500 w-48 sm:w-60"
              />
            </div>

            {/* Filter */}
            <div className="flex rounded-xl p-1 bg-white/5 border border-white/10">
              <button
                onClick={() => setStatusFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  statusFilter === 'ALL'
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All
              </button>
              <button
                onClick={() => setStatusFilter('PRESENT')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  statusFilter === 'PRESENT'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Present
              </button>
              <button
                onClick={() => setStatusFilter('ABSENT')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  statusFilter === 'ABSENT'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Absent
              </button>
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse glass-table">
            <thead>
              <tr>
                <th className="py-3 px-4">Serial #</th>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Register Number</th>
                <th className="py-3 px-4">Check-In Status</th>
                <th className="py-3 px-4">Verification Time</th>
                <th className="py-3 px-4">Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-sm">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
                      <span>Loading class roster...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredStudents && filteredStudents.length > 0 ? (
                filteredStudents.map((student) => (
                  <tr key={student.studentId} className="transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-slate-400">
                      {String(student.rollNumber).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-4 font-semibold text-white">
                      {student.name}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-sky-300">
                      {student.studentId}
                    </td>
                    <td className="py-3 px-4">
                      {student.status === 'PRESENT' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Present
                        </span>
                      )}
                      {student.status === 'ABSENT' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                          <XCircle className="w-3.5 h-3.5" /> Absent
                        </span>
                      )}
                      {student.status === 'NOT_MARKED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-white/5 text-slate-400 border border-white/10">
                          Not Checked In
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-400">
                      {student.time || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-300">
                      {student.status === 'PRESENT' ? 'ECDSA P-256 + Biometric' : '—'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-sm">
                    {searchQuery ? `No students matching "${searchQuery}".` : 'No students found for this class.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </GlassSurface>
    </div>
  );
};
