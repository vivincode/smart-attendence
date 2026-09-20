import React from 'react';
import { useAuth } from '../hooks/useAuth';
import { NetworkStatusBadge } from './NetworkStatusBadge';
import { LogOut, GraduationCap, UserCheck, ShieldCheck, BookOpen, Clock } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();

  if (!user) return null;

  const getRoleBadge = () => {
    switch (user.role) {
      case 'ADMIN':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800 border border-purple-200">
            <ShieldCheck className="w-3 h-3" /> ADMIN
          </span>
        );
      case 'TUTOR':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200">
            <BookOpen className="w-3 h-3" /> CLASS TUTOR
          </span>
        );
      case 'TEACHER':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-100 text-sky-800 border border-sky-200">
            <UserCheck className="w-3 h-3" /> FACULTY
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
            <GraduationCap className="w-3 h-3" /> STUDENT
          </span>
        );
    }
  };

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-sky-600 flex items-center justify-center text-white shadow-sm font-bold tracking-wider text-lg">
              SA
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 tracking-tight text-base sm:text-lg">
                  SMART ATTENDANCE
                </span>
                <span className="hidden sm:inline-block text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                  ECE-C
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden md:block">
                Local Classroom Node • Standalone Gateway
              </p>
            </div>
          </div>

          {/* Navigation Links based on role */}
          <nav className="hidden md:flex items-center space-x-1">
            {user.role === 'TEACHER' && (
              <>
                <Link
                  to="/teacher"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/teacher'
                      ? 'bg-sky-50 text-sky-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Live Session
                </Link>
                <Link
                  to="/teacher/history"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/teacher/history'
                      ? 'bg-sky-50 text-sky-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Attendance History
                </Link>
              </>
            )}

            {user.role === 'TUTOR' && (
              <>
                <Link
                  to="/tutor"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/tutor'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Class Dashboard
                </Link>
                <Link
                  to="/tutor/timetable"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/tutor/timetable'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Manage Timetable
                </Link>
                <Link
                  to="/tutor/reports"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/tutor/reports'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Class Reports
                </Link>
              </>
            )}

            {user.role === 'ADMIN' && (
              <>
                <Link
                  to="/admin"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/admin'
                      ? 'bg-purple-50 text-purple-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Overview
                </Link>
                <Link
                  to="/admin/students"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/admin/students'
                      ? 'bg-purple-50 text-purple-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Students (58)
                </Link>
                <Link
                  to="/admin/devices"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/admin/devices'
                      ? 'bg-purple-50 text-purple-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  ESP32 Gateways
                </Link>
                <Link
                  to="/admin/audit"
                  className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                    location.pathname === '/admin/audit'
                      ? 'bg-purple-50 text-purple-700'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  Audit Logs
                </Link>
              </>
            )}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-3">
            <NetworkStatusBadge />

            <div className="hidden sm:flex items-center gap-2 border-l border-slate-200 pl-3">
              <div className="text-right">
                <div className="text-xs font-semibold text-slate-800">{user.name}</div>
                <div className="text-[11px] text-slate-500 font-mono">{user.username}</div>
              </div>
              {getRoleBadge()}
            </div>

            <button
              onClick={logout}
              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
