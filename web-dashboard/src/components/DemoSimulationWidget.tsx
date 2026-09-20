import React, { useState } from 'react';
import { api } from '../services/api';
import { Sparkles, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

interface DemoWidgetProps {
  onCheckinSimulated?: () => void;
}

export const DemoSimulationWidget: React.FC<DemoWidgetProps> = ({ onCheckinSimulated }) => {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSimulateCheckin = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await api.simulateCheckin();
      if (res.success) {
        setMessage(`✓ ${res.message}`);
        onCheckinSimulated?.();
      } else {
        setMessage(res.message);
      }
    } catch (err: any) {
      setMessage(`Failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleResetDemo = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await api.resetDemo();
      setMessage(res.message || 'Demo reset successfully');
      onCheckinSimulated?.();
    } catch (err: any) {
      setMessage(`Reset failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 shadow-sm">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-900 bg-amber-200/70 px-2 py-0.5 rounded">
                DEMO SIMULATOR
              </span>
              <span className="text-xs text-amber-700">Classroom ECE-C (58 Students)</span>
            </div>
            <p className="text-xs text-amber-800 mt-0.5">
              Simulate live student biometric check-ins without needing physical hardware.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={handleSimulateCheckin}
            disabled={loading}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white shadow-sm transition disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Simulate Check-in (+1)</span>
          </button>

          <button
            onClick={handleResetDemo}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium rounded-lg bg-white border border-amber-300 text-amber-800 hover:bg-amber-100/50 shadow-sm transition disabled:opacity-50"
            title="Reset to 42 present students (25EC001 unmarked)"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Reset Demo</span>
          </button>
        </div>
      </div>

      {message && (
        <div className="mt-2 text-xs font-medium text-amber-900 bg-amber-100/80 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
          {message.startsWith('✓') ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
          )}
          <span>{message}</span>
        </div>
      )}
    </div>
  );
};
