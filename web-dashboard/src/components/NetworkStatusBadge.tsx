import React, { useState, useEffect } from 'react';
import { NetworkStatus } from '../types';
import { api } from '../services/api';
import { Wifi, WifiOff, Globe } from 'lucide-react';

export const NetworkStatusBadge: React.FC = () => {
  const [status, setStatus] = useState<NetworkStatus>('LOCAL_NETWORK');

  const checkNetwork = async () => {
    const isLocalHealthy = await api.checkBackendHealth();
    const isOnline = navigator.onLine;

    if (!isLocalHealthy) {
      setStatus('OFFLINE');
    } else if (isOnline) {
      // Local LAN is active and browser detects general connectivity
      setStatus('LOCAL_NETWORK');
    } else {
      // Browser says offline (no internet), but Local LAN backend responded!
      setStatus('LOCAL_NETWORK');
    }
  };

  useEffect(() => {
    checkNetwork();
    const interval = setInterval(checkNetwork, 5000);
    window.addEventListener('online', checkNetwork);
    window.addEventListener('offline', checkNetwork);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', checkNetwork);
      window.removeEventListener('offline', checkNetwork);
    };
  }, []);

  if (status === 'LOCAL_NETWORK') {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-300">
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
        <Wifi className="w-3.5 h-3.5 text-emerald-600" />
        <span>LOCAL NETWORK (OFFLINE-READY)</span>
      </div>
    );
  }

  if (status === 'ONLINE') {
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800 border border-blue-300">
        <Globe className="w-3.5 h-3.5 text-blue-600" />
        <span>ONLINE</span>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-rose-100 text-rose-800 border border-rose-300">
      <WifiOff className="w-3.5 h-3.5 text-rose-600" />
      <span>OFFLINE (NO LOCAL ROUTER)</span>
    </div>
  );
};
