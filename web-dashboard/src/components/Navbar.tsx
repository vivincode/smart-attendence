import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { NetworkStatusBadge } from './NetworkStatusBadge';
import { LogOut, GraduationCap, UserCheck, ShieldCheck, BookOpen, Menu, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) return null;

  const getRoleBadge = () => {
    switch (user.role) {
      case 'ADMIN':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
            <ShieldCheck className="w-3.5 h-3.5" /> ADMIN
          </span>
        );
      case 'TUTOR':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
            <BookOpen className="w-3.5 h-3.5" /> CLASS TUTOR
          </span>
        );
      case 'TEACHER':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <UserCheck className="w-3.5 h-3.5" /> FACULTY
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <GraduationCap className="w-3.5 h-3.5" /> STUDENT
          </span>
        );
    }
  };

  const navLinks = [
    ...(user.role === 'ADMIN' ? [
      { path: '/admin', label: 'Overview' },
      { path: '/admin/live', label: 'Live Session' },
      { path: '/admin/students', label: 'Students' },
      { path: '/admin/override', label: 'Manual' },
      { path: '/admin/timetable', label: 'Timetable' },
      { path: '/admin/analytics', label: 'Analytics' },
      { path: '/admin/reports', label: 'Reports' },
      { path: '/admin/devices', label: 'Hardware' },
      { path: '/admin/audit', label: 'Audit Trail' }
    ] : []),
    ...(user.role === 'TEACHER' ? [
      { path: '/teacher', label: 'Attendance Console' },
      { path: '/tutor/timetable', label: 'Class Timetable' }
    ] : []),
    ...(user.role === 'TUTOR' ? [
      { path: '/tutor', label: 'Roster' },
      { path: '/tutor/timetable', label: 'Timetable Editor' },
      { path: '/tutor/versions', label: 'Version Archive' },
      { path: '/tutor/reports', label: 'Class Reports' }
    ] : []),
    ...(user.role === 'STUDENT' ? [
      { path: '/student', label: 'My Attendance' }
    ] : [])
  ];

  return (
    <header className="sticky top-0 z-40 bg-slate-950/75 backdrop-blur-md border-b border-white/10 shadow-lg shadow-black/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 flex items-center justify-center text-white shadow-md shadow-sky-500/20 font-bold tracking-wider text-base border border-sky-400/30">
              SA
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-white tracking-tight text-base sm:text-lg">
                  SMART ATTENDANCE
                </span>
                <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-slate-300 font-mono">
                  ECE-C
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden md:block">
                Autonomous Local Hardware Gateway
              </p>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.path || (link.path !== '/admin' && location.pathname.startsWith(link.path));
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:block">
              <NetworkStatusBadge />
            </div>

            {getRoleBadge()}

            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-semibold text-white truncate max-w-[140px]">
                {user.name}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {user.username}
              </span>
            </div>

            <button
              onClick={logout}
              title="Sign out"
              className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 border border-white/10 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>

            {/* Mobile Hamburger Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl bg-white/5 text-slate-300 hover:text-white border border-white/10"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden py-3 border-t border-white/10 space-y-1">
            {navLinks.map((link) => {
              const isActive = location.pathname === link.path;
              return (
                <Link
                  key={link.path}
                  to={link.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block px-3 py-2 rounded-lg text-sm font-medium ${
                    isActive
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </header>
  );
};
