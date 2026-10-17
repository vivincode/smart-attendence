import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { TimetableVersion, TimetableEntry } from '../types';
import {
  Calendar, History, FileText, CheckCircle2, RotateCcw,
  Save, Send, AlertTriangle, BookOpen, Clock, Users, ArrowRight, ShieldAlert,
  Download, BarChart3
} from 'lucide-react';

import { GlassSurface } from '../components/GlassSurface';

export const TutorDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'TIMETABLE' | 'VERSIONS' | 'REPORTS' | 'STUDENTS'>('TIMETABLE');
  const [activeTimetable, setActiveTimetable] = useState<any>(null);
  const [draftTimetable, setDraftTimetable] = useState<any>(null);
  const [versions, setVersions] = useState<TimetableVersion[]>([]);
  const [metadata, setMetadata] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [subjectReports, setSubjectReports] = useState<any[]>([]);
  const [dailyReport, setDailyReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Synchronize activeTab with URL pathname
  useEffect(() => {
    const path = location.pathname.toLowerCase();
    if (path.includes('/tutor/timetable')) {
      setActiveTab('TIMETABLE');
    } else if (path.includes('/tutor/versions')) {
      setActiveTab('VERSIONS');
    } else if (path.includes('/tutor/reports')) {
      setActiveTab('REPORTS');
    } else if (path === '/tutor' || path === '/tutor/' || path.includes('/tutor/students')) {
      setActiveTab('STUDENTS');
    }
  }, [location.pathname]);

  const handleTabChange = (tabId: typeof activeTab) => {
    setActiveTab(tabId);
    const routeMap: Record<typeof activeTab, string> = {
      STUDENTS: '/tutor',
      TIMETABLE: '/tutor/timetable',
      VERSIONS: '/tutor/versions',
      REPORTS: '/tutor/reports'
    };
    if (routeMap[tabId] && location.pathname !== routeMap[tabId]) {
      navigate(routeMap[tabId]);
    }
  };

  // Editable grid state: day -> period -> entry
  const [gridEntries, setGridEntries] = useState<Record<string, Record<number, any>>>({});

  const days: Array<'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday'> = [
    'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'
  ];
  const periods = [1, 2, 3, 4, 5, 6, 7, 8];

  const loadData = async () => {
    setLoading(true);
    try {
      const [ttRes, draftRes, verRes, metaRes, stuRes, subReportRes, dailyReportRes] = await Promise.all([
        api.getActiveTimetable('class-ece-c'),
        api.getTimetableDraft('class-ece-c'),
        api.getTimetableVersions('class-ece-c'),
        api.getTimetableMetadata(),
        api.getStudents('class-ece-c'),
        api.getSubjectReport('class-ece-c').catch(() => ({ success: false, data: [] })),
        api.getDailyReport(undefined, 'class-ece-c').catch(() => ({ success: false, data: null }))
      ]);

      if (ttRes.success) setActiveTimetable(ttRes.data);
      if (draftRes.success) setDraftTimetable(draftRes.data);
      if (verRes.success) setVersions(verRes.data);
      if (metaRes.success) setMetadata(metaRes.data);
      if (stuRes.success) setStudents(stuRes.data);
      if (subReportRes?.success && subReportRes.data) setSubjectReports(subReportRes.data);
      if (dailyReportRes?.success && dailyReportRes.data) setDailyReport(dailyReportRes.data);

      // Populate grid with published or draft entries
      const sourceEntries: TimetableEntry[] =
        draftRes.data?.draft ? draftRes.data.entries : ttRes.data?.entries || [];

      const initialGrid: Record<string, Record<number, any>> = {};
      for (const day of days) {
        initialGrid[day] = {};
        for (const p of periods) {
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
      setMessage({ type: 'error', text: err.message || 'Failed to load timetable data' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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
    setSaving(true);
    setMessage(null);
    try {
      const flatEntries: any[] = [];
      for (const day of days) {
        for (const p of periods) {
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

      const res = await api.saveTimetableDraft({
        classId: 'class-ece-c',
        entries: flatEntries,
        notes: `Draft saved on ${new Date().toLocaleTimeString()}`
      });

      if (res.success) {
        setMessage({ type: 'success', text: '✓ Draft timetable saved successfully.' });
        await loadData();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to save draft' });
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!draftTimetable?.draft) {
      // Save draft first if not saved
      await handleSaveDraft();
    }

    if (!confirm('Are you sure you want to PUBLISH this timetable? A NEW version will be created. All past historical attendance will be strictly preserved under their original timetable versions.')) {
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      const res = await api.publishTimetable('class-ece-c');
      if (res.success) {
        setMessage({
          type: 'success',
          text: `✓ Timetable Version ${res.data.version.version_number} published! Historical attendance untouched.`
        });
        await loadData();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to publish timetable' });
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreVersion = async (versionId: string, versionNumber: number) => {
    if (!confirm(`Restore Timetable Version ${versionNumber}? This will create a NEW version rather than modifying past versions, keeping all historical records intact.`)) {
      return;
    }

    setSaving(true);
    setMessage(null);
    try {
      const res = await api.restoreTimetableVersion(versionId, 'class-ece-c');
      if (res.success) {
        setMessage({
          type: 'success',
          text: `✓ Timetable restored! Created new Version ${res.data.version.version_number}.`
        });
        await loadData();
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to restore timetable' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <GlassSurface variant="panel" blur="lg" className="p-6 border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white tracking-tight">Class Tutor Workspace</h1>
            <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
              ECE-C
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Dr. K. S. Ramanujam (Class Tutor) • Active Published Version: {activeTimetable?.version?.version_number ? `v${activeTimetable.version.version_number}` : 'None'}
          </p>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center bg-white/5 p-1 rounded-xl text-xs font-semibold gap-1 border border-white/10">
          <button
            onClick={() => handleTabChange('STUDENTS')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition ${
              activeTab === 'STUDENTS' ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-500/40 shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" /> Class Overview ({students.length})
          </button>
          <button
            onClick={() => handleTabChange('TIMETABLE')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition ${
              activeTab === 'TIMETABLE' ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-500/40 shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Calendar className="w-4 h-4" /> Timetable Editor
          </button>
          <button
            onClick={() => handleTabChange('VERSIONS')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition ${
              activeTab === 'VERSIONS' ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-500/40 shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-4 h-4" /> Version History ({versions.length})
          </button>
          <button
            onClick={() => handleTabChange('REPORTS')}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg transition ${
              activeTab === 'REPORTS' ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-500/40 shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" /> Class Reports
          </button>
        </div>
      </GlassSurface>

      {/* Alerts */}
      {message && (
        <div
          className={`p-4 rounded-xl text-sm font-medium flex items-center justify-between shadow-sm ${
            message.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-rose-600" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-xs underline hover:opacity-80">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: TIMETABLE EDITOR */}
      {activeTab === 'TIMETABLE' && (
        <div className="space-y-4">
          {/* Important Historical Rule Notice Banner */}
          <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 flex items-start gap-3 text-xs text-indigo-950">
            <ShieldAlert className="w-5 h-5 text-indigo-600 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-bold uppercase tracking-wider text-indigo-900 block mb-0.5">
                Timetable Versioning & Historical Immutability Guarantee
              </span>
              Editing or publishing a timetable will <strong>NEVER</strong> alter or rewrite historical attendance records.
              All past sessions remain permanently anchored to the exact timetable version active at that time.
            </div>
          </div>

          {/* Action Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Editor Mode:</span>
              {draftTimetable?.draft ? (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  Editing Draft v{draftTimetable.draft.version_number}
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                  Viewing Active v{activeTimetable?.version?.version_number || 1}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleSaveDraft}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 shadow-sm transition disabled:opacity-50"
              >
                <Save className="w-4 h-4" /> Save Draft
              </button>
              <button
                onClick={handlePublish}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white shadow-sm transition disabled:opacity-50"
              >
                <Send className="w-4 h-4" /> Publish New Version
              </button>
            </div>
          </div>

          {/* Visual Timetable Grid */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 border-r border-slate-200 w-24">Day</th>
                  {periods.map((p) => {
                    const periodDef = metadata?.periods?.find((def: any) => def.period_number === p);
                    return (
                      <th key={p} className="px-3 py-2 border-r border-slate-200 min-w-[140px]">
                        <div>Period {p}</div>
                        <div className="text-[10px] font-mono font-normal text-slate-400">
                          {periodDef ? `${periodDef.start_time}-${periodDef.end_time}` : ''}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {days.map((day) => (
                  <tr key={day} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3 font-bold text-slate-900 bg-slate-50/80 border-r border-slate-200">
                      {day}
                    </td>
                    {periods.map((p) => {
                      const cell = gridEntries[day]?.[p] || {};
                      return (
                        <td key={p} className="p-2 border-r border-slate-200">
                          <div className="space-y-1.5 bg-slate-50/60 p-2 rounded-lg border border-slate-200">
                            {/* Subject Select */}
                            <select
                              value={cell.subject_id || ''}
                              onChange={(e) => handleCellChange(day, p, 'subject_id', e.target.value)}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            >
                              {metadata?.subjects?.map((sub: any) => (
                                <option key={sub.id} value={sub.id}>
                                  {sub.code} - {sub.name}
                                </option>
                              ))}
                            </select>

                            {/* Teacher Select */}
                            <select
                              value={cell.teacher_id || ''}
                              onChange={(e) => handleCellChange(day, p, 'teacher_id', e.target.value)}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-[11px] text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                            >
                              {metadata?.teachers?.map((tea: any) => (
                                <option key={tea.id} value={tea.id}>
                                  {tea.name}
                                </option>
                              ))}
                            </select>

                            {/* Room */}
                            <input
                              type="text"
                              value={cell.room || 'ECE-302'}
                              onChange={(e) => handleCellChange(day, p, 'room', e.target.value)}
                              className="w-full bg-white border border-slate-300 rounded px-1.5 py-0.5 text-[10px] text-slate-500 font-mono"
                              placeholder="Room"
                            />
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
      )}

      {/* TAB 2: VERSION HISTORY */}
      {activeTab === 'VERSIONS' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-200">
            <h2 className="text-lg font-bold text-slate-900">Timetable Version History</h2>
            <p className="text-xs text-slate-500 mt-1">
              Restoring any previous version creates a <strong>NEW</strong> published version. Historical attendance taken under previous versions will never change.
            </p>
          </div>

          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider font-semibold border-b border-slate-200">
              <tr>
                <th className="px-6 py-3">Version</th>
                <th className="px-6 py-3">Status</th>
                <th className="px-6 py-3">Created By</th>
                <th className="px-6 py-3">Published Date</th>
                <th className="px-6 py-3">Notes</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {versions.map((ver) => (
                <tr key={ver.id} className="hover:bg-slate-50 transition">
                  <td className="px-6 py-4 font-mono font-bold text-slate-900">
                    v{ver.version_number}
                  </td>
                  <td className="px-6 py-4">
                    {ver.status === 'PUBLISHED' && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                        ACTIVE / PUBLISHED
                      </span>
                    )}
                    {ver.status === 'DRAFT' && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                        DRAFT
                      </span>
                    )}
                    {ver.status === 'ARCHIVED' && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                        ARCHIVED
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-xs text-slate-700">
                    {ver.created_by_name || 'Class Tutor'}
                  </td>
                  <td className="px-6 py-4 text-xs text-slate-500 font-mono">
                    {ver.published_at ? new Date(ver.published_at).toLocaleString() : 'Unpublished'}
                  </td>
                  <td className="px-6 py-4 text-xs text-slate-600 italic">
                    {ver.notes || '—'}
                  </td>
                  <td className="px-6 py-4 text-right">
                    {ver.status !== 'PUBLISHED' && (
                      <button
                        onClick={() => handleRestoreVersion(ver.id, ver.version_number)}
                        disabled={saving}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 shadow-sm transition"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore as New Version
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: STUDENTS DIRECTORY */}
      {activeTab === 'STUDENTS' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Enrolled Students (Class ECE-C)</h2>
              <p className="text-xs text-slate-500">Total: {students.length} students</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3">Roll No</th>
                  <th className="px-6 py-3">Student ID</th>
                  <th className="px-6 py-3">Name</th>
                  <th className="px-6 py-3">Email</th>
                  <th className="px-6 py-3">Biometric Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((stu) => (
                  <tr key={stu.student_id} className="hover:bg-slate-50 transition">
                    <td className="px-6 py-3 text-xs font-mono text-slate-500">#{stu.roll_number}</td>
                    <td className="px-6 py-3 text-xs font-mono font-bold text-slate-900">{stu.student_id}</td>
                    <td className="px-6 py-3 text-xs font-medium text-slate-800">{stu.name}</td>
                    <td className="px-6 py-3 text-xs text-slate-500">{stu.email}</td>
                    <td className="px-6 py-3 text-xs text-emerald-700 font-medium">
                      ✓ Biometric Enabled
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: CLASS REPORTS */}
      {activeTab === 'REPORTS' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Class ECE-C Attendance Reports</h2>
              <p className="text-xs text-slate-500">Official class-level summary and subject breakdown</p>
            </div>
            <a
              href={api.exportFilteredCsvUrl({ classId: 'class-ece-c' })}
              download
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition"
            >
              <Download className="w-4 h-4" /> Export CSV
            </a>
          </div>

          {/* Daily Attendance Summary */}
          {dailyReport && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase">Today's Date</div>
                <div className="text-lg font-black text-slate-900 mt-1 font-mono">{dailyReport.date || 'Today'}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase">Total Present</div>
                <div className="text-2xl font-black text-emerald-600 mt-1">{dailyReport.presentCount ?? dailyReport.present ?? 0}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase">Total Absent</div>
                <div className="text-2xl font-black text-rose-600 mt-1">{dailyReport.absentCount ?? dailyReport.absent ?? 0}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                <div className="text-xs font-semibold text-slate-500 uppercase">Attendance Rate</div>
                <div className="text-2xl font-black text-indigo-700 mt-1">{Math.round(dailyReport.attendanceRate ?? dailyReport.percentage ?? 0)}%</div>
              </div>
            </div>
          )}

          {/* Subject Breakdown Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Subject Breakdown for Class ECE-C</h3>
              <p className="text-xs text-slate-500">Attendance percentages per enrolled subject</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3">Subject</th>
                    <th className="px-6 py-3">Faculty</th>
                    <th className="px-6 py-3">Present</th>
                    <th className="px-6 py-3">Total Records</th>
                    <th className="px-6 py-3">Attendance Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {subjectReports.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        No subject records found.
                      </td>
                    </tr>
                  ) : (
                    subjectReports.map((sub: any) => (
                      <tr key={sub.subjectId || sub.subject_id || sub.id} className="hover:bg-slate-50">
                        <td className="px-6 py-3 font-bold text-slate-800">
                          {sub.subjectCode || sub.subject_code || sub.code} - {sub.subjectName || sub.subject_name || sub.name}
                        </td>
                        <td className="px-6 py-3 text-xs text-slate-600">
                          {sub.teacherName || sub.teacher_name || 'Assigned Faculty'}
                        </td>
                        <td className="px-6 py-3 text-emerald-600 font-bold">{sub.presentCount ?? sub.present_count ?? 0}</td>
                        <td className="px-6 py-3 text-slate-500">{sub.totalRecords ?? sub.total_records ?? 0}</td>
                        <td className="px-6 py-3 font-bold text-indigo-900">
                          {Math.round(sub.percentage ?? sub.attendance_rate ?? 0)}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
