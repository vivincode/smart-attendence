import React, { useState, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import {
  Fingerprint, CheckCircle2, Clock, Calendar, BookOpen,
  Award, TrendingUp, AlertCircle, ShieldCheck
} from 'lucide-react';
import { GlassSurface } from '../components/GlassSurface';

export const StudentPortal: React.FC = () => {
  const { user } = useAuth();
  const [sessionInfo, setSessionInfo] = useState<any>(null);
  const [attendanceData, setAttendanceData] = useState<any>(null);
  const [timetable, setTimetable] = useState<any>(null);
  const [marking, setMarking] = useState(false);
  const [showBiometricPrompt, setShowBiometricPrompt] = useState(false);
  const [successResult, setSuccessResult] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const studentId = user?.studentId || user?.username || '25EC001';

  const loadStudentData = async () => {
    try {
      const [sessionRes, attRes, ttRes] = await Promise.all([
        api.getCurrentSession('class-ece-c', 2),
        api.getStudentAttendance(studentId),
        api.getActiveTimetable('class-ece-c')
      ]);

      if (sessionRes.success) setSessionInfo(sessionRes.data);
      if (attRes.success) setAttendanceData(attRes.data);
      if (ttRes.success) setTimetable(ttRes.data);
    } catch (err: any) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadStudentData();
    const interval = setInterval(loadStudentData, 8000);
    return () => clearInterval(interval);
  }, [studentId]);

  const handleTriggerMarkAttendance = () => {
    setErrorMessage(null);
    setSuccessResult(null);

    if (sessionInfo?.status !== 'ACTIVE') {
      setErrorMessage(`Attendance session is ${sessionInfo?.status || 'not active'}. Cannot mark attendance.`);
      return;
    }

    // Trigger biometric prompt modal
    setShowBiometricPrompt(true);
  };

  const handleConfirmBiometric = async () => {
    setMarking(true);
    setErrorMessage(null);

    // Simulate native biometric hardware scan delay (400ms)
    setTimeout(async () => {
      try {
        const res = await api.markAttendance({
          period: 2,
          authenticationMethod: 'BIOMETRIC'
        });

        if (res.success) {
          setSuccessResult(res.data);
          setShowBiometricPrompt(false);
          await loadStudentData();
        } else {
          setErrorMessage(res.message);
          setShowBiometricPrompt(false);
        }
      } catch (err: any) {
        setErrorMessage(err.message);
        setShowBiometricPrompt(false);
      } finally {
        setMarking(false);
      }
    }, 400);
  };

  // Check if student already marked today for Period 2
  const todayDate = (sessionInfo?.session?.date || sessionInfo?.today || new Date().toISOString()).split('T')[0];
  const alreadyMarked = attendanceData?.records?.some(
    (r: any) => r.period === 2 && (r.date || '').split('T')[0] === todayDate
  );

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Student Profile Header */}
      <GlassSurface variant="panel" blur="lg" className="p-6 text-white border border-white/10 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-2xl bg-sky-500/20 backdrop-blur border border-sky-400/30 flex items-center justify-center text-xl font-bold text-sky-200">
              {user?.name?.charAt(0) || 'S'}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white">{user?.name || 'Aarav Sharma'}</h1>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                ID: {studentId} • Class: ECE-C (Roll #{user?.rollNumber || 1})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/10 backdrop-blur border border-white/20 text-slate-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Biometric Registered
            </span>
          </div>
        </div>

        {/* Quick Analytics Bar */}
        <div className="grid grid-cols-3 gap-3 mt-6 pt-6 border-t border-white/10 text-center">
          <div>
            <div className="text-xs text-slate-400">Overall Turnout</div>
            <div className="text-2xl font-black text-white mt-0.5">
              {attendanceData?.summary?.percentage ?? 92}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Classes Attended</div>
            <div className="text-2xl font-black text-emerald-400 mt-0.5">
              {attendanceData?.summary?.present ?? 4}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Missed</div>
            <div className="text-2xl font-black text-rose-400 mt-0.5">
              {attendanceData?.summary?.absent ?? 0}
            </div>
          </div>
        </div>
      </GlassSurface>

      {/* Messages */}
      {errorMessage && (
        <div className="p-4 bg-rose-500/20 border border-rose-500/40 rounded-2xl text-rose-200 text-sm font-medium flex items-center gap-2 backdrop-blur-md">
          <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successResult && (
        <div className="p-5 bg-emerald-500/20 border border-emerald-500/40 rounded-2xl text-emerald-100 shadow-sm space-y-2 backdrop-blur-md">
          <div className="flex items-center gap-2 font-bold text-base text-emerald-300">
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            <span>✓ Attendance Marked Successfully!</span>
          </div>
          <div className="text-xs text-emerald-200 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-emerald-500/30">
            <div><span className="font-semibold text-emerald-300">Subject:</span> {successResult.subjectName}</div>
            <div><span className="font-semibold text-emerald-300">Period:</span> Period {successResult.period}</div>
            <div><span className="font-semibold text-emerald-300">Time:</span> {new Date(successResult.timestamp).toLocaleTimeString()}</div>
            <div><span className="font-semibold text-emerald-300">Auth Method:</span> Biometric</div>
          </div>
        </div>
      )}

      {/* Active Period & Mark Attendance Card */}
      <GlassSurface variant="panel" blur="lg" className="p-6 border border-white/10 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400"></span>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Current Active Class
            </span>
          </div>
          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300 font-mono">
            Period 2 (09:20 - 10:10)
          </span>
        </div>

        <div className="border-l-4 border-sky-500 pl-4 py-1">
          <h2 className="text-xl font-bold text-white">
            Digital Signal Processing (EC301)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Prof. S. Meenakshi • Room ECE-302 • Class ECE-C
          </p>
        </div>

        <div className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/10">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-400">Session Status:</span>
            {sessionInfo?.status === 'ACTIVE' ? (
              <span className="font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded border border-emerald-500/30">
                ACTIVE
              </span>
            ) : (
              <span className="font-bold text-slate-400 bg-white/5 px-2 py-0.5 rounded border border-white/10">
                {sessionInfo?.status || 'NOT ACTIVE'}
              </span>
            )}
          </div>

          <div>
            {alreadyMarked || successResult ? (
              <div className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500/20 text-emerald-300 font-bold text-xs border border-emerald-500/30">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Attendance Already Marked</span>
              </div>
            ) : (
              <button
                onClick={handleTriggerMarkAttendance}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-lg shadow-sky-950/40 border border-sky-400/30 transition active:scale-95"
              >
                <Fingerprint className="w-5 h-5" />
                <span>MARK ATTENDANCE</span>
              </button>
            )}
          </div>
        </div>
      </GlassSurface>

      {/* Attendance History */}
      <GlassSurface variant="panel" blur="lg" className="p-6 border border-white/10">
        <h3 className="font-bold text-white text-base mb-4 flex items-center gap-2">
          <Calendar className="w-4 h-4 text-sky-400" /> Recent Attendance History
        </h3>

        <div className="space-y-2">
          {attendanceData?.records?.slice(0, 5).map((rec: any) => (
            <div
              key={rec.id}
              className="flex items-center justify-between p-3 rounded-xl border border-white/5 bg-white/5 hover:bg-white/10 transition text-xs"
            >
              <div>
                <div className="font-semibold text-white">
                  {rec.subject_name} ({rec.subject_code})
                </div>
                <div className="text-slate-400 font-mono text-[11px] mt-0.5">
                  {rec.date} • Period {rec.period} • Timetable v{rec.timetable_version}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-mono text-slate-400">
                  {new Date(rec.timestamp).toLocaleTimeString()}
                </span>
                <span className="px-2.5 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  PRESENT
                </span>
              </div>
            </div>
          ))}
        </div>
      </GlassSurface>

      {/* Biometric Scan Simulation Modal */}
      {showBiometricPrompt && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 text-center space-y-5 animate-in fade-in zoom-in-95 duration-200">
            <div className="mx-auto w-20 h-20 rounded-full bg-sky-50 border-2 border-sky-300 flex items-center justify-center text-sky-600 shadow-inner">
              <Fingerprint className="w-10 h-10 animate-pulse" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-slate-900">Verify Attendance</h3>
              <p className="text-xs text-slate-500 mt-1">
                Use your registered biometric on your device to mark attendance.
              </p>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl text-xs text-slate-600 text-left space-y-1">
              <div><span className="font-semibold">Subject:</span> {sessionInfo?.session?.subject_name || 'Microprocessors & Microcontrollers'}</div>
              <div><span className="font-semibold">Period:</span> Period 2 (ECE-C)</div>
              <div><span className="font-semibold">Student:</span> {user?.name} ({studentId})</div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setShowBiometricPrompt(false)}
                disabled={marking}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmBiometric}
                disabled={marking}
                className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow transition disabled:opacity-50"
              >
                {marking ? 'Verifying...' : 'Verify Biometric'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
