import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { NetworkStatusBadge } from '../components/NetworkStatusBadge';
import { Lock, User, KeyRound, Fingerprint, ArrowRight, Shield, BookOpen, GraduationCap, UserCheck } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const [username, setUsername] = useState('TEACHER001');
  const [password, setPassword] = useState('Demo@123');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await login({ username, password });
      // Redirect based on role
      const savedUser = JSON.parse(localStorage.getItem('smart_attendance_user') || '{}');
      if (savedUser.role === 'ADMIN') navigate('/admin');
      else if (savedUser.role === 'TUTOR') navigate('/tutor');
      else if (savedUser.role === 'TEACHER') navigate('/teacher');
      else navigate('/student');
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-sky-50/40 to-slate-200 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center mb-2">
          <div className="h-14 w-14 rounded-2xl bg-sky-600 flex items-center justify-center text-white shadow-lg shadow-sky-600/30">
            <GraduationCap className="w-8 h-8" />
          </div>
        </div>
        <h2 className="text-center text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Smart Attendance System
        </h2>
        <p className="mt-1 text-center text-sm text-slate-600">
          Standalone Classroom Gateway • ECE-C Local Network
        </p>
        <div className="mt-3 flex justify-center">
          <NetworkStatusBadge />
        </div>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow-xl shadow-slate-200/50 sm:rounded-2xl sm:px-10 border border-slate-200">
          <form className="space-y-4" onSubmit={handleLogin}>
            {error && (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700 font-medium">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                ID / Username
              </label>
              <div className="mt-1 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <User className="h-4 w-4" />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="block w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                  placeholder="e.g. 25EC001, TEACHER001"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Password
              </label>
              <div className="mt-1 relative rounded-md shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-10 pr-3 py-2 border border-slate-300 rounded-lg text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sky-500 transition disabled:opacity-50"
              >
                {loading ? 'Authenticating...' : 'Sign In to Classroom Gateway'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          {/* Quick Demo Accounts Selection */}
          <div className="mt-6 pt-6 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" /> Quick Demo Accounts
              </span>
              <span className="text-[11px] text-slate-400">Password: Demo@123</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => quickFill('TEACHER001', 'Demo@123')}
                className={`flex items-center gap-2 p-2 rounded-lg border text-left text-xs transition ${
                  username === 'TEACHER001'
                    ? 'border-sky-500 bg-sky-50 font-semibold text-sky-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <UserCheck className="w-4 h-4 text-sky-600 flex-shrink-0" />
                <div>
                  <div className="font-medium">Teacher</div>
                  <div className="text-[10px] text-slate-500 font-mono">TEACHER001</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => quickFill('TUTOR001', 'Demo@123')}
                className={`flex items-center gap-2 p-2 rounded-lg border text-left text-xs transition ${
                  username === 'TUTOR001'
                    ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <BookOpen className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                <div>
                  <div className="font-medium">Tutor</div>
                  <div className="text-[10px] text-slate-500 font-mono">TUTOR001</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => quickFill('25EC001', 'Demo@123')}
                className={`flex items-center gap-2 p-2 rounded-lg border text-left text-xs transition ${
                  username === '25EC001'
                    ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <Fingerprint className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <div>
                  <div className="font-medium">Student</div>
                  <div className="text-[10px] text-slate-500 font-mono">25EC001</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => quickFill('ADMIN001', 'Demo@123')}
                className={`flex items-center gap-2 p-2 rounded-lg border text-left text-xs transition ${
                  username === 'ADMIN001'
                    ? 'border-purple-500 bg-purple-50 font-semibold text-purple-900'
                    : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                }`}
              >
                <Shield className="w-4 h-4 text-purple-600 flex-shrink-0" />
                <div>
                  <div className="font-medium">Admin</div>
                  <div className="text-[10px] text-slate-500 font-mono">ADMIN001</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
