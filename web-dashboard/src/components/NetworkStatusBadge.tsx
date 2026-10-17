import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import { Wifi, WifiOff } from 'lucide-react';

export const NetworkStatusBadge: React.FC = () => {
  const [isLocalHealthy, setIsLocalHealthy] = useState<boolean>(true);

  const checkNetwork = async () => {
    try {
      const healthy = await api.checkBackendHealth();
      setIsLocalHealthy(healthy);
    } catch {
      setIsLocalHealthy(false);
    }
  };

  useEffect(() => {
    checkNetwork();
    const interval = setInterval(checkNetwork, 6000);
    window.addEventListener('online', checkNetwork);
    window.addEventListener('offline', checkNetwork);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', checkNetwork);
      window.removeEventListener('offline', checkNetwork);
    };
  }, []);

  return (
    <div
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold backdrop-blur-md border ${
        isLocalHealthy
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 shadow-sm shadow-emerald-950/40'
          : 'bg-rose-500/15 text-rose-300 border-rose-500/30 shadow-sm shadow-rose-950/40'
      }`}
    >
      {isLocalHealthy ? (
        <>
          <span className="relative flex h-2 w-2">
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
          </span>
          <Wifi className="w-3.5 h-3.5 text-emerald-400" />
          <span>Local LAN Gateway Active</span>
        </>
      ) : (
        <>
          <span className="relative flex h-2 w-2">
            <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-400" />
          </span>
          <WifiOff className="w-3.5 h-3.5 text-rose-400" />
          <span>Gateway Offline</span>
        </>
      )}
    </div>
  );
};
