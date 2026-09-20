import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { wsClient } from '../services/websocket';
import { SessionLiveStats, SessionState } from '../types';
import { DemoSimulationWidget } from '../components/DemoSimulationWidget';
import {
  Play, Pause, PlayCircle, Lock, Users, CheckCircle2, XCircle,
  Clock, Download, Search, RefreshCw, AlertCircle, Sparkles
} from 'lucide-react';

export const TeacherDashboard: React.FC = () => {
  const [sessionData, setSessionData] = useState<any>(null);
  const [liveStats, setLiveStats] = useState<SessionLiveStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PRESENT' | 'ABSENT' | 'NOT_MARKED'>('ALL');
  const [lastEventMsg, setLastEventMsg] = useState<string | null>(null);

  const fetchSessionData = async () => {
    try {
      const res = await api.getCurrentSession('class-ece-c', 2);
      if (res.success && res.data) {
        setSessionData(res.data);
        if (res.data.session) {
          const statsRes = await api.getLiveSessionStats(res.data.session.id);
          if (statsRes.success) {
            setLiveStats(statsRes.data);
          }
        }
      }
    } catch (err) {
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
      setLastEventMsg(`Live: ${payload.studentId} (${payload.studentName}) checked in!`);
      // Immediately increment live stats locally for instant zero-latency UI update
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

      // Clear alert after 4 seconds
      setTimeout(() => setLastEventMsg(null), 4000);
    });

    // Listen for session state change
    const unsubSession = wsClient.on('SESSION_STATE_CHANGED', () => {
      fetchSessionData();
    });

    // Polling fallback every 8s
    const pollInterval = setInterval(fetchSessionData, 8000);

    return () => {
      unsubAttendance();
      unsubSession();
      clearInterval(pollInterval);
    };
  }, []);

  const handleStart = async () => {
    setActionLoading(true);
    try {
      await api.startSession({ classId: 'class-ece-c', periodNumber: 2, subjectId: 'sub-ec301', teacherId: 't-001' });
      await fetchSessionData();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handlePause = async () => {
    if (!sessionData?.session?.id) return;
    setActionLoading(true);
    try {
      await api.pauseSession(sessionData.session.id);
      await fetchSessionData();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleResume = async () => {
    if (!sessionData?.session?.id) return;
    setActionLoading(true);
    try {
      await api.resumeSession(sessionData.session.id);
      await fetchSessionData();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setActionLoading(false);
    }
  };

  const handleClose = async () => {
    if (!sessionData?.session?.id) return;
    if (!confirm('Are you sure you want to CLOSE this session? Once closed, no more attendance can be taken and unmarked students will be recorded as Absent.')) {
      return;
    }
    setActionLoading(true);
    try {
      await api.closeSession(sessionData.session.id);
      await fetchSessionData();
    } catch (err: any) {
      alert(err.message);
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

    const matchesStatus = statusFilter === 'ALL' || s.status === statusFilter;
    return matchesSearch && matchesStatus;
  }) || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Demo Simulation Widget */}
      <DemoSimulationWidget onCheckinSimulated={fetchSessionData} />

      {/* Live Check-in Toast Banner */}
      {lastEventMsg && (
        <div className="p-3 bg-emerald-500 text-white rounded-xl shadow-md flex items-center justify-between text-sm font-semibold animate-bounce">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" />
            <span>{lastEventMsg}</span>
          </div>
          <span className="text-xs bg-emerald-600 px-2 py-0.5 rounded uppercase tracking-wider">Live WebSocket</span>
        </div>
      )}

      {/* Class & Period Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Classroom Attendance Control
              </h1>
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-sky-100 text-sky-800 border border-sky-200">
                Class ECE-C
              </span>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Period 2 (09:20 - 10:10) • Digital Signal Processing (EC301) • Room ECE-302
            </p>
          </div>

          {/* State Machine Status & Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Status Indicator */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl border bg-slate-50">
              <span className="text-xs font-semibold text-slate-500 uppercase">Status:</span>
              {sessionStatus === 'ACTIVE' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping"></span>
                  ACTIVE (TAKING ATTENDANCE)
                </span>
              )}
              {sessionStatus === 'PAUSED' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-300">
                  <Pause className="w-3.5 h-3.5" />
                  PAUSED
                </span>
              )}
              {sessionStatus === 'CLOSED' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-200 px-2.5 py-1 rounded-lg border border-slate-300">
                  <Lock className="w-3.5 h-3.5" />
                  CLOSED & FINALIZED
                </span>
              )}
              {sessionStatus === 'NOT_STARTED' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                  NOT STARTED
                </span>
              )}
            </div>

            {/* Controls */}
            {sessionStatus === 'NOT_STARTED' && (
              <button
                onClick={handleStart}
                disabled={actionLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
              >
                <Play className="w-4 h-4" /> Start Attendance
              </button>
            )}

            {sessionStatus === 'ACTIVE' && (
              <>
                <button
                  onClick={handlePause}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
                >
                  <Pause className="w-4 h-4" /> Pause
                </button>
                <button
                  onClick={handleClose}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" /> Close Session
                </button>
              </>
            )}

            {sessionStatus === 'PAUSED' && (
              <>
                <button
                  onClick={handleResume}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
                >
                  <PlayCircle className="w-4 h-4" /> Resume
                </button>
                <button
                  onClick={handleClose}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
                >
                  <Lock className="w-4 h-4" /> Close Session
                </button>
              </>
            )}

            {sessionStatus === 'CLOSED' && (
              <span className="text-xs text-slate-500 italic">
                Session locked. Administrative correction requires audit log.
              </span>
            )}
          </div>
        </div>

        {/* Live Counters Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
          {/* Total */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Enrolled</span>
              <Users className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 mt-2">
              {liveStats?.total || 58}
            </div>
            <div className="text-xs text-slate-500 mt-1">Classroom capacity</div>
          </div>

          {/* Present */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Present</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-3xl font-black text-emerald-700 mt-2 flex items-baseline gap-2">
              <span>{liveStats?.present ?? 42}</span>
              <span className="text-xs font-bold text-emerald-600 animate-pulse">LIVE</span>
            </div>
            <div className="text-xs text-emerald-700 mt-1">Verified via Biometric</div>
          </div>

          {/* Absent */}
          <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-rose-800 uppercase tracking-wider">Absent / Unmarked</span>
              <XCircle className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-3xl font-black text-rose-700 mt-2">
              {liveStats?.absent ?? 16}
            </div>
            <div className="text-xs text-rose-700 mt-1">Pending student check-in</div>
          </div>

          {/* Attendance Percentage */}
          <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-sky-800 uppercase tracking-wider">Turnout %</span>
              <Clock className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-3xl font-black text-sky-700 mt-2">
              {liveStats?.percentage ?? 72}%
            </div>
            <div className="w-full bg-sky-200 h-1.5 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-sky-600 h-full rounded-full transition-all duration-500"
                style={{ width: `${liveStats?.percentage ?? 72}%` }}
              ></div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Student Attendance Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Live Student Roster</h2>
            <p className="text-xs text-slate-500">
              Showing {filteredStudents.length} of {liveStats?.total || 58} students in ECE-C
            </p>
          </div>

          {/* Controls: Search, Filter, Export */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search student or roll no..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs w-48 sm:w-56 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
              <button
                onClick={() => setStatusFilter('ALL')}
                className={`px-2.5 py-1 rounded-md transition ${statusFilter === 'ALL' ? 'bg-white shadow-sm font-semibold text-slate-900' : 'text-slate-600'}`}
              >
                All
              </button>
              <button
                onClick={() => setStatusFilter('PRESENT')}
                className={`px-2.5 py-1 rounded-md transition ${statusFilter === 'PRESENT' ? 'bg-emerald-600 text-white font-semibold' : 'text-slate-600'}`}
              >
                Present ({liveStats?.present ?? 42})
              </button>
              <button
                onClick={() => setStatusFilter('ABSENT')}
                className={`px-2.5 py-1 rounded-md transition ${statusFilter === 'ABSENT' ? 'bg-rose-600 text-white font-semibold' : 'text-slate-600'}`}
              >
                Absent ({liveStats?.absent ?? 16})
              </button>
            </div>

            {/* Export CSV */}
            <a
              href={api.exportReportCsvUrl(undefined, 'class-ece-c')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 shadow-sm"
              download
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </a>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider font-semibold border-b border-slate-200">
              <tr>
                <th className="px-6 py-3">Roll No</th>
                <th className="px-6 py-3">Student ID</th>
                <th className="px-6 py-3">Student Name</th>
                <th className="px-6 py-3">Attendance Status</th>
                <th className="px-6 py-3">Check-in Time</th>
                <th className="px-6 py-3">Authentication</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-sm text-slate-500">
                    No students match the current filters.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((stu) => (
                  <tr key={stu.studentId} className="hover:bg-slate-50/70 transition">
                    <td className="px-6 py-3.5 font-mono text-slate-500 text-xs">
                      #{stu.rollNumber.toString().padStart(2, '0')}
                    </td>
                    <td className="px-6 py-3.5 font-mono font-bold text-slate-900 text-xs">
                      {stu.studentId}
                    </td>
                    <td className="px-6 py-3.5 font-medium text-slate-800">
                      {stu.name}
                    </td>
                    <td className="px-6 py-3.5">
                      {stu.status === 'PRESENT' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> PRESENT
                        </span>
                      )}
                      {stu.status === 'ABSENT' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">
                          <XCircle className="w-3 h-3 text-rose-600" /> ABSENT
                        </span>
                      )}
                      {stu.status === 'NOT_MARKED' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                          <Clock className="w-3 h-3 text-slate-400" /> NOT MARKED
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-600 font-mono">
                      {stu.time || '—'}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-600">
                      {stu.status === 'PRESENT' ? (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span> Biometric (Native)
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
